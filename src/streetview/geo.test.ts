import { describe, expect, it } from 'vitest';
import { capDeg, cumuls, haversineM, longueurM, Polyligne } from './geo';

const GRAND_PLACE = { lat: 50.8467, lon: 4.3525 };
const NOTRE_DAME = { lat: 48.853, lon: 2.3499 };

describe('haversineM', () => {
  it('donne ~264 km à vol d’oiseau entre la Grand-Place et Notre-Dame', () => {
    expect(haversineM(GRAND_PLACE, NOTRE_DAME) / 1000).toBeCloseTo(264, 0);
  });

  it('1° de latitude ≈ 111,2 km', () => {
    expect(haversineM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111_195, -1);
  });

  it('vaut 0 pour un même point', () => {
    expect(haversineM(GRAND_PLACE, GRAND_PLACE)).toBe(0);
  });
});

describe('capDeg', () => {
  it('nord, est, sud, ouest', () => {
    const o = { lat: 0, lon: 0 };
    expect(capDeg(o, { lat: 1, lon: 0 })).toBeCloseTo(0, 5);
    expect(capDeg(o, { lat: 0, lon: 1 })).toBeCloseTo(90, 5);
    expect(capDeg(o, { lat: -1, lon: 0 })).toBeCloseTo(180, 5);
    expect(capDeg(o, { lat: 0, lon: -1 })).toBeCloseTo(270, 5);
  });

  it('Bruxelles → Paris part vers le sud-ouest', () => {
    const c = capDeg(GRAND_PLACE, NOTRE_DAME);
    expect(c).toBeGreaterThan(200);
    expect(c).toBeLessThan(240);
  });
});

describe('longueur et cumuls', () => {
  const ligne = [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 0.001 },
    { lat: 0.001, lon: 0.001 },
  ];

  it('additionne les segments', () => {
    const c = cumuls(ligne);
    expect(c[0]).toBe(0);
    expect(c[1]).toBeCloseTo(111.2, 0);
    expect(c[2]).toBeCloseTo(222.4, 0);
    expect(longueurM(ligne)).toBeCloseTo(222.4, 0);
  });

  it('vaut 0 pour une ligne vide ou d’un point', () => {
    expect(longueurM([])).toBe(0);
    expect(longueurM([{ lat: 1, lon: 1 }])).toBe(0);
  });
});

describe('Polyligne', () => {
  // un L : 111 m vers l'est puis 111 m vers le nord
  const pl = new Polyligne([
    { lat: 0, lon: 0 },
    { lat: 0, lon: 0.001 },
    { lat: 0.001, lon: 0.001 },
  ]);

  it('interpole la position le long de la ligne', () => {
    const p = pl.position(pl.cumuls[1] / 2);
    expect(p.lat).toBeCloseTo(0, 9);
    expect(p.lon).toBeCloseTo(0.0005, 9);
    const q = pl.position(pl.cumuls[1] + (pl.cumuls[2] - pl.cumuls[1]) / 2);
    expect(q.lat).toBeCloseTo(0.0005, 9);
    expect(q.lon).toBeCloseTo(0.001, 9);
  });

  it('borne au départ et à l’arrivée', () => {
    expect(pl.position(-5)).toEqual({ lat: 0, lon: 0 });
    expect(pl.position(1e9)).toEqual({ lat: 0.001, lon: 0.001 });
  });

  it('donne le cap du segment courant', () => {
    expect(pl.pointA(30).cap).toBeCloseTo(90, 1);
    expect(pl.pointA(190).cap).toBeCloseTo(0, 1);
  });

  it('a un cap défini même au départ et à l’arrivée', () => {
    expect(pl.pointA(0).cap).toBeCloseTo(90, 1);
    expect(pl.pointA(pl.longueurM).cap).toBeCloseTo(0, 1);
  });

  it('rééchantillonne tous les N mètres', () => {
    const pts = pl.reechantillonner(50);
    expect(pts.map((p) => p.d)).toEqual([0, 50, 100, 150, 200]);
    expect(pts[1].lon).toBeCloseTo(0.00045, 5);
    expect(pts[4].cap).toBeCloseTo(0, 1);
  });

  it('refuse un trajet vide ou un pas nul', () => {
    expect(() => new Polyligne([])).toThrow();
    expect(() => pl.reechantillonner(0)).toThrow();
  });

  it('accepte un trajet d’un seul point', () => {
    const un = new Polyligne([{ lat: 1, lon: 2 }]);
    expect(un.longueurM).toBe(0);
    expect(un.pointA(10)).toEqual({ lat: 1, lon: 2, cap: 0 });
  });
});
