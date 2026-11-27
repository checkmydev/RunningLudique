export interface MesureBrute {
  /** Horodatage en millisecondes. */
  t: number;
  vitesseKmh: number;
  inclinaisonPct: number | null;
}

export type Ecouteur = (m: MesureBrute) => void;

export interface SourceTapis {
  readonly nom: string;
  demarrer(): Promise<void>;
  arreter(): void;
  surMesure(e: Ecouteur): void;
  surDeconnexion(e: () => void): void;
  /** Présent seulement pour les sources physiques. */
  reconnecter?(): Promise<void>;
}
