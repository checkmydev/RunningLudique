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
}

type Geste = Action | 'plus' | 'moins' | 'auto';

/** Manettes du Quest (disposition xr-standard) : 0 gâchette, 1 poignée, 4 A/X, 5 B/Y ; stick sur les axes 2-3. */
const BOUTONS: ReadonlyArray<readonly [number, Geste]> = [
  [0, 'tirer'],
  [1, 'sauter'],
  [4, 'sauter'],
  [5, 'auto'],
];
const PAS_VITESSE_KMH = 0.5;

/** Transforme l'état brut des manettes XR en gestes, une seule fois par appui (main par main). */
export class LecteurManettesXR {
  private precedents = new Map<string, Set<Geste>>();

  reinitialiser(): void {
    this.precedents = new Map();
  }

  lire(entrees: ReadonlyArray<EntreeXR>): LectureXR {
    const lecture: LectureXR = { actions: [], vitesseDelta: 0, basculerAuto: false };
    const vues = new Map<string, Set<Geste>>();
    for (const entree of entrees) {
      const pad = entree.gamepad;
      if (!pad) continue; // mains nues, regard : pas de boutons
      const precedent = this.precedents.get(entree.handedness) ?? new Set<Geste>();
      const actuel = new Set<Geste>();
      for (const [i, geste] of BOUTONS) if (pad.buttons[i]?.pressed) actuel.add(geste);
      // Stick sur les axes 2-3 (xr-standard) ; 0-1 sur les rares manettes qui n'en ont que deux.
      const base = pad.axes.length >= 4 ? 2 : 0;
      const x = pad.axes[base] ?? 0;
      const y = pad.axes[base + 1] ?? 0;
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
    }
    this.precedents = vues;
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

  sonder(): Omit<LectureXR, 'actions'> {
    const s = this.session();
    if (!s) {
      this.lecteur.reinitialiser();
      this.file = [];
      return { vitesseDelta: 0, basculerAuto: false };
    }
    const { actions, ...reglages } = this.lecteur.lire(Array.from(s.inputSources));
    this.file.push(...actions);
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
