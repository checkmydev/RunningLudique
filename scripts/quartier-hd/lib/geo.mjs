// Conversions de coordonnées du pipeline « Quartier HD » (calculs purs).
// UrbIS est en Belge 1972 / Lambert belge 72 (EPSG:31370), altitudes orthométriques (DNG, m).
// On passe en WGS84 (proj4, transformation à 7 paramètres de l'EPSG:15929), puis dans le repère local
// tangent du jeu (x est, y haut, z sud — même convention que src/ville3d/repere.ts).
import proj4 from 'proj4';

export const LAMBERT72 =
  '+proj=lcc +lat_1=51.16666723333333 +lat_2=49.8333339 +lat_0=90 +lon_0=4.367486666666666 ' +
  '+x_0=150000.013 +y_0=5400088.438 +ellps=intl ' +
  '+towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs';
/** Même projection sans changement de datum (coordonnées géographiques Belge 1972). */
export const LAMBERT72_SANS_DATUM =
  '+proj=lcc +lat_1=51.16666723333333 +lat_2=49.8333339 +lat_0=90 +lon_0=4.367486666666666 ' +
  '+x_0=150000.013 +y_0=5400088.438 +ellps=intl +units=m +no_defs';

const versWgs = proj4(LAMBERT72, 'WGS84');

/** Lambert 72 (m) → WGS84 { lat, lon } (degrés). */
export function lambertVersWgs84(x, y) {
  const [lon, lat] = versWgs.forward([x, y]);
  return { lat, lon };
}

/** WGS84 → Lambert 72 (m). */
export function wgs84VersLambert(lat, lon) {
  const [x, y] = versWgs.inverse([lon, lat]);
  return { x, y };
}

const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const rad = (d) => (d * Math.PI) / 180;

/** Géographique WGS84 → ECEF. */
export function versEcef(lat, lon, h = 0) {
  const phi = rad(lat);
  const lambda = rad(lon);
  const s = Math.sin(phi);
  const n = A / Math.sqrt(1 - E2 * s * s);
  return [(n + h) * Math.cos(phi) * Math.cos(lambda), (n + h) * Math.cos(phi) * Math.sin(lambda), (n * (1 - E2) + h) * s];
}

/**
 * Repère local tangent (x est, y haut, z sud) d'origine `origine` { lat, lon } à la hauteur `h0`.
 * Rend une fonction (lat, lon, h) → [x, y, z].
 */
export function repereLocal(origine, h0 = 0) {
  const phi = rad(origine.lat);
  const lambda = rad(origine.lon);
  const sp = Math.sin(phi), cp = Math.cos(phi), sl = Math.sin(lambda), cl = Math.cos(lambda);
  const o = versEcef(origine.lat, origine.lon, h0);
  const est = [-sl, cl, 0];
  const haut = [cp * cl, cp * sl, sp];
  const sud = [sp * cl, sp * sl, -cp];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (lat, lon, h = h0) => {
    const p = versEcef(lat, lon, h);
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    return [dot(d, est), dot(d, haut), dot(d, sud)];
  };
}

/**
 * Lambert 72 + altitude → repère local du quartier. Les hauteurs restent orthométriques, recentrées sur
 * l'altitude `altSol` du sol à l'origine : y = 0 au niveau de la rue au départ.
 * (Sur 300 m, la courbure terrestre — 7 mm — et l'écart géoïde/ellipsoïde constant sont négligeables.)
 */
export function convertisseurLambertLocal(origine, altSol) {
  const local = repereLocal(origine, 0);
  return (x, y, z) => {
    const { lat, lon } = lambertVersWgs84(x, y);
    const [e, u, s] = local(lat, lon, 0);
    return [e, u + (z - altSol), s];
  };
}
