import type { ResultatArcade } from '../jeu/arcade/types';
import type { Monde } from '../monde/monde';
import type { EtatSeance, IdMode } from '../seance/types';

/** Ce qu'un mode de jeu ajoute à l'écran de course. */
export interface ModeJeu {
  readonly id: IdMode;
  /** Installe le HUD, les boutons et les objets 3D du mode dans l'écran `.course`. */
  monter(ecran: HTMLElement, monde: Monde | null): void;
  /** Appelé à chaque image, avant le rendu. */
  image(dt: number, etat: EtatSeance): void;
  resultat(): ResultatArcade | undefined;
  detruire(): void;
}
