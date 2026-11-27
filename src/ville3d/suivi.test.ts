import { describe, expect, it } from 'vitest';
import {
  departRayon,
  directionCap,
  DRONE,
  ecartAngle,
  lisserCap,
  poseCamera,
  rapprocher,
  RAYON_AU_DESSUS_M,
  RAYON_HAUT_M,
  rotationYDuCap,
  SOL_PERDU_S,
  SOL_SUPPOSE_M,
  SolLisse,
  YEUX_M,
} from './suivi';

describe('directionCap', () => {
  it('nord = −z, est = +x, sud = +z, ouest = −x', () => {
    const n = directionCap(0);
    expect(n.x).toBeCloseTo(0);
    expect(n.z).toBeCloseTo(-1);
    expect(directionCap(90).x).toBeCloseTo(1);
    expect(directionCap(180).z).toBeCloseTo(1);
    expect(directionCap(270).x).toBeCloseTo(-1);
  });

  it('la rotation Y tourne l’avant (−z) d’un objet vers le cap', () => {
    for (const cap of [0, 45, 90, 200]) {
      const a = rotationYDuCap(cap);
      // rotation Y de (0, 0, −1) : (−sin a, 0, −cos a)
      const d = directionCap(cap);
      expect(-Math.sin(a)).toBeCloseTo(d.x);
      expect(-Math.cos(a)).toBeCloseTo(d.z);
    }
  });
});

describe('poseCamera', () => {
  const p = { x: 10, y: 50, z: -20 };

  it('vue drone : 8 m derrière, 10 m au-dessus, regard vers l’avant', () => {
    const { position, cible } = poseCamera(p, 90, 'drone'); // vers l'est
    expect(position.x).toBeCloseTo(10 - DRONE.recul);
    expect(position.y).toBeCloseTo(50 + DRONE.hauteur);
    expect(position.z).toBeCloseTo(-20);
    expect(cible.x).toBeGreaterThan(p.x);
    expect(cible.y).toBeLessThan(position.y);
  });

  it('vue drone vers le nord : la caméra est au sud (z plus grand)', () => {
    const { position } = poseCamera(p, 0, 'drone');
    expect(position.z).toBeCloseTo(-20 + DRONE.recul);
    expect(position.x).toBeCloseTo(10);
  });

  it('vue coureur : à hauteur des yeux, regard horizontal vers le cap', () => {
    const { position, cible } = poseCamera(p, 180, 'coureur'); // vers le sud
    expect(position).toEqual({ x: 10, y: 50 + YEUX_M, z: -20 });
    expect(cible.y).toBeCloseTo(position.y);
    expect(cible.z).toBeGreaterThan(position.z);
  });

  it('levée tant que le sol est inconnu', () => {
    expect(poseCamera(p, 0, 'drone', 60).position.y).toBeCloseTo(50 + DRONE.hauteur + 60);
    expect(poseCamera(p, 0, 'coureur', 60).position.y).toBeCloseTo(50 + YEUX_M + 60);
  });
});

describe('lissage du cap', () => {
  it('écart le plus court', () => {
    expect(ecartAngle(350, 10)).toBeCloseTo(20);
    expect(ecartAngle(10, 350)).toBeCloseTo(-20);
    expect(ecartAngle(0, 180)).toBeCloseTo(180);
    expect(ecartAngle(90, 90)).toBeCloseTo(0);
  });

  it('passe par 0° sans faire le tour', () => {
    const v = lisserCap(355, 5, 0.1, 0.6);
    expect(v === 355 || v > 355 || v < 5).toBe(true);
    expect(ecartAngle(355, v)).toBeGreaterThan(0);
    expect(ecartAngle(355, v)).toBeLessThan(10);
  });

  it('converge vers la cible et reste dans [0, 360)', () => {
    let c = 350;
    for (let i = 0; i < 100; i++) c = lisserCap(c, 20, 1 / 30);
    expect(Math.abs(ecartAngle(c, 20))).toBeLessThan(0.5);
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThan(360);
  });

  it('virage adouci : une image ne tourne que d’une fraction', () => {
    const c = lisserCap(0, 90, 1 / 60, 0.6);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(5);
  });
});

describe('rapprocher', () => {
  it('lissage exponentiel d’un point', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 10, y: 20, z: -30 };
    const m = rapprocher(a, b, 0.5, 0.5);
    expect(m.x).toBeCloseTo(10 * (1 - Math.exp(-1)));
    expect(rapprocher(a, b, 100, 0.5).y).toBeCloseTo(20);
    expect(rapprocher(a, b, 0, 0.5)).toEqual(a);
  });
});

describe('SolLisse', () => {
  it('part d’une supposition, prend la première mesure telle quelle', () => {
    const s = new SolLisse();
    expect(s.hauteur).toBe(SOL_SUPPOSE_M);
    expect(s.estConnu).toBe(false);
    s.mesurer(null, 0.1);
    expect(s.hauteur).toBe(SOL_SUPPOSE_M);
    s.mesurer(92, 0.1);
    expect(s.estConnu).toBe(true);
    expect(s.hauteur).toBe(92);
  });

  it('lisse les mesures suivantes et garde la dernière valeur sans mesure', () => {
    const s = new SolLisse(0, 0.35);
    s.mesurer(100, 0.1);
    s.mesurer(110, 0.1);
    expect(s.hauteur).toBeGreaterThan(100);
    expect(s.hauteur).toBeLessThan(105);
    const avant = s.hauteur;
    s.mesurer(null, 0.5);
    expect(s.hauteur).toBe(avant);
    expect(s.sansMesureS).toBeCloseTo(0.5);
    s.mesurer(NaN, 0.5);
    expect(s.hauteur).toBe(avant);
  });

  it('décalage au recentrage', () => {
    const s = new SolLisse(0);
    s.mesurer(80, 0.1);
    s.decaler(-0.3);
    expect(s.hauteur).toBeCloseTo(79.7);
  });

  it('départ du rayon : très haut tant que le sol est inconnu ou perdu, juste au-dessus sinon', () => {
    const s = new SolLisse(60);
    expect(departRayon(s)).toBe(60 + RAYON_HAUT_M);
    s.mesurer(80, 0.1);
    expect(departRayon(s)).toBe(80 + RAYON_AU_DESSUS_M);
    s.mesurer(null, SOL_PERDU_S + 0.1);
    expect(departRayon(s)).toBe(80 + RAYON_HAUT_M);
  });
});
