import { SEUIL_RELACHE, SEUIL_STICK } from './manette';
import type { Action } from './types';

/** Ce qu'on lit d'une source d'entrée XR (forme compatible avec `XRInputSource`). */
export interface EntreeXR {
  handedness: string;
  gamepad?: {
    readonly buttons: ReadonlyArray<{ readonly pressed: boolean }>;
    readonly axes: ReadonlyArray<number>;
  } | null;
}

export interface LectureXR {
  actions: Action[];
  /** Réglage de la vitesse simulée demandé pendant cette image (km/h). */
  vitesseDelta: number;
  basculerAuto: boolean;
  /** Stick enfoncé assez longtemps : quitter le casque (la course continue). */
  quitterXR: boolean;
}

type Geste = Action | 'plus' | 'moins' | 'auto';

/**
 * Manettes du Quest (disposition xr-standard) : 0 gâchette, 3 clic du stick, 4 A/X, 5 B/Y ; stick sur les axes 2-3.
 * La poignée (1) n'est pas utilisée : les mains tiennent les montants du tapis.
 */
const BOUTONS: ReadonlyArray<readonly [number, Geste]> = [
  [0, 'tirer'],
  [4, 'sauter'],
  [5, 'auto'],
];
const CLIC_STICK = 3;
/** Durée d'appui sur le stick pour quitter le casque. */
export const DUREE_QUITTER_S = 1;
const PAS_VITESSE_KMH = 0.5;

/** Transforme l'état brut des manettes XR en gestes, une seule fois par appui (main par main). */
export class LecteurManettesXR {
  private precedents = new Map<string, Set<Geste>>();
  /** Temps d'appui sur le stick par main ; Infinity une fois la sortie déclenchée (jusqu'au relâchement). */
  private appuisStick = new Map<string, number>();

  constructor(private readonly dureeQuitterS = DUREE_QUITTER_S) {}

  reinitialiser(): void {
    this.precedents = new Map();
    this.appuisStick = new Map();
  }

  /** `dt` : temps écoulé depuis la lecture précédente (pour l'appui long sur le stick). */
  lire(entrees: ReadonlyArray<EntreeXR>, dt = 0): LectureXR {
    const lecture: LectureXR = { actions: [], vitesseDelta: 0, basculerAuto: false, quitterXR: false };
    const vues = new Map<string, Set<Geste>>();
    const appuis = new Map<string, number>();
    for (const entree of entrees) {
      const pad = entree.gamepad;
      if (!pad) continue; // mains nues, regard : pas de boutons
      const precedent = this.precedents.get(entree.handedness) ?? new Set<Geste>();
      const actuel = new Set<Geste>();
      for (const [i, geste] of BOUTONS) if (pad.buttons[i]?.pressed) actuel.add(geste);
      // Stick sur les axes 2-3 (xr-standard) ; 0-1 sur les rares manettes qui n'en ont que deux.
      const base = pad.axes.length >= 4 ? 2 : 0;
      let x = pad.axes[base] ?? 0;
      let y = pad.axes[base + 1] ?? 0;
      if (!Number.isFinite(x)) x = 0;
      if (!Number.isFinite(y)) y = 0;
      // En diagonale, seul l'axe dominant agit (couloir ou vitesse, jamais les deux).
      if (Math.abs(x) >= Math.abs(y)) y = 0;
      else x = 0;
      const seuil = (g: Geste) => (precedent.has(g) ? SEUIL_RELACHE : SEUIL_STICK);
      if (x < -seuil('gauche')) actuel.add('gauche');
      if (x > seuil('droite')) actuel.add('droite');
      if (y < -seuil('plus')) actuel.add('plus'); // stick poussé vers l'avant : axe négatif
      if (y > seuil('moins')) actuel.add('moins');

      for (const g of actuel) {
        if (precedent.has(g)) continue;
        if (g === 'plus') lecture.vitesseDelta += PAS_VITESSE_KMH;
        else if (g === 'moins') lecture.vitesseDelta -= PAS_VITESSE_KMH;
        else if (g === 'auto') lecture.basculerAuto = true;
        else lecture.actions.push(g);
      }
      vues.set(entree.handedness, actuel);

      if (pad.buttons[CLIC_STICK]?.pressed) {
        const tenu = (this.appuisStick.get(entree.handedness) ?? 0) + dt;
        if (tenu >= this.dureeQuitterS - 1e-9 && tenu !== Infinity) {
          lecture.quitterXR = true;
          appuis.set(entree.handedness, Infinity);
        } else appuis.set(entree.handedness, tenu);
      }
    }
    this.precedents = vues;
    this.appuisStick = appuis;
    return lecture;
  }
}

/**
 * Les manettes de la session XR en cours : lues une fois par image par l'écran de course,
 * qui applique les réglages de vitesse ; les actions de jeu attendent que le mode les prenne.
 */
export class ManettesXR {
  private readonly lecteur = new LecteurManettesXR();
  private file: Action[] = [];

  constructor(private readonly session: () => XRSession | null) {}

  /** Vrai pendant une session : les manettes du casque ne doivent pas être relues via l'API Gamepad. */
  manettesOccupees(): boolean {
    return this.session() !== null;
  }

  /**
   * Lit les manettes (une fois par image). Les actions non prises depuis l'image précédente sont jetées :
   * la file ne grossit pas en course libre, où aucun mode ne la vide.
   */
  sonder(dt: number): Omit<LectureXR, 'actions'> {
    this.file = [];
    const s = this.session();
    if (!s) {
      this.lecteur.reinitialiser();
      return { vitesseDelta: 0, basculerAuto: false, quitterXR: false };
    }
    const { actions, ...reglages } = this.lecteur.lire(Array.from(s.inputSources), dt);
    this.file = actions;
    return reglages;
  }

  /** Renvoie puis vide les actions de jeu en attente. */
  prendre(): Action[] {
    const actions = this.file;
    this.file = [];
    return actions;
  }

  /** Brève vibration des manettes (choc dans le jeu) ; sans effet si le casque ne la propose pas. */
  vibrer(intensite = 0.6, dureeMs = 120): void {
    const s = this.session();
    if (!s) return;
    for (const source of Array.from(s.inputSources)) {
      const pad = source.gamepad as (Gamepad & { hapticActuators?: ReadonlyArray<{ pulse?: (v: number, ms: number) => Promise<boolean> }> }) | undefined;
      if (!pad) continue;
      try {
        const pulse = pad.hapticActuators?.[0]?.pulse;
        if (pulse) void pulse.call(pad.hapticActuators![0], intensite, dureeMs).catch(() => undefined);
        else
          void pad.vibrationActuator
            ?.playEffect('dual-rumble', { duration: dureeMs, strongMagnitude: intensite, weakMagnitude: intensite })
            .catch(() => undefined);
      } catch {
        // vibration indisponible : ignorée
      }
    }
  }
}
