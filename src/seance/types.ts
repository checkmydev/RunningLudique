import type { ResultatArcade } from '../jeu/arcade/types';

export type IdMode = 'libre' | 'arcade';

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
  resultat?: ResultatArcade;
}

export interface EtatSeance {
  dureeS: number;
  distanceM: number;
  vitesseKmh: number;
  enPause: boolean;
}
