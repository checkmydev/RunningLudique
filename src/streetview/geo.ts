/** Outils géographiques purs pour suivre un trajet (ligne de points lat/lon). */

export interface Point {
  lat: number;
  lon: number;
}

export interface PointOriente extends Point {
  /** Cap en degrés (0 = nord, 90 = est), dans [0, 360). */
  cap: number;
}

const R_TERRE_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Distance à vol d'oiseau (formule de haversine), en mètres. */
export function haversineM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Cap initial de a vers b, en degrés dans [0, 360). */
export function capDeg(a: Point, b: Point): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Distances cumulées depuis le départ pour chaque sommet de la ligne. */
export function cumuls(ligne: Point[]): number[] {
  const res: number[] = [];
  let total = 0;
  for (let i = 0; i < ligne.length; i++) {
    if (i > 0) total += haversineM(ligne[i - 1], ligne[i]);
    res.push(total);
  }
  return res;
}

export function longueurM(ligne: Point[]): number {
  const c = cumuls(ligne);
  return c.length ? c[c.length - 1] : 0;
}

/** Ligne avec ses distances cumulées, calculées une fois. */
export class Polyligne {
  readonly cumuls: number[];
  readonly longueurM: number;

  constructor(readonly points: Point[]) {
    if (points.length === 0) throw new Error('Trajet vide');
    this.cumuls = cumuls(points);
    this.longueurM = this.cumuls[this.cumuls.length - 1];
  }

  /** Position à `d` mètres du départ (bornée au trajet), interpolée linéairement sur le segment. */
  position(d: number): Point {
    const p = this.points;
    if (p.length === 1 || d <= 0) return { ...p[0] };
    if (d >= this.longueurM) return { ...p[p.length - 1] };
    // recherche dichotomique du segment [i, i+1] qui contient d
    let bas = 0;
    let haut = this.cumuls.length - 1;
    while (haut - bas > 1) {
      const m = (bas + haut) >> 1;
      if (this.cumuls[m] <= d) bas = m;
      else haut = m;
    }
    const long = this.cumuls[haut] - this.cumuls[bas];
    const t = long > 0 ? (d - this.cumuls[bas]) / long : 0;
    return { lat: p[bas].lat + (p[haut].lat - p[bas].lat) * t, lon: p[bas].lon + (p[haut].lon - p[bas].lon) * t };
  }

  /**
   * Position et cap à `d` mètres. Le cap est pris entre deux points encadrants (`fenetreM` en arrière et en avant)
   * pour lisser les petits zigzags de la géométrie.
   */
  pointA(d: number, fenetreM = 10): PointOriente {
    const pos = this.position(d);
    let avant = Math.max(0, d - fenetreM);
    let apres = Math.min(this.longueurM, d + fenetreM);
    if (apres - avant < 1e-6) {
      avant = 0;
      apres = this.longueurM;
    }
    const a = this.position(avant);
    const b = this.position(apres);
    const cap = haversineM(a, b) > 0.01 ? capDeg(a, b) : 0;
    return { ...pos, cap };
  }

  /** Points tous les `pasM` mètres (le premier au départ ; le dernier au plus près de l'arrivée). */
  reechantillonner(pasM: number): Array<PointOriente & { d: number }> {
    if (pasM <= 0) throw new Error('Pas invalide');
    const res: Array<PointOriente & { d: number }> = [];
    for (let d = 0; d <= this.longueurM + 1e-9; d += pasM) res.push({ d, ...this.pointA(d) });
    return res;
  }
}
