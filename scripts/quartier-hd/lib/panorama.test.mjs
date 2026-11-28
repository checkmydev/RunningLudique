import { describe, expect, it } from 'vitest';
import { planDeFace, pointDeFace } from './facade.mjs';
import { anglesCamera, cielObserve, cielPrevu, ecartCiel, poidsVue, projeter, recaler, segmentsSeCoupent } from './panorama.mjs';

const L = 4000;
const H = 2000;

describe('projection d’un point dans une photo 360° équirectangulaire', () => {
  const pose = { position: [0, 2, 0], cap: 90, tangage: 0, roulis: 0 }; // regarde l'est

  it('le point droit devant tombe au centre de l’image', () => {
    const [x, y] = projeter([10, 2, 0], pose, L, H);
    expect(x).toBeCloseTo(L / 2);
    expect(y).toBeCloseTo(H / 2);
  });

  it('droite, gauche, derrière, au-dessus', () => {
    // au sud (+z) = à droite quand on regarde l'est : +90° → trois quarts de la largeur
    expect(projeter([0, 2, 10], pose, L, H)[0]).toBeCloseTo((3 * L) / 4);
    expect(projeter([0, 2, -10], pose, L, H)[0]).toBeCloseTo(L / 4);
    const [xd] = projeter([-10, 2, 0], pose, L, H);
    expect(Math.min(xd, L - xd)).toBeCloseTo(0);
    // 45° au-dessus de l'horizon : un quart de la hauteur au-dessus du milieu
    expect(projeter([10, 12, 0], pose, L, H)[1]).toBeCloseTo(H / 4);
  });

  it('tangage : caméra qui lève le nez → ce qui est devant descend dans l’image', () => {
    const a = anglesCamera([1, 0, 0], { ...pose, tangage: 5 });
    expect(a.el).toBeCloseTo(-5);
    expect(a.az).toBeCloseTo(0);
  });

  it('texel de façade → pixel : une fenêtre à 8 m sur la droite, 3 m plus haut que la caméra', () => {
    // façade face au nord (normale −z) à z = 8, la caméra est dans la rue au nord, regarde l'est
    const plan = planDeFace(
      [
        [-10, 0, 8],
        [10, 0, 8],
        [10, 15, 8],
        [-10, 15, 8],
      ],
      [0, 7, 20],
    );
    expect(plan.normale[2]).toBeCloseTo(-1);
    // le texel en face de la caméra (x = 0) à 5 m de haut
    // pour qui regarde la façade depuis le nord, u va vers l'ouest : s = 0 à x = 10, s = 10 à x = 0
    expect(plan.u[0]).toBeCloseTo(-1);
    const p = pointDeFace(plan, 10, 5);
    expect(p[0]).toBeCloseTo(0);
    const [x, y] = projeter(p, pose, L, H);
    expect(x).toBeCloseTo((3 * L) / 4); // plein sud
    const el = (Math.atan2(3, 8) * 180) / Math.PI;
    expect(y).toBeCloseTo((0.5 - el / 180) * H);
    // poids : de face (1) à 8 m
    expect(poidsVue(p, plan.normale, pose.position)).toBeCloseTo((Math.cos(Math.atan2(3, 8)) ** 2) / (8 ** 2 + 3 ** 2));
  });

  it('pas de poids pour une vue de dos, rasante ou lointaine', () => {
    const n = [0, 0, 1];
    expect(poidsVue([0, 0, 0], n, [0, 0, -5])).toBe(0);
    expect(poidsVue([0, 0, 0], n, [20, 0, 1])).toBe(0);
    expect(poidsVue([0, 0, 0], n, [0, 0, 60])).toBe(0);
    expect(poidsVue([0, 0, 0], n, [0, 0, 6])).toBeGreaterThan(poidsVue([0, 0, 0], n, [0, 0, 12]));
  });

  it('segments qui se coupent (ligne de vue masquée)', () => {
    expect(segmentsSeCoupent([0, 0], [10, 0], [5, -1], [5, 1])).toBe(true);
    expect(segmentsSeCoupent([0, 0], [4, 0], [5, -1], [5, 1])).toBe(false);
  });
});

describe('recalage sur la ligne de ciel', () => {
  // rue est-ouest entre deux rangées de bâtiments de 15 m (au nord, z = −5) et de 10 m (au sud, z = +6)
  const contour = [];
  for (let x = -60; x < 60; x += 1) contour.push(x, 15, -5, x + 1, 15, -5, x, 10, 6, x + 1, 10, 6);
  const points = new Float64Array(contour);
  const l = 720;
  const h = 360;
  const vraie = { position: [1.2, 2.2, 0.8], cap: 92, tangage: 0, roulis: 0 };

  /** Image synthétique : ciel blanc au-dessus de la ligne prévue pour la vraie pose, façades sombres dessous. */
  const image = () => {
    const ciel = cielPrevu(points, vraie, l, h);
    const px = new Uint8Array(l * h * 3);
    for (let x = 0; x < l; x++)
      for (let y = 0; y < h; y++) {
        const v = ciel[x] < 0 || y < ciel[x] ? 235 : 70;
        px.set([v, v, v], 3 * (y * l + x));
      }
    return px;
  };

  it('le ciel observé suit la ligne des toits', () => {
    const obs = cielObserve(image(), l, h);
    const prevu = cielPrevu(points, vraie, l, h);
    expect(ecartCiel(obs, prevu)).toBeLessThan(1.5);
  });

  it('une pose GPS fausse de 2 m et 4° est ramenée près de la vraie', () => {
    const obs = cielObserve(image(), l, h);
    const cout = (pose) => ecartCiel(obs, cielPrevu(points, pose, l, h));
    const depart = { position: [1.2, 2.0, 2.8], cap: 88, tangage: 0, roulis: 0, sol: 0 };
    const avant = cout(depart);
    const { pose, cout: apres } = recaler(depart, cout);
    expect(apres).toBeLessThan(avant / 3);
    expect(Math.abs(pose.position[2] - vraie.position[2])).toBeLessThan(0.6);
    expect(Math.abs(pose.cap - vraie.cap)).toBeLessThan(1.5);
  });
});
