import type { Action } from './types';

/** Disposition standard de l'API Gamepad : 0=A, 1=B, 2=X, 5=R1, 12=haut, 14=gauche, 15=droite. */
const BOUTONS: ReadonlyArray<readonly [number, Action]> = [
  [14, 'gauche'],
  [15, 'droite'],
  [0, 'sauter'],
  [12, 'sauter'],
  [1, 'tirer'],
  [2, 'tirer'],
  [5, 'tirer'],
];
export const SEUIL_STICK = 0.6;
export const SEUIL_RELACHE = 0.3;
/** Boutons fiables sur une manette sans disposition standard. */
const BOUTONS_NON_STANDARD = new Set([0, 1]);

export interface EtatManette {
  boutons: boolean[];
  axeX: number;
  /** Disposition standard (mapping === 'standard') ; sinon seuls les boutons 0, 1 et le stick sont lus. */
  standard: boolean;
}

/** Transforme l'état brut d'une manette en actions, une seule fois par appui. */
export class LecteurManette {
  private precedent = new Set<Action>();

  reinitialiser(): void {
    this.precedent = new Set();
  }

  lire(etat: EtatManette): Action[] {
    const actuel = new Set<Action>();
    for (const [i, action] of BOUTONS) if ((etat.standard || BOUTONS_NON_STANDARD.has(i)) && etat.boutons[i]) actuel.add(action);
    const seuil = (a: Action) => (this.precedent.has(a) ? SEUIL_RELACHE : SEUIL_STICK);
    if (etat.axeX < -seuil('gauche')) actuel.add('gauche');
    if (etat.axeX > seuil('droite')) actuel.add('droite');
    const nouvelles = [...actuel].filter((a) => !this.precedent.has(a));
    this.precedent = actuel;
    return nouvelles;
  }
}
