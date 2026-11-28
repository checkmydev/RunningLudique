import proj4 from 'proj4';
import { describe, expect, it } from 'vitest';
import { RepereLocal } from '../../../src/ville3d/repere';
import { convertisseurLambertLocal, LAMBERT72_SANS_DATUM, lambertVersWgs84, repereLocal, wgs84VersLambert } from './geo.mjs';

const M_PAR_DEG_LAT = 111_200;
const M_PAR_DEG_LON = 70_300; // à 50,85° N

describe('Lambert belge 72 → WGS84 → repère local', () => {
  it('projection : exemple de l’EPSG (Guidance Note 7-2, Belge 1972 / Lambert 72)', () => {
    // 50°40'46,461" N, 5°48'26,533" E (Belge 1972) → E 251 763,20 ; N 153 034,13 (à quelques cm)
    const lat = 50 + 40 / 60 + 46.461 / 3600;
    const lon = 5 + 48 / 60 + 26.533 / 3600;
    const [x, y] = proj4('+proj=longlat +ellps=intl +no_defs', LAMBERT72_SANS_DATUM, [lon, lat]);
    expect(x).toBeCloseTo(251763.2, 1);
    expect(Math.abs(y - 153034.13)).toBeLessThan(0.1);
  });

  it('point de contrôle : un angle de bâtiment UrbIS retombe sur le nœud OpenStreetMap correspondant', () => {
    // angle d'un bâtiment de la rue du Marché au Charbon (UrbIS 3D, EPSG:31370) et nœud OSM de ce même angle
    const g = lambertVersWgs84(148722.878, 170714.066);
    expect(Math.abs(g.lat - 50.8468291) * M_PAR_DEG_LAT).toBeLessThan(0.1);
    expect(Math.abs(g.lon - 4.3506179) * M_PAR_DEG_LON).toBeLessThan(0.1);
  });

  it('aller-retour WGS84 → Lambert → WGS84 au millimètre', () => {
    const l = wgs84VersLambert(50.8467, 4.3525);
    const g = lambertVersWgs84(l.x, l.y);
    expect(Math.abs(g.lat - 50.8467) * M_PAR_DEG_LAT).toBeLessThan(0.001);
    expect(Math.abs(g.lon - 4.3525) * M_PAR_DEG_LON).toBeLessThan(0.001);
  });

  it('le repère local du pipeline est celui de l’appli (x est, y haut, z sud)', () => {
    const origine = { lat: 50.8467, lon: 4.3525 };
    const local = repereLocal(origine);
    const appli = new RepereLocal(origine);
    for (const [lat, lon] of [
      [50.8472, 4.3519],
      [50.8459, 4.3531],
    ]) {
      const [x, y, z] = local(lat, lon, 0);
      const p = appli.depuisGeo(lat, lon, 0);
      expect(x).toBeCloseTo(p.x, 6);
      expect(y).toBeCloseTo(p.y, 6);
      expect(z).toBeCloseTo(p.z, 6);
    }
    const [xn, , zn] = local(origine.lat + 0.001, origine.lon, 0);
    expect(zn).toBeLessThan(-100); // au nord : z négatif
    expect(Math.abs(xn)).toBeLessThan(0.01);
  });

  it('Lambert + altitude → local : 10 m à l’est et 5 m au-dessus du sol de l’origine', () => {
    const o = wgs84VersLambert(50.8467, 4.3525);
    const conv = convertisseurLambertLocal({ lat: 50.8467, lon: 4.3525 }, 18.7);
    const [x, y, z] = conv(o.x + 10, o.y, 23.7);
    // le nord du quadrillage Lambert diffère du nord géographique de < 0,1° ici : écart latéral < 2 cm
    expect(x).toBeCloseTo(10, 1);
    expect(Math.abs(z)).toBeLessThan(0.05);
    expect(y).toBeCloseTo(5, 2);
  });
});
