/**
 * Repère local du mode « Ville en 3D » (calculs purs, sans three.js).
 *
 * Les tuiles 3D sont exprimées en ECEF (centre de la Terre, mètres : coordonnées de l'ordre de 6 400 000).
 * On les ramène dans un repère local tangent à l'ellipsoïde WGS84 autour d'une origine proche du coureur :
 *   x = est, y = haut, z = sud (donc −z = nord : la convention « vers l'avant = −Z » de three.js).
 * Les coordonnées restent petites (précision des flottants du GPU) ; on recentre l'origine régulièrement.
 */
import type { Point } from '../streetview/geo';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Ellipsoïde WGS84 (celui des tuiles Google et de Cesium). */
const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

const rad = (d: number) => (d * Math.PI) / 180;

/** Coordonnées géographiques (degrés, hauteur ellipsoïdale en m) → ECEF (m). */
export function versEcef(lat: number, lon: number, h = 0): Vec3 {
  const phi = rad(lat);
  const lambda = rad(lon);
  const s = Math.sin(phi);
  const n = A / Math.sqrt(1 - E2 * s * s);
  return {
    x: (n + h) * Math.cos(phi) * Math.cos(lambda),
    y: (n + h) * Math.cos(phi) * Math.sin(lambda),
    z: (n * (1 - E2) + h) * s,
  };
}

const sous = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scal = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Repère local tangent (x est, y haut, z sud) dont l'origine est un point de l'ellipsoïde (hauteur 0). */
export class RepereLocal {
  readonly origineEcef: Vec3;
  /** Axes du repère local exprimés en ECEF. */
  readonly est: Vec3;
  readonly haut: Vec3;
  readonly sud: Vec3;

  constructor(readonly origine: Point) {
    const phi = rad(origine.lat);
    const lambda = rad(origine.lon);
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const sl = Math.sin(lambda);
    const cl = Math.cos(lambda);
    this.origineEcef = versEcef(origine.lat, origine.lon, 0);
    this.est = { x: -sl, y: cl, z: 0 };
    this.haut = { x: cp * cl, y: cp * sl, z: sp };
    // nord = (−sinφ cosλ, −sinφ sinλ, cosφ) ; sud = −nord
    this.sud = { x: sp * cl, y: sp * sl, z: -cp };
  }

  /** Point ECEF → repère local. */
  depuisEcef(p: Vec3): Vec3 {
    const d = sous(p, this.origineEcef);
    return { x: scal(d, this.est), y: scal(d, this.haut), z: scal(d, this.sud) };
  }

  /** Repère local → ECEF. */
  versEcef(p: Vec3): Vec3 {
    const o = this.origineEcef;
    return {
      x: o.x + p.x * this.est.x + p.y * this.haut.x + p.z * this.sud.x,
      y: o.y + p.x * this.est.y + p.y * this.haut.y + p.z * this.sud.y,
      z: o.z + p.x * this.est.z + p.y * this.haut.z + p.z * this.sud.z,
    };
  }

  /** Coordonnées géographiques (degrés, hauteur ellipsoïdale) → repère local. */
  depuisGeo(lat: number, lon: number, h = 0): Vec3 {
    return this.depuisEcef(versEcef(lat, lon, h));
  }

  /**
   * Matrice 4×4 ECEF → local, en lignes (ordre de `THREE.Matrix4.set`) : à appliquer au groupe des tuiles.
   * Rotation R (lignes : est, haut, sud) et translation −R·origine.
   */
  matriceEcefVersLocal(): number[] {
    const { est: e, haut: u, sud: s, origineEcef: o } = this;
    return [
      e.x, e.y, e.z, -scal(e, o),
      u.x, u.y, u.z, -scal(u, o),
      s.x, s.y, s.z, -scal(s, o),
      0, 0, 0, 1,
    ];
  }
}

/** Exprime dans `vers` un point donné dans le repère `depuis` (au recentrage de l'origine). */
export function changerRepere(p: Vec3, depuis: RepereLocal, vers: RepereLocal): Vec3 {
  return vers.depuisEcef(depuis.versEcef(p));
}

/** Distance horizontale (m) au-delà de laquelle on recentre l'origine sur le coureur. */
export const RECENTRAGE_M = 2000;

/** Faut-il recentrer ? (le coureur s'est éloigné de plus de `seuilM` de l'origine, à l'horizontale) */
export function doitRecentrer(p: Vec3, seuilM = RECENTRAGE_M): boolean {
  return Math.hypot(p.x, p.z) > seuilM;
}
