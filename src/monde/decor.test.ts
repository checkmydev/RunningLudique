import { describe, expect, it } from 'vitest';
import { Decor } from './decor';

describe('Decor', () => {
  it('recycle les objets pour qu’ils restent dans la bande visible', () => {
    const d = new Decor(() => 0.5);
    d.avancer(250);
    d.avancer(3.3);
    const zs = d.positionsZ();
    expect(zs.length).toBeGreaterThan(50);
    expect(zs.every((z) => z <= 10 && z > -90)).toBe(true);
  });

  it('ignore les distances non finies', () => {
    const d = new Decor(() => 0.5);
    const avant = d.positionsZ();
    d.avancer(NaN);
    d.avancer(Infinity);
    expect(d.positionsZ()).toEqual(avant);
  });
});
