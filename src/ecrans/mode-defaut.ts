import type { IdMode } from '../seance/types';

/**
 * Mode présélectionné sur l'accueil : le dernier choisi, sinon l'Arcade sur le Quest (la course libre
 * n'y montre qu'un chemin vide) et la course libre ailleurs.
 */
export function modeParDefaut(stocke: string | null, userAgent: string): IdMode {
  if (stocke === 'arcade' || stocke === 'libre' || stocke === 'streetview' || stocke === 'ville3d' || stocke === 'quartierhd') return stocke;
  return /OculusBrowser/.test(userAgent) ? 'arcade' : 'libre';
}
