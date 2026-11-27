import { describe, expect, it } from 'vitest';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { Matrix4, Vector3 } from 'three';
import { capDeg, haversineM } from '../streetview/geo';
import { changerRepere, doitRecentrer, RepereLocal, versEcef } from './repere';

const GRAND_PLACE = { lat: 50.8467, lon: 4.3525 };

describe('versEcef', () => {
  it('concorde avec l’ellipsoïde WGS84 de 3d-tiles-renderer (même repère que les tuiles)', () => {
    for (const [lat, lon, h] of [
      [50.8467, 4.3525, 0],
      [48.853, 2.3499, 120],
      [-33.9, 151.2, 30],
    ]) {
      const p = versEcef(lat, lon, h);
      const ref = WGS84_ELLIPSOID.getCartographicToPosition((lat * Math.PI) / 180, (lon * Math.PI) / 180, h, new Vector3());
      expect(Math.abs(p.x - ref.x)).toBeLessThan(1e-3);
      expect(Math.abs(p.y - ref.y)).toBeLessThan(1e-3);
      expect(Math.abs(p.z - ref.z)).toBeLessThan(1e-3);
    }
  });
});

describe('RepereLocal', () => {
  const r = new RepereLocal(GRAND_PLACE);

  it('place l’origine en (0, 0, 0)', () => {
    const o = r.depuisGeo(GRAND_PLACE.lat, GRAND_PLACE.lon, 0);
    expect(Math.hypot(o.x, o.y, o.z)).toBeLessThan(1e-6);
  });

  it('x vers l’est, y vers le haut, z vers le sud', () => {
    const nord = r.depuisGeo(GRAND_PLACE.lat + 0.001, GRAND_PLACE.lon);
    expect(nord.z).toBeLessThan(-100);
    expect(Math.abs(nord.x)).toBeLessThan(0.01);
    const est = r.depuisGeo(GRAND_PLACE.lat, GRAND_PLACE.lon + 0.001);
    expect(est.x).toBeGreaterThan(60);
    expect(Math.abs(est.z)).toBeLessThan(0.1);
    const haut = r.depuisGeo(GRAND_PLACE.lat, GRAND_PLACE.lon, 50);
    expect(haut.y).toBeCloseTo(50, 6);
  });

  it('distances et caps conformes à la géographie (à 1 km)', () => {
    const b = { lat: 50.8467 - 0.006, lon: 4.3525 + 0.008 };
    const p = r.depuisGeo(b.lat, b.lon);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(haversineM(GRAND_PLACE, b), -0.5); // ±0,5 m
    const cap = (Math.atan2(p.x, -p.z) * 180) / Math.PI;
    expect(Math.abs(((cap + 360) % 360) - capDeg(GRAND_PLACE, b))).toBeLessThan(0.1);
    // courbure terrestre : un point de l'ellipsoïde à 800 m est sous le plan tangent (≈ d²/2R ≈ 5 cm)
    expect(p.y).toBeLessThan(0);
    expect(p.y).toBeGreaterThan(-0.2);
  });

  it('aller-retour local ↔ ECEF', () => {
    const p = { x: 123.4, y: 56.7, z: -890.1 };
    const q = r.depuisEcef(r.versEcef(p));
    expect(q.x).toBeCloseTo(p.x, 6);
    expect(q.y).toBeCloseTo(p.y, 6);
    expect(q.z).toBeCloseTo(p.z, 6);
  });

  it('la matrice ECEF → local (pour le groupe des tuiles) donne les mêmes coordonnées', () => {
    const m = new Matrix4().set(...(r.matriceEcefVersLocal() as Parameters<Matrix4['set']>));
    const e = versEcef(50.85, 4.36, 80);
    const attendu = r.depuisEcef(e);
    const v = new Vector3(e.x, e.y, e.z).applyMatrix4(m);
    expect(v.x).toBeCloseTo(attendu.x, 3);
    expect(v.y).toBeCloseTo(attendu.y, 3);
    expect(v.z).toBeCloseTo(attendu.z, 3);
  });
});

describe('recentrage', () => {
  it('au-delà de 2 km à l’horizontale seulement', () => {
    expect(doitRecentrer({ x: 1500, y: 0, z: -1300 })).toBe(false);
    expect(doitRecentrer({ x: 1500, y: 0, z: -1400 })).toBe(true);
    expect(doitRecentrer({ x: 0, y: 5000, z: 0 })).toBe(false);
  });

  it('un point garde sa position réelle d’une origine à l’autre', () => {
    const a = new RepereLocal(GRAND_PLACE);
    const b = new RepereLocal({ lat: 50.83, lon: 4.35 });
    const geo = { lat: 50.832, lon: 4.351 };
    const dansA = a.depuisGeo(geo.lat, geo.lon, 70);
    const dansB = changerRepere(dansA, a, b);
    const attendu = b.depuisGeo(geo.lat, geo.lon, 70);
    expect(dansB.x).toBeCloseTo(attendu.x, 4);
    expect(dansB.y).toBeCloseTo(attendu.y, 4);
    expect(dansB.z).toBeCloseTo(attendu.z, 4);
    // près de la nouvelle origine, le point est proche de (·, 70, ·)
    expect(dansB.y).toBeGreaterThan(69.5);
  });
});
