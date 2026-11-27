import type { ManettesXR } from '../commandes/xr';
import type { Monde } from '../monde/monde';
import type { EtatSeance, IdMode, ResultatMode } from '../seance/types';

/** Ce qu'un mode de jeu ajoute à l'écran de course. */
export interface ModeJeu {
  readonly id: IdMode;
  /** Le mode n'affiche pas le monde 3D (ni casque XR) : l'écran de course reste en 2D. */
  readonly sans3D?: boolean;
  /**
   * Installe le HUD, les boutons et les objets 3D du mode dans l'écran `.course`.
   * `manettes` : manettes du casque XR (null sans WebGL), actives seulement pendant une session.
   */
  monter(ecran: HTMLElement, monde: Monde | null, manettes: ManettesXR | null): void;
  /** Appelé à chaque image, avant le rendu. */
  image(dt: number, etat: EtatSeance): void;
  resultat(): ResultatMode | undefined;
  detruire(): void;
}
