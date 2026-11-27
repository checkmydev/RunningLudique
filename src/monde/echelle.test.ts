import { describe, expect, it } from 'vitest';
import { normaliser } from './echelle';

const boite = (min: [number, number, number], max: [number, number, number]) => ({
  min: { x: min[0], y: min[1], z: min[2] },
  max: { x: max[0], y: max[1], z: max[2] },
});

describe('normaliser', () => {
  it('met le modèle à la hauteur voulue, posé au sol et centré', () => {
    const n = normaliser(boite([-1, 2, -0.5], [1, 6, 1.5]), { hauteur: 2 });
    expect(n.echelle).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
    // bas à y = 2 × 0,5 = 1 → on descend de 1 ; centre z = 0,5 × 0,5 = 0,25
    expect(n.decalage.x).toBeCloseTo(0);
    expect(n.decalage.y).toBeCloseTo(-1);
    expect(n.decalage.z).toBeCloseTo(-0.25);
  });

  it('utilise la plus grande dimension pour « taille »', () => {
    const n = normaliser(boite([0, 0, 0], [4, 1, 2]), { taille: 1 });
    expect(n.echelle.x).toBeCloseTo(0.25);
    expect(n.decalage.x).toBeCloseTo(-0.5);
  });

  it('étire séparément largeur et hauteur quand les deux sont données', () => {
    const n = normaliser(boite([-1, 0, -0.1], [1, 1, 0.1]), { largeur: 1.3, hauteur: 0.6 });
    expect(n.echelle.x).toBeCloseTo(0.65);
    expect(n.echelle.y).toBeCloseTo(0.6);
    expect(n.echelle.z).toBeCloseTo(0.6);
  });

  it('ne divise pas par zéro sur une boîte plate', () => {
    const n = normaliser(boite([0, 0, 0], [0, 0, 0]), { hauteur: 3 });
    expect(n.echelle).toEqual({ x: 1, y: 1, z: 1 });
  });
});
