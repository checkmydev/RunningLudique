import { describe, expect, it } from 'vitest';
import { ETAGES, miseEnPageFacade, planDeFace, pointDeFace } from './facade.mjs';

const proche = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

describe('plan d’une face murale', () => {
  // mur de 8 m de large et 12 m de haut, face au sud (z = 5), bâtiment au nord (z < 5)
  const mur = [
    [0, 0, 5],
    [8, 0, 5],
    [8, 12, 5],
    [0, 12, 5],
    [0, 0, 5], // anneau fermé du shapefile
  ];

  it('normale extérieure, axes et dimensions', () => {
    const plan = planDeFace(mur, [4, 6, 0]);
    expect(proche(plan.normale, [0, 0, 1])).toBe(true);
    expect(proche(plan.u, [1, 0, 0])).toBe(true); // de gauche à droite pour qui regarde la façade
    expect(proche(plan.v, [0, 1, 0])).toBe(true);
    expect(plan.largeur).toBeCloseTo(8);
    expect(plan.hauteur).toBeCloseTo(12);
    expect(plan.aire).toBeCloseTo(96);
    expect(plan.pts2D).toHaveLength(4);
  });

  it('l’orientation ne dépend pas du sens de l’anneau', () => {
    const plan = planDeFace([...mur].reverse(), [4, 6, 0]);
    expect(proche(plan.normale, [0, 0, 1])).toBe(true);
  });

  it('(s, t) → point 3D : coins et milieu', () => {
    const plan = planDeFace(mur, [4, 6, 0]);
    expect(proche(pointDeFace(plan, 0, 0), [0, 0, 5])).toBe(true);
    expect(proche(pointDeFace(plan, 8, 12), [8, 12, 5])).toBe(true);
    expect(proche(pointDeFace(plan, 4, 6), [4, 6, 5])).toBe(true);
  });

  it('mur oblique face au nord-est : u horizontal, v vertical', () => {
    const c = Math.SQRT1_2;
    const oblique = [
      [0, 2, 0],
      [-3 * c, 2, -3 * c].map((v, i) => (i === 1 ? v : v)),
      [-3 * c, 9, -3 * c],
      [0, 9, 0],
    ];
    // mur de la droite x = z (au nord-ouest de l'origine) ; le bâtiment est au sud-ouest
    const plan = planDeFace(oblique, [-10, 5, 10]);
    expect(plan.normale[1]).toBeCloseTo(0);
    expect(plan.normale[0]).toBeCloseTo(c);
    expect(plan.normale[2]).toBeCloseTo(-c);
    expect(plan.u[1]).toBeCloseTo(0);
    expect(proche(plan.v, [0, 1, 0], 1e-9)).toBe(true);
    expect(plan.largeur).toBeCloseTo(3);
    expect(plan.hauteur).toBeCloseTo(7);
  });
});

describe('façade procédurale', () => {
  const rect = (l, h) => [
    [0, 0],
    [l, 0],
    [l, h],
    [0, h],
  ];

  it('maison de 3 travées et 15 m : rez commercial, 3 étages de fenêtres, corniche', () => {
    const m = miseEnPageFacade(rect(7.8, 15), 7.8, 15);
    expect(m.travees).toBe(3);
    // étages à 4,0 ; 7,1 ; 10,1 (le suivant, 13,2 m, n'a plus la place sous la corniche)
    expect(m.fenetres).toHaveLength(9);
    expect(new Set(m.fenetres.map((f) => f.t.toFixed(2)))).toEqual(new Set(['4.95', '8.05', '11.15']));
    expect(m.vitrines.length + m.portes.length).toBe(3);
    expect(m.portes).toHaveLength(1);
    expect(m.bandeaux).toEqual([ETAGES.rdc]);
    expect(m.corniche).toBeCloseTo(15 - ETAGES.corniche);
    // fenêtres centrées dans leurs travées
    for (const f of m.fenetres) {
      const milieu = f.s + f.l / 2;
      expect(Math.abs(((milieu / m.pas) % 1) - 0.5)).toBeLessThan(1e-9);
    }
  });

  it('un étage de plus quand le bâtiment est plus haut', () => {
    const bas = miseEnPageFacade(rect(5.2, 12), 5.2, 12);
    const haut = miseEnPageFacade(rect(5.2, 15.1), 5.2, 15.1);
    expect(haut.fenetres.length - bas.fenetres.length).toBe(2);
  });

  it('pignon : pas de fenêtre coupée par la pente du toit', () => {
    const pignon = [
      [0, 0],
      [6, 0],
      [6, 10],
      [3, 14],
      [0, 10],
    ];
    const m = miseEnPageFacade(pignon, 6, 14);
    expect(m.fenetres.every((f) => f.t + f.h <= 10 || (f.s >= 1 && f.s + f.l <= 5))).toBe(true);
    expect(m.fenetres.length).toBeGreaterThan(0);
  });

  it('face haute d’un bâtiment à gradins : pas de rez-de-chaussée', () => {
    const m = miseEnPageFacade(rect(5.2, 6), 5.2, 6, 12);
    expect(m.vitrines).toHaveLength(0);
    expect(m.portes).toHaveLength(0);
    expect(m.fenetres.length).toBeGreaterThan(0);
    expect(m.fenetres.every((f) => f.t >= 0)).toBe(true);
  });
});
