import type { ModeJeu } from './types';

/** Course sans jeu : le comportement du plan 1. */
export class ModeLibre implements ModeJeu {
  readonly id = 'libre' as const;
  monter(): void {}
  image(): void {}
  resultat(): undefined {
    return undefined;
  }
  detruire(): void {}
}
