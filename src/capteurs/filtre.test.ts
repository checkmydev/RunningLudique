import { describe, expect, it } from 'vitest';
import { FiltreVitesse } from './filtre';

describe('FiltreVitesse', () => {
  it('prend la première valeur telle quelle puis lisse', () => {
    const f = new FiltreVitesse();
    expect(f.appliquer(10)).toBe(10);
    expect(f.appliquer(12)).toBeCloseTo(10.6, 5);
  });

  it('ignore les valeurs aberrantes', () => {
    const f = new FiltreVitesse();
    f.appliquer(10);
    expect(f.appliquer(40)).toBe(10);
    expect(f.appliquer(Number.NaN)).toBe(10);
    expect(f.appliquer(-1)).toBe(10);
  });

  it("passe à 0 immédiatement à l'arrêt", () => {
    const f = new FiltreVitesse();
    f.appliquer(10);
    expect(f.appliquer(0.3)).toBe(0);
    expect(f.appliquer(8)).toBe(8);
  });
});
