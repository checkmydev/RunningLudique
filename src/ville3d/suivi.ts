/**
 * Suivi du coureur dans la ville (calculs purs) : cap lissé, hauteur du sol lissée, placement de la caméra.
 * Repère local : x est, y haut, z sud (voir `repere.ts`).
 */
import type { Vec3 } from './repere';

export type VueVille = 'drone' | 'coureur';

/** Direction horizontale (unitaire) d'un cap en degrés (0 = nord = −z, 90 = est = +x). */
export function directionCap(capDeg: number): Vec3 {
  const c = (capDeg * Math.PI) / 180;
  return { x: Math.sin(c), y: 0, z: -Math.cos(c) };
}

/** Rotation autour de Y (radians, convention three.js) qui tourne un objet regardant −Z vers ce cap. */
export function rotationYDuCap(capDeg: number): number {
  return -(capDeg * Math.PI) / 180;
}

/**
 * Vue drone : poursuite plongeante — haut au-dessus du coureur et juste derrière lui, regard vers le sol un peu
 * devant. Le coureur reste dans le tiers bas de l'image et la caméra plonge dans la rue entre les façades
 * au lieu de raser les toits.
 */
export const DRONE = { recul: 8, hauteur: 25, viseeAvant: 10, viseeHaut: 0 } as const;
/** Levée maximale de la caméra drone quand un bâtiment cache le coureur. */
export const LEVEE_OCCULTATION_M = 15;
/** Constante de temps de la levée (montée / descente douces). */
const LEVEE_TAU_S = 0.8;

/** Rapproche la levée anti-occultation de sa cible : `LEVEE_OCCULTATION_M` si un bâtiment cache le coureur, 0 sinon. */
export function ajusterLevee(levee: number, occulte: boolean, dt: number): number {
  const cible = occulte ? LEVEE_OCCULTATION_M : 0;
  return levee + (cible - levee) * facteurLissage(dt, LEVEE_TAU_S);
}
/** Vue coureur : à hauteur des yeux. */
export const YEUX_M = 1.7;
const VISEE_COUREUR_M = 20;

export interface PoseCamera {
  position: Vec3;
  cible: Vec3;
}

/**
 * Pose de la caméra pour un coureur posé en `p` (au sol) et orienté selon `capDeg`.
 * `levee` : hauteur ajoutée tant que le sol n'est pas connu (on voit la ville se charger d'en haut).
 */
export function poseCamera(p: Vec3, capDeg: number, vue: VueVille, levee = 0): PoseCamera {
  const d = directionCap(capDeg);
  if (vue === 'coureur') {
    const yeux = { x: p.x, y: p.y + YEUX_M + levee, z: p.z };
    return { position: yeux, cible: { x: yeux.x + d.x * VISEE_COUREUR_M, y: p.y + YEUX_M, z: yeux.z + d.z * VISEE_COUREUR_M } };
  }
  return {
    position: { x: p.x - d.x * DRONE.recul, y: p.y + DRONE.hauteur + levee, z: p.z - d.z * DRONE.recul },
    cible: { x: p.x + d.x * DRONE.viseeAvant, y: p.y + DRONE.viseeHaut, z: p.z + d.z * DRONE.viseeAvant },
  };
}

/** Facteur d'un lissage exponentiel de constante de temps `tauS` sur `dt` (0 : immobile, 1 : atteint). */
export function facteurLissage(dt: number, tauS: number): number {
  if (tauS <= 0) return 1;
  return 1 - Math.exp(-Math.max(0, dt) / tauS);
}

/** Écart signé le plus court de `a` vers `b` (degrés, dans ]−180, 180]). */
export function ecartAngle(a: number, b: number): number {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
}

/** Rapproche un cap de sa cible par le plus court chemin (passage 359° → 1° sans tour complet). */
export function lisserCap(courant: number, cible: number, dt: number, tauS = 0.6): number {
  const v = courant + ecartAngle(courant, cible) * facteurLissage(dt, tauS);
  return ((v % 360) + 360) % 360;
}

/** Rapproche un point de sa cible (lissage exponentiel). */
export function rapprocher(v: Vec3, cible: Vec3, dt: number, tauS: number): Vec3 {
  const k = facteurLissage(dt, tauS);
  return { x: v.x + (cible.x - v.x) * k, y: v.y + (cible.y - v.y) * k, z: v.z + (cible.z - v.z) * k };
}

/** Hauteur supposée du sol (m au-dessus de l'ellipsoïde) avant la première mesure : ondulation du géoïde ≈ 45 m + relief. */
export const SOL_SUPPOSE_M = 60;
/** Levée de la caméra tant que le sol n'est pas trouvé. */
export const LEVEE_SANS_SOL_M = 60;

/**
 * Hauteur du sol sous le coureur, lissée : la première mesure est prise telle quelle, les suivantes
 * rapprochent doucement la valeur ; sans mesure (tuile pas encore chargée), on garde la dernière.
 */
export class SolLisse {
  private h: number;
  private connu = false;
  /** Temps écoulé depuis la dernière mesure réussie. */
  sansMesureS = 0;

  constructor(
    supposition = SOL_SUPPOSE_M,
    private readonly tauS = 0.35,
  ) {
    this.h = supposition;
  }

  get hauteur(): number {
    return this.h;
  }

  get estConnu(): boolean {
    return this.connu;
  }

  mesurer(mesure: number | null, dt: number): number {
    if (mesure === null || !Number.isFinite(mesure)) {
      this.sansMesureS += Math.max(0, dt);
      return this.h;
    }
    this.sansMesureS = 0;
    if (!this.connu) {
      this.connu = true;
      this.h = mesure;
    } else {
      this.h += (mesure - this.h) * facteurLissage(dt, this.tauS);
    }
    return this.h;
  }

  /** Décalage de toutes les hauteurs (changement d'origine du repère). */
  decaler(dy: number): void {
    this.h += dy;
  }
}

/** Au-dessus du dernier sol connu : départ du rayon vers le bas (évite les toits, ponts et arbres hauts). */
export const RAYON_AU_DESSUS_M = 4;
/** Départ du rayon quand le sol est inconnu ou perdu depuis longtemps : bien au-dessus des toits. */
export const RAYON_HAUT_M = 3000;
/** Au-delà de ce temps sans sol trouvé sous le coureur, on recherche depuis très haut. */
export const SOL_PERDU_S = 2;

/** Hauteur de départ du rayon vertical qui cherche le sol sous le coureur. */
export function departRayon(sol: Pick<SolLisse, 'hauteur' | 'estConnu' | 'sansMesureS'>): number {
  if (!sol.estConnu || sol.sansMesureS > SOL_PERDU_S) return sol.hauteur + RAYON_HAUT_M;
  return sol.hauteur + RAYON_AU_DESSUS_M;
}

/**
 * Le coureur n'est montré qu'en vue drone sur l'écran : en première personne (vue coureur, ou casque),
 * la caméra est dans sa tête.
 */
export function coureurVisible(vue: VueVille, affichage: string): boolean {
  return vue === 'drone' && affichage === 'ecran';
}

/** L'autre vue (bouton « Vue » de l'écran de course). */
export function autreVue(vue: VueVille): VueVille {
  return vue === 'drone' ? 'coureur' : 'drone';
}

/**
 * Points où l'on sonde le sol autour du coureur (m, repère local) : sous lui et à 3 m de part et d'autre.
 * Sous un arbre, le rayon central touche la cime ; les rayons voisins trouvent la chaussée à côté.
 */
export const ECARTS_SONDES_SOL: ReadonlyArray<{ x: number; z: number }> = [
  { x: 0, z: 0 },
  { x: 3, z: 0 },
  { x: -3, z: 0 },
  { x: 0, z: 3 },
  { x: 0, z: -3 },
];

/** Sol = l'impact le plus bas parmi tous les rayons (cimes d'arbres et auvents ignorés), null si aucun. */
export function solLePlusBas(impactsParRayon: ReadonlyArray<ReadonlyArray<number>>): number | null {
  let bas = Infinity;
  for (const impacts of impactsParRayon) for (const y of impacts) if (y < bas) bas = y;
  return Number.isFinite(bas) ? bas : null;
}
