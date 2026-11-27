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
const SEUIL_STICK = 0.6;

export interface EtatManette {
  boutons: boolean[];
  axeX: number;
}

/** Transforme l'état brut d'une manette en actions, une seule fois par appui. */
export class LecteurManette {
  private precedent = new Set<Action>();

  lire(etat: EtatManette): Action[] {
    const actuel = new Set<Action>();
    for (const [i, action] of BOUTONS) if (etat.boutons[i]) actuel.add(action);
    if (etat.axeX < -SEUIL_STICK) actuel.add('gauche');
    if (etat.axeX > SEUIL_STICK) actuel.add('droite');
    const nouvelles = [...actuel].filter((a) => !this.precedent.has(a));
    this.precedent = actuel;
    return nouvelles;
  }
}
