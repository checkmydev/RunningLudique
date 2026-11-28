/**
 * Quartier HD (démo) : description du quartier pré-construit (fichier JSON produit par `npm run quartier`)
 * et parcours en boucle du coureur sur la portion de trajet qui longe les îlots. Calculs purs.
 * Repère local : x est, y haut, z sud (celui de `src/ville3d/repere.ts`), origine au début de la portion.
 */
import { capDeg, haversineM, type Point } from '../streetview/geo';
import { RepereLocal, type Vec3 } from '../ville3d/repere';

export interface DescriptionQuartier {
  id: string;
  nom: string;
  origine: { lat: number; lon: number; altitudeDNG: number };
  trajet: { id: string; debutM: number; finM: number; points: Array<[number, number, number]> };
  sol: {
    cadre: { x0: number; z0: number; largeur: number; hauteur: number };
    revetements: string[];
    tailleDetailM: Record<string, number>;
  };
  boite: { min: [number, number, number]; max: [number, number, number] };
  arbres: Array<[number, number, number]>;
  bornes: Array<[number, number, number]>;
  lampadaires: Array<[number, number, number]>;
  attributions: Record<string, string | null>;
}

const estNombre = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const estTriplet = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every(estNombre);

/** Vérifie la forme du fichier de description (données téléchargées : on ne fait confiance à rien). */
export function lireDescription(json: unknown): DescriptionQuartier {
  const d = json as Partial<DescriptionQuartier> | null;
  if (!d || typeof d !== 'object') throw new Error('description du quartier illisible');
  if (!d.origine || !estNombre(d.origine.lat) || !estNombre(d.origine.lon)) throw new Error('origine du quartier absente');
  const pts = d.trajet?.points;
  if (!Array.isArray(pts) || pts.length < 2 || !pts.every(estTriplet)) throw new Error('trajet du quartier absent');
  const c = d.sol?.cadre;
  if (!c || ![c.x0, c.z0, c.largeur, c.hauteur].every(estNombre)) throw new Error('sol du quartier absent');
  return {
    ...(d as DescriptionQuartier),
    arbres: (d.arbres ?? []).filter(estTriplet),
    bornes: (d.bornes ?? []).filter(estTriplet),
    lampadaires: (d.lampadaires ?? []).filter(estTriplet),
    attributions: d.attributions ?? {},
  };
}

/** Ligne des attributions à afficher pendant la course. */
export function texteAttributionsQuartier(d: Pick<DescriptionQuartier, 'attributions'>): string {
  return Object.values(d.attributions)
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .join(' · ');
}

export interface PositionBoucle {
  /** Position au sol (repère local). */
  pied: Vec3;
  /** Cap en degrés (0 = nord). */
  cap: number;
  /** Distance parcourue dans le tour en cours (m). */
  dansTour: number;
  /** Numéro du tour (1, 2…). */
  tour: number;
}

/**
 * La portion de trajet parcourue en boucle : à la fin, le coureur revient au début de la portion.
 * Le cap est lissé sur une fenêtre de ± `fenetreM` (géométrie OSRM en zigzag).
 */
export class BoucleQuartier {
  readonly longueurM: number;
  private readonly cumuls: number[];
  private readonly locaux: Vec3[];
  private readonly points: Point[];

  constructor(
    description: Pick<DescriptionQuartier, 'origine' | 'trajet'>,
    private readonly fenetreM = 8,
  ) {
    const repere = new RepereLocal({ lat: description.origine.lat, lon: description.origine.lon });
    this.points = description.trajet.points.map(([lat, lon]) => ({ lat, lon }));
    this.locaux = description.trajet.points.map(([lat, lon, h]) => {
      const p = repere.depuisGeo(lat, lon, 0);
      return { x: p.x, y: h, z: p.z };
    });
    this.cumuls = [0];
    for (let i = 1; i < this.points.length; i++) this.cumuls.push(this.cumuls[i - 1] + haversineM(this.points[i - 1], this.points[i]));
    this.longueurM = this.cumuls[this.cumuls.length - 1];
  }

  /** Point local et position géographique à `d` m du début de la portion (bornée). */
  private interpoler(d: number): { local: Vec3; geo: Point } {
    const c = this.cumuls;
    const n = c.length;
    if (d <= 0) return { local: { ...this.locaux[0] }, geo: { ...this.points[0] } };
    if (d >= this.longueurM) return { local: { ...this.locaux[n - 1] }, geo: { ...this.points[n - 1] } };
    let i = 1;
    while (c[i] < d) i++;
    const t = (d - c[i - 1]) / Math.max(1e-9, c[i] - c[i - 1]);
    const a = this.locaux[i - 1];
    const b = this.locaux[i];
    const pa = this.points[i - 1];
    const pb = this.points[i];
    return {
      local: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t },
      geo: { lat: pa.lat + (pb.lat - pa.lat) * t, lon: pa.lon + (pb.lon - pa.lon) * t },
    };
  }

  /** Position après `distanceM` mètres courus depuis le départ de la séance (boucle). */
  position(distanceM: number): PositionBoucle {
    const L = this.longueurM;
    const total = Math.max(0, Number.isFinite(distanceM) ? distanceM : 0);
    const tour = L > 0 ? Math.floor(total / L) + 1 : 1;
    const d = L > 0 ? total - (tour - 1) * L : 0;
    const avant = this.interpoler(Math.max(0, d - this.fenetreM)).geo;
    const apres = this.interpoler(Math.min(L, d + this.fenetreM)).geo;
    const cap = haversineM(avant, apres) > 0.01 ? capDeg(avant, apres) : 0;
    return { pied: this.interpoler(d).local, cap, dansTour: d, tour };
  }
}
