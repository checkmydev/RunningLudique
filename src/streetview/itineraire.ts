import type { Point } from './geo';
import { CLES, idTrajetPerso, type ChoixTrajet, type Stockage, type TrajetPerso } from './reglages';

/** Trajet prêt à suivre : géométrie OpenStreetMap (OSRM), stockable sans restriction particulière. */
export interface Trajet {
  id: string;
  depart: string;
  arrivee: string;
  points: Point[];
  /** Lieux trouvés par le géocodage (nom complet Nominatim), pour un trajet perso. */
  lieuDepart?: string;
  lieuArrivee?: string;
}

/** Pays où l'on cherche les lieux saisis (évite « Namur » au Canada ou « Paris » au Texas). */
export const PAYS_GEOCODAGE = 'be,fr,nl,lu,de';

export const nomTrajet = (t: Pick<Trajet, 'depart' | 'arrivee'>) => `${t.depart} → ${t.arrivee}`;

export const TRAJET_BXL_PARIS = {
  id: 'bxl-paris',
  depart: 'Bruxelles',
  arrivee: 'Paris',
  a: { lat: 50.8467, lon: 4.3525 }, // Grand-Place
  b: { lat: 48.853, lon: 2.3499 }, // parvis de Notre-Dame
} as const;

export const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search';
export const URL_OSRM = 'https://routing.openstreetmap.de/routed-bike/route/v1/driving';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Géocode un texte libre (Nominatim). À n'appeler que sur une action de l'utilisateur. */
export async function geocoder(texte: string, f: Fetch = fetch): Promise<Point & { nom: string }> {
  const url = `${URL_NOMINATIM}?format=json&limit=1&accept-language=fr&countrycodes=${PAYS_GEOCODAGE}&q=${encodeURIComponent(texte.trim())}`;
  const rep = await f(url);
  if (!rep.ok) throw new Error(`Recherche du lieu impossible (${rep.status})`);
  const liste = (await rep.json()) as Array<{ lat: string; lon: string; display_name?: string }>;
  if (!Array.isArray(liste) || liste.length === 0) throw new Error(`Lieu introuvable : « ${texte.trim()} »`);
  return { lat: Number(liste[0].lat), lon: Number(liste[0].lon), nom: liste[0].display_name ?? texte };
}

/** Itinéraire vélo (routes avec Street View, sans autoroutes) entre deux points (OSRM public). */
export async function itineraire(a: Point, b: Point, f: Fetch = fetch): Promise<Point[]> {
  const url = `${URL_OSRM}/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
  const rep = await f(url);
  if (!rep.ok) throw new Error(`Calcul de l’itinéraire impossible (${rep.status})`);
  const json = (await rep.json()) as { code?: string; routes?: Array<{ geometry?: { coordinates?: number[][] } }> };
  const coords = json.routes?.[0]?.geometry?.coordinates;
  if (json.code !== 'Ok' || !coords || coords.length < 2) throw new Error('Aucun itinéraire trouvé entre ces deux lieux');
  // 5 décimales ≈ 1 m : largement assez, et le cache reste léger
  const arrondi = (x: number) => Math.round(x * 1e5) / 1e5;
  return coords.map(([lon, lat]) => ({ lat: arrondi(lat), lon: arrondi(lon) }));
}

// --- Cache local des géométries --------------------------------------------------------------

interface TrajetStocke {
  id: string;
  depart: string;
  arrivee: string;
  /** [lat, lon] compacts. */
  p: Array<[number, number]>;
  la?: string;
  lb?: string;
}

export function lireTrajetCache(s: Stockage, id: string): Trajet | null {
  const brut = s.getItem(CLES.cacheTrajet(id));
  if (!brut) return null;
  try {
    const t = JSON.parse(brut) as TrajetStocke;
    if (t.id !== id || !Array.isArray(t.p) || t.p.length < 2) return null;
    return {
      id,
      depart: t.depart,
      arrivee: t.arrivee,
      points: t.p.map(([lat, lon]) => ({ lat, lon })),
      lieuDepart: typeof t.la === 'string' ? t.la : undefined,
      lieuArrivee: typeof t.lb === 'string' ? t.lb : undefined,
    };
  } catch {
    return null;
  }
}

export function ecrireTrajetCache(s: Stockage, t: Trajet): void {
  const stocke: TrajetStocke = {
    id: t.id,
    depart: t.depart,
    arrivee: t.arrivee,
    p: t.points.map((p) => [p.lat, p.lon]),
    la: t.lieuDepart,
    lb: t.lieuArrivee,
  };
  s.setItem(CLES.cacheTrajet(t.id), JSON.stringify(stocke));
}

/** Identifiant du trajet choisi (même s'il n'est pas encore calculé). */
export function idTrajetChoisi(choix: ChoixTrajet, perso: TrajetPerso): string {
  return choix === 'perso' ? idTrajetPerso(perso) : TRAJET_BXL_PARIS.id;
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Calcule (ou relit) le trajet perso : deux géocodages Nominatim espacés d'au moins 1 s (règle d'usage),
 * puis OSRM. Résultat mis en cache.
 */
export async function calculerTrajetPerso(
  s: Stockage,
  perso: TrajetPerso,
  f: Fetch = fetch,
  pauseMs = 1100,
): Promise<Trajet> {
  if (!perso.depart.trim() || !perso.arrivee.trim()) throw new Error('Indique un départ et une arrivée');
  const id = idTrajetPerso(perso);
  const cache = lireTrajetCache(s, id);
  if (cache) return cache;
  const a = await geocoder(perso.depart, f);
  await attendre(pauseMs);
  const b = await geocoder(perso.arrivee, f);
  const points = await itineraire(a, b, f);
  const t: Trajet = {
    id,
    depart: perso.depart.trim(),
    arrivee: perso.arrivee.trim(),
    points,
    lieuDepart: a.nom,
    lieuArrivee: b.nom,
  };
  ecrireTrajetCache(s, t);
  return t;
}

/** Trajet prêt pour la course : cache, sinon OSRM pour le trajet prédéfini ; le trajet perso doit avoir été calculé. */
export async function obtenirTrajet(
  s: Stockage,
  choix: ChoixTrajet,
  perso: TrajetPerso,
  f: Fetch = fetch,
): Promise<Trajet> {
  const id = idTrajetChoisi(choix, perso);
  const cache = lireTrajetCache(s, id);
  if (cache) return cache;
  if (choix === 'perso') throw new Error('Trajet perso pas encore calculé : utilise « Calculer le trajet » sur l’accueil');
  const { a, b, depart, arrivee } = TRAJET_BXL_PARIS;
  const t: Trajet = { id, depart, arrivee, points: await itineraire(a, b, f) };
  ecrireTrajetCache(s, t);
  return t;
}
