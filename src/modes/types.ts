import type * as THREE from 'three';
import type { ManettesXR } from '../commandes/xr';
import type { Modeles } from '../monde/modeles';
import type { Affichage, Monde } from '../monde/monde';
import type { EtatSeance, IdMode, ResultatMode } from '../seance/types';
import type { ModeXR } from '../xr/session';

/** Ce que reçoit un mode qui dessine sa propre scène 3D : le moteur unique de l'appli et les modèles chargés. */
export interface ContexteScene {
  moteur: THREE.WebGLRenderer;
  modeles: Modeles | null;
}

/** Ce qu'un mode de jeu ajoute à l'écran de course. */
export interface ModeJeu {
  readonly id: IdMode;
  /** Le mode n'affiche pas le monde 3D (ni casque XR) : l'écran de course reste en 2D. */
  readonly sans3D?: boolean;
  /**
   * Le mode dessine sa propre scène avec le moteur (pas le `Monde` des couloirs) : il reçoit `scene` au montage,
   * et l'écran de course appelle `afficher()` à chaque image et `redimensionner()` au changement de taille.
   */
  readonly scenePropre?: boolean;
  /** Modes de casque proposés par un mode à scène propre (aucun si absent). */
  readonly modesXR?: readonly ModeXR[];
  /**
   * Installe le HUD, les boutons et les objets 3D du mode dans l'écran `.course`.
   * `manettes` : manettes du casque XR (null sans WebGL), actives seulement pendant une session.
   * `scene` : moteur et modèles pour un mode à scène propre (null sans WebGL ou pour les autres modes).
   */
  monter(ecran: HTMLElement, monde: Monde | null, manettes: ManettesXR | null, scene?: ContexteScene | null): void;
  /** Appelé à chaque image, avant le rendu. */
  image(dt: number, etat: EtatSeance): void;
  /** Rendu de la scène propre au mode. */
  afficher?(): void;
  redimensionner?(): void;
  /** Entrée / sortie du casque pour un mode à scène propre. */
  definirAffichage?(affichage: Affichage, solConnu: boolean): void;
  /**
   * Le mode prépare son départ (tuiles à précharger) : tant que c'est vrai — et avant même son montage —
   * l'écran de course fige la séance comme une pause (mesures ignorées, distance et durée arrêtées).
   */
  enPreparation?(): boolean;
  resultat(): ResultatMode | undefined;
  detruire(): void;
}
