import { describe, expect, it } from 'vitest';
import { BoucleQuartier, lireDescription, texteAttributionsQuartier } from './description';

/** Portion de 100 m plein ouest (≈ 0,001421° de longitude à 50,85° N), qui monte de 2 m. */
const DESC = {
  id: 'essai',
  nom: 'essai',
  origine: { lat: 50.8467, lon: 4.3525, altitudeDNG: 18 },
  trajet: {
    id: 'bxl-paris',
    debutM: 0,
    finM: 100,
    points: [
      [50.8467, 4.3525, 0],
      [50.8467, 4.3525 - 0.000710, 1],
      [50.8467, 4.3525 - 0.001421, 2],
    ] as Array<[number, number, number]>,
  },
  sol: { cadre: { x0: -150, z0: -50, largeur: 200, hauteur: 100 }, revetements: ['asphalte'], tailleDetailM: { asphalte: 2 } },
  boite: { min: [0, 0, 0], max: [1, 1, 1] },
  arbres: [[1, 0, 2], 'pas un arbre'],
  attributions: { batiments: 'UrbIS', photos: null, rues: 'OSM' },
};

describe('description du quartier', () => {
  it('valide la forme et filtre les objets mal formés', () => {
    const d = lireDescription(DESC);
    expect(d.arbres).toEqual([[1, 0, 2]]);
    expect(d.bornes).toEqual([]);
    expect(() => lireDescription({ ...DESC, trajet: { points: [[1, 2]] } })).toThrow(/trajet/);
    expect(() => lireDescription(null)).toThrow();
  });

  it('attributions sur une ligne, sans les entrées vides', () => {
    expect(texteAttributionsQuartier(lireDescription(DESC))).toBe('UrbIS · OSM');
  });
});

describe('boucle du coureur', () => {
  const boucle = new BoucleQuartier(lireDescription(DESC));

  it('longueur de la portion', () => {
    expect(boucle.longueurM).toBeCloseTo(100, 0);
  });

  it('départ à l’origine, cap ouest, sol interpolé', () => {
    const p = boucle.position(0);
    expect(p.pied.x).toBeCloseTo(0, 3);
    expect(p.pied.z).toBeCloseTo(0, 3);
    expect(p.cap).toBeCloseTo(270, 0);
    expect(p.tour).toBe(1);
    const milieu = boucle.position(boucle.longueurM / 4);
    expect(milieu.pied.x).toBeCloseTo(-boucle.longueurM / 4, 0);
    expect(milieu.pied.y).toBeCloseTo(0.5, 1);
  });

  it('au bout de la portion, retour au début (tour suivant)', () => {
    const L = boucle.longueurM;
    const p = boucle.position(L + 10);
    expect(p.tour).toBe(2);
    expect(p.dansTour).toBeCloseTo(10);
    expect(p.pied.x).toBeCloseTo(-10, 0);
    expect(boucle.position(3 * L + 1).tour).toBe(4);
  });

  it('distances invalides : au départ', () => {
    expect(boucle.position(Number.NaN).dansTour).toBe(0);
    expect(boucle.position(-5).tour).toBe(1);
  });
});
