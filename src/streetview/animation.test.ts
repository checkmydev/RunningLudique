import { describe, expect, it } from 'vitest';
import { dureeFondu, facteurZoom, ZOOM_MAX } from './animation';

describe('dureeFondu', () => {
  it('70 % du temps attendu entre deux pas', () => {
    // 10 m à 36 km/h (10 m/s) : 1 s entre deux pas → 0,7 s
    expect(dureeFondu(10, 36)).toBeCloseTo(0.7, 9);
    // 5 m à 20 km/h : 0,9 s → 0,63 s
    expect(dureeFondu(5, 20)).toBeCloseTo(0.63, 9);
  });

  it('bornée entre 0,4 et 1,5 s', () => {
    expect(dureeFondu(5, 40)).toBe(0.4);
    expect(dureeFondu(20, 8)).toBe(1.5);
    expect(dureeFondu(10, 0)).toBe(1.5); // à l'arrêt
    expect(dureeFondu(10, NaN)).toBe(1.5);
  });
});

describe('facteurZoom', () => {
  it('va de 1 à ZOOM_MAX en parcourant la distance jusqu’à la vue suivante', () => {
    expect(ZOOM_MAX).toBeCloseTo(1.15, 9);
    expect(facteurZoom(0, 10)).toBe(1);
    expect(facteurZoom(5, 10)).toBeCloseTo(1.075, 9);
    expect(facteurZoom(10, 10)).toBeCloseTo(1.15, 9);
  });

  it('reste borné au-delà ou avant', () => {
    expect(facteurZoom(25, 10)).toBeCloseTo(1.15, 9);
    expect(facteurZoom(-3, 10)).toBe(1);
    expect(facteurZoom(3, 0)).toBeCloseTo(1.15, 9);
  });

  it('pas de zoom quand l’utilisateur demande moins d’animations', () => {
    expect(facteurZoom(5, 10, true)).toBe(1);
  });
});
