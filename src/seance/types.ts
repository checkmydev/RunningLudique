import type { ResultatArcade } from '../jeu/arcade/types';

export type IdMode = 'libre' | 'arcade' | 'streetview';

/** Bilan d'une séance Street View : avancée sur le trajet suivi. */
export interface ResultatStreetView {
  type: 'streetview';
  /** « Bruxelles → Paris ». */
  trajet: string;
  /** Distance gagnée sur le trajet pendant la séance (m). */
  gainM: number;
  /** Position sur le trajet en fin de séance (m). */
  parcoursM: number;
  totalM: number;
}

/** Résultat propre au mode. Les résultats Arcade déjà enregistrés n'ont pas de champ `type`. */
export type ResultatMode = ResultatArcade | ResultatStreetView;

export function estResultatStreetView(r: ResultatMode | undefined): r is ResultatStreetView {
  return !!r && (r as ResultatStreetView).type === 'streetview';
}

export interface Echantillon {
  /** Seconde de course (1, 2, 3…). */
  s: number;
  vitesseKmh: number;
  distanceM: number;
}

export interface Sortie {
  id?: number;
  /** Date ISO de fin. */
  date: string;
  mode: IdMode;
  dureeS: number;
  distanceM: number;
  echantillons: Echantillon[];
  resultat?: ResultatMode;
}

export interface EtatSeance {
  dureeS: number;
  distanceM: number;
  vitesseKmh: number;
  enPause: boolean;
}
