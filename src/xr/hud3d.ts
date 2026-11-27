import * as THREE from 'three';
import { formaterDistance, formaterDuree } from '../ecrans/format';
import type { EtatSeance } from '../seance/types';

/** Ce que le panneau affiche ; `jeu` est null en course libre. */
export interface DonneesHud {
  seance: EtatSeance;
  jeu: { score: number; pieces: number; multiplicateur: number; boss: { pv: number; pvMax: number } | null } | null;
}

export interface TexteHud {
  vitesse: string;
  seance: string;
  jeu: string | null;
  /** Points de vie du boss (0 → 1), null sans boss. */
  boss: number | null;
}

export function texteHud(d: DonneesHud): TexteHud {
  const s = d.seance;
  const boss = d.jeu?.boss;
  return {
    vitesse: `${s.vitesseKmh.toFixed(1)} km/h`,
    seance: `${formaterDistance(s.distanceM)} · ${formaterDuree(s.dureeS)}${s.enPause ? ' · PAUSE' : ''}`,
    jeu: d.jeu ? `${d.jeu.score} pts · ${d.jeu.pieces} pièces · ×${d.jeu.multiplicateur}` : null,
    boss: boss ? Math.min(1, Math.max(0, boss.pv / boss.pvMax)) : null,
  };
}

/** Message de jeu affiché quelques instants (« Aïe ! », « Boss vaincu ! »). */
export class MessageTemporaire {
  private restantS = 0;
  private courant: string | null = null;

  constructor(private readonly dureeS: number) {}

  get texte(): string | null {
    return this.courant;
  }

  montrer(texte: string): void {
    this.courant = texte;
    this.restantS = this.dureeS;
  }

  avancer(dt: number): void {
    if (this.courant === null) return;
    this.restantS -= dt;
    if (this.restantS <= 1e-9) this.courant = null;
  }
}

/** Dit quand redessiner : `parSeconde` fois par seconde, ou tout de suite après `forcer()`. */
export class Cadence {
  private cumulS = 0;
  private force = false;

  constructor(private readonly parSeconde: number) {}

  forcer(): void {
    this.force = true;
  }

  avancer(dt: number): boolean {
    const periode = 1 / this.parSeconde;
    this.cumulS += dt;
    if (this.force || this.cumulS >= periode - 1e-9) {
      this.force = false;
      this.cumulS = this.cumulS >= periode - 1e-9 ? this.cumulS - periode : 0;
      if (this.cumulS > periode) this.cumulS = 0; // après une longue pause, pas de rattrapage
      return true;
    }
    return false;
  }
}

const LARGEUR_TEXTURE = 1024;
const HAUTEUR_TEXTURE = 512;
const LARGEUR_PANNEAU_M = 0.8;
/** Rappel discret en bas du panneau. */
export const AIDE_QUITTER = 'Stick enfoncé 1 s : quitter';
export const DISTANCE_M = 1.2;
export const SOUS_LES_YEUX_M = 0.5;
/** Hauteur des yeux mesurée pendant les premiers instants de la session, puis figée (pas de tangage). */
const CALAGE_S = 1.5;
const YEUX_PAR_DEFAUT_M = 1.6;

/** Inclinaison du panneau (autour de X) pour que sa face regarde les yeux, placés plus haut et plus près. */
export function inclinaisonPanneau(): number {
  return -Math.atan2(SOUS_LES_YEUX_M, DISTANCE_M);
}

/** Hauteur du panneau dans le repère du joueur, d'après celle des yeux dans ce même repère. */
export function hauteurPanneau(yeuxM: number): number {
  return yeuxM - SOUS_LES_YEUX_M;
}

/**
 * Panneau d'informations dans le casque (le DOM n'y est pas visible) : bas devant le joueur,
 * attaché au joueur et non à la tête, redessiné 4 fois par seconde.
 */
export class Hud3D {
  readonly objet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture;
  private readonly cadence = new Cadence(4);
  private readonly messages = new MessageTemporaire(1.5);
  private donnees: DonneesHud = { seance: { vitesseKmh: 0, distanceM: 0, dureeS: 0, enPause: false }, jeu: null };
  private calageS = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = LARGEUR_TEXTURE;
    canvas.height = HAUTEUR_TEXTURE;
    this.ctx = canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const hauteurM = (LARGEUR_PANNEAU_M * HAUTEUR_TEXTURE) / LARGEUR_TEXTURE;
    this.objet = new THREE.Mesh(
      new THREE.PlaneGeometry(LARGEUR_PANNEAU_M, hauteurM),
      // Toujours lisible : ni brouillard, ni masqué par un objet qui traverse le joueur.
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, fog: false }),
    );
    this.objet.renderOrder = 1000;
    this.objet.visible = false;
    this.objet.rotation.x = inclinaisonPanneau(); // tourné vers les yeux
    this.placer(YEUX_PAR_DEFAUT_M);
  }

  private placer(yeuxM: number): void {
    this.objet.position.set(0, hauteurPanneau(yeuxM), -DISTANCE_M);
  }

  seance(etat: EtatSeance): void {
    this.donnees.seance = etat;
  }

  jeu(infos: DonneesHud['jeu']): void {
    this.donnees.jeu = infos;
  }

  message(texte: string): void {
    this.messages.montrer(texte);
    this.cadence.forcer();
  }

  /**
   * `visible` : dans le casque ; `yeuxM` : hauteur de la tête dans le repère du joueur (espace de référence XR),
   * null tant que le casque n'a pas donné de pose.
   */
  mettreAJour(dt: number, visible: boolean, yeuxM: number | null): void {
    this.messages.avancer(dt);
    if (!visible) {
      this.objet.visible = false;
      this.calageS = 0;
      return;
    }
    if (!this.objet.visible) this.cadence.forcer();
    this.objet.visible = true;
    if (this.calageS < CALAGE_S && yeuxM !== null) {
      this.calageS += dt;
      this.placer(yeuxM);
    }
    if (this.cadence.avancer(dt)) this.dessiner();
  }

  private dessiner(): void {
    const c = this.ctx;
    if (!c) return;
    const t = texteHud(this.donnees);
    const L = LARGEUR_TEXTURE;
    const H = HAUTEUR_TEXTURE;
    c.clearRect(0, 0, L, H);
    c.fillStyle = 'rgba(27, 42, 74, 0.78)';
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(8, 8, L - 16, H - 16, 48);
    else c.rect(8, 8, L - 16, H - 16);
    c.fill();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = '800 120px system-ui, sans-serif';
    c.fillText(t.vitesse, L / 2, 90, L - 80);
    c.font = '700 64px system-ui, sans-serif';
    c.fillText(t.seance, L / 2, 190, L - 80);
    if (t.jeu) c.fillText(t.jeu, L / 2, 262, L - 80);
    if (t.boss !== null) {
      c.fillStyle = 'rgba(255, 255, 255, 0.25)';
      c.fillRect(160, 308, L - 320, 24);
      c.fillStyle = '#e63946';
      c.fillRect(160, 308, (L - 320) * t.boss, 24);
    }
    c.fillStyle = 'rgba(255, 255, 255, 0.6)';
    c.font = '600 48px system-ui, sans-serif';
    c.fillText(AIDE_QUITTER, L / 2, 456, L - 80);
    const message = this.messages.texte;
    if (message) {
      c.fillStyle = '#ffd166';
      c.font = '800 72px system-ui, sans-serif';
      c.fillText(message, L / 2, 385, L - 80);
    }
    this.texture.needsUpdate = true;
  }

  detruire(): void {
    this.objet.removeFromParent();
    this.objet.geometry.dispose();
    this.objet.material.dispose();
    this.texture.dispose();
  }
}
