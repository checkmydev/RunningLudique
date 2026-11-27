import { describe, expect, it } from 'vitest';
import { decalagePano } from './streetview';

describe('decalagePano', () => {
  it('centre le milieu du panorama quand le trajet va dans sa direction', () => {
    // image de 4 largeurs d'écran : milieu (2) au centre de l'écran (0,5) → décalage −1,5
    expect(decalagePano(90, 90)).toBeCloseTo(-1.5, 9);
  });

  it('tourne vers la droite quand le trajet est à droite du milieu', () => {
    expect(decalagePano(180, 90)).toBeCloseTo(-2.5, 9); // +90° = une largeur d'écran plus loin
    expect(decalagePano(0, 90)).toBeCloseTo(-0.5, 9);
  });

  it('reste dans une période de l’image (répétée horizontalement)', () => {
    const d = decalagePano(270, 90); // à l'opposé : bord de l'image
    expect(d).toBeLessThanOrEqual(0.5);
    expect(d).toBeGreaterThan(-3.5);
    expect(decalagePano(10, 0)).toBeCloseTo(decalagePano(370, 0), 9);
  });
});
