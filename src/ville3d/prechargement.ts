/**
 * Préchargement des tuiles du mode « Ville en 3D » (calculs purs) : où placer les caméras invisibles qui
 * demandent les tuiles à l'avance, et quand la préparation du départ est terminée.
 * Les tuiles ne sont gardées qu'en mémoire (cache LRU de la bibliothèque), jamais sur l'appareil.
 */
import type { Polyligne, PointOriente } from '../streetview/geo';
import type { Vec3 } from './repere';
import { directionCap, DRONE, type PoseCamera } from './suivi';

/** Distance du trajet préchargée avant le départ (m). */
export const PRECHARGE_DEPART_M = 300;
/** Écart entre deux caméras de préchargement le long du trajet (m). */
export const PAS_PRECHARGE_M = 50;
/** Fenêtre de calcul du cap des caméras de préchargement (m). */
const FENETRE_CAP_M = 15;

/** Anticipation en course : bornes (m) et horizon (s) — la caméra d'anticipation vise où l'on sera dans ~1 min. */
export const ANTICIPATION = { minM: 150, maxM: 300, horizonS: 60 } as const;

/** Visée des caméras invisibles : plus loin que la vue drone (plongeante) pour couvrir la rue devant. */
export const VISEE_PRECHARGE_M = 60;

/**
 * Pose d'une caméra invisible pour un coureur qui serait en `p` (au sol), orienté selon `capDeg` :
 * à la hauteur et au recul de la vue drone, regard vers le sol `VISEE_PRECHARGE_M` plus loin.
 */
export function poseCameraPrechargement(p: Vec3, capDeg: number): PoseCamera {
  const d = directionCap(capDeg);
  return {
    position: { x: p.x - d.x * DRONE.recul, y: p.y + DRONE.hauteur, z: p.z - d.z * DRONE.recul },
    cible: { x: p.x + d.x * VISEE_PRECHARGE_M, y: p.y, z: p.z + d.z * VISEE_PRECHARGE_M },
  };
}

/** Distance (m) devant le coureur où placer la caméra d'anticipation, selon sa vitesse. */
export function distanceAnticipation(vitesseKmh: number): number {
  const v = Number.isFinite(vitesseKmh) ? Math.max(0, vitesseKmh) : 0;
  const d = (v / 3.6) * ANTICIPATION.horizonS;
  return Math.min(ANTICIPATION.maxM, Math.max(ANTICIPATION.minM, d));
}

/**
 * Points (position + cap) où poser les caméras de préchargement : tous les `pasM` mètres après le départ,
 * jusqu'à `longueurM` plus loin (bornés à l'arrivée, sans doublon). Le départ lui-même est couvert par la
 * caméra principale.
 */
export function positionsPrechargement(
  poly: Pick<Polyligne, 'longueurM' | 'pointA'>,
  departM: number,
  longueurM = PRECHARGE_DEPART_M,
  pasM = PAS_PRECHARGE_M,
): Array<PointOriente & { d: number }> {
  if (pasM <= 0) throw new Error('Pas invalide');
  const debut = Math.min(Math.max(0, departM), poly.longueurM);
  const res: Array<PointOriente & { d: number }> = [];
  for (let ecart = pasM; ecart <= longueurM + 1e-9; ecart += pasM) {
    const d = Math.min(poly.longueurM, debut + ecart);
    if (d - debut < 1e-6 || res.some((p) => Math.abs(p.d - d) < 1e-6)) continue;
    res.push({ d, ...poly.pointA(d, FENETRE_CAP_M) });
  }
  return res;
}

/** Fin de la préparation : chargement presque complet et rien en attente pendant `calmeS`, ou au plus tard `maxS`. */
export const PREPARATION = { seuil: 0.95, calmeS: 1, maxS: 30 } as const;

export interface MesurePreparation {
  /** Avancement du chargement des tuiles (0 → 1), `loadProgress` de la bibliothèque. */
  progression: number;
  /** Tuiles en file, en téléchargement ou en décodage. */
  enAttente: number;
  /** Le tileset racine est chargé (sans lui, rien n'est encore demandé). */
  racine: boolean;
  /** Erreur (jeton, réseau, pas de scène) : on n'attend pas. */
  erreur: boolean;
}

export interface SuiviPreparation {
  ecouleS: number;
  /** Temps passé d'affilée avec un chargement complet et rien en attente. */
  calmeS: number;
  /** Pourcentage affiché (ne recule jamais ; 100 seulement à la fin). */
  pourcent: number;
  finie: boolean;
}

export function nouvellePreparation(): SuiviPreparation {
  return { ecouleS: 0, calmeS: 0, pourcent: 0, finie: false };
}

/** Avance le suivi de la préparation d'une image (`dt` secondes) avec la mesure courante. */
export function avancerPreparation(s: SuiviPreparation, dt: number, m: MesurePreparation): SuiviPreparation {
  if (s.finie) return s;
  const ecouleS = s.ecouleS + Math.max(0, dt);
  const complet = m.racine && m.enAttente === 0 && m.progression >= PREPARATION.seuil;
  const calmeS = complet ? s.calmeS + Math.max(0, dt) : 0;
  const finie = m.erreur || ecouleS >= PREPARATION.maxS || calmeS >= PREPARATION.calmeS;
  const brut = m.racine ? Math.max(0, Math.min(1, m.progression)) * 100 : 0;
  const pourcent = finie ? 100 : Math.min(99, Math.max(s.pourcent, Math.floor(brut)));
  return { ecouleS, calmeS, pourcent, finie };
}

/** Erreurs de la scène qui viennent du jeton (refusé ou non autorisé pour cette adresse). */
const ERREUR_JETON = /jeton Cesium ion refusé|accès refusé par Cesium ion/;

/**
 * Jeton de repli après un refus : le jeton intégré au site, si l'échec vient du jeton saisi sur l'appareil,
 * qu'un jeton intégré différent existe et qu'on n'a pas déjà réessayé. Sinon null.
 */
export function jetonDeRepli(opts: {
  erreur: string | null;
  jetonUtilise: string;
  jetonSaisi: string;
  integre: string;
  dejaReessaye: boolean;
}): string | null {
  const { erreur, jetonUtilise, jetonSaisi, integre, dejaReessaye } = opts;
  if (dejaReessaye || !erreur || !ERREUR_JETON.test(erreur)) return null;
  const i = integre.trim();
  if (!i || !jetonSaisi || jetonUtilise !== jetonSaisi || i === jetonSaisi) return null;
  return i;
}

export const NOTE_REPLI = 'Jeton saisi refusé — jeton intégré utilisé';
