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
  mode: 'libre';
  dureeS: number;
  distanceM: number;
  echantillons: Echantillon[];
}

export interface EtatSeance {
  dureeS: number;
  distanceM: number;
  vitesseKmh: number;
  enPause: boolean;
}
