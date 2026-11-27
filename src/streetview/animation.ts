/** Animation des vues : durée du fondu selon l'allure, zoom lent piloté par la distance (effet « Ken Burns »). */

export const FONDU_MIN_S = 0.4;
export const FONDU_MAX_S = 1.5;
/** Part du temps entre deux pas occupée par le fondu. */
const PART_FONDU = 0.7;
export const ZOOM_MAX = 1.15;

/**
 * Durée du fondu enchaîné (s) : 70 % du temps attendu entre deux pas (longueur du pas / vitesse),
 * bornée entre 0,4 et 1,5 s. À l'arrêt, la plus longue.
 */
export function dureeFondu(pasM: number, vitesseKmh: number): number {
  const v = vitesseKmh / 3.6;
  if (!(v > 0) || !(pasM > 0)) return FONDU_MAX_S;
  return Math.min(FONDU_MAX_S, Math.max(FONDU_MIN_S, (PART_FONDU * pasM) / v));
}

/**
 * Agrandissement de la vue affichée : de 1 au départ de sa vue à ZOOM_MAX à la vue suivante, selon la
 * distance parcourue (et non le temps : il s'arrête quand le coureur s'arrête). 1 si moins d'animations.
 */
export function facteurZoom(parcouruM: number, jusquaSuivanteM: number, reduit = false): number {
  if (reduit) return 1;
  const t = jusquaSuivanteM > 0 ? Math.min(1, Math.max(0, parcouruM / jusquaSuivanteM)) : 1;
  return 1 + (ZOOM_MAX - 1) * t;
}
