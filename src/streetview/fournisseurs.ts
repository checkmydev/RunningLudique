import type { Point, PointOriente } from './geo';
import { haversineM } from './geo';

/**
 * Fournisseurs d'images au niveau de la rue. Chaque fournisseur, pour un point du trajet et son cap,
 * renvoie au plus une vue. Aucune image n'est stockée (mémoire du navigateur seulement), l'attribution
 * de chaque vue est affichée à l'écran.
 */

export type IdFournisseur = 'mapillary' | 'panoramax' | 'google';

export interface VueRue {
  /** Identifiant de l'image chez le fournisseur (sert à sauter les doublons consécutifs). */
  id: string;
  url: string;
  /** Direction (°) du centre de l'image ; pour un panorama 360°, celle de son milieu. */
  angle?: number;
  /** Panorama équirectangulaire 360° : affiché recadré dans la direction du trajet. */
  pano: boolean;
  attribution: string;
  source: IdFournisseur;
}

/** Image candidate autour d'un point, avant sélection. */
export interface Candidat {
  id: string;
  url: string;
  angle: number | null;
  pano: boolean;
  lat: number;
  lon: number;
  attribution: string;
}

/** Écart maximal entre la direction d'une photo (non 360°) et le cap du trajet. */
export const ECART_ANGLE_MAX = 60;
/** Demi-côté de la zone de recherche autour d'un point. */
export const RAYON_RECHERCHE_M = 20;

/** Écart d'angle absolu dans [0, 180]. */
export function ecartAngle(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** Zone [minLon, minLat, maxLon, maxLat] de ±`rayonM` autour d'un point. */
export function bboxAutour(p: Point, rayonM = RAYON_RECHERCHE_M): [number, number, number, number] {
  const dLat = rayonM / 111_320;
  const dLon = rayonM / (111_320 * Math.max(0.01, Math.cos((p.lat * Math.PI) / 180)));
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return [r(p.lon - dLon), r(p.lat - dLat), r(p.lon + dLon), r(p.lat + dLat)];
}

/**
 * Choix d'une image pour un point du trajet :
 * 1. photos « plates » dont la direction est à ±60° du cap, la meilleure selon écart d'angle (°) + distance (m) ;
 * 2. sinon le panorama 360° le plus proche (on le recadre dans la bonne direction) ;
 * 3. sinon rien (photo tournée dans une autre direction, inutilisable).
 */
export function choisirCandidat(candidats: Candidat[], p: PointOriente): Candidat | null {
  let meilleurPlat: Candidat | null = null;
  let scorePlat = Infinity;
  let meilleurPano: Candidat | null = null;
  let distPano = Infinity;
  for (const c of candidats) {
    const dist = haversineM(p, c);
    if (c.pano) {
      if (dist < distPano) {
        distPano = dist;
        meilleurPano = c;
      }
      continue;
    }
    if (c.angle === null) continue;
    const ecart = ecartAngle(c.angle, p.cap);
    if (ecart > ECART_ANGLE_MAX) continue;
    const score = ecart + dist;
    if (score < scorePlat) {
      scorePlat = score;
      meilleurPlat = c;
    }
  }
  return meilleurPlat ?? meilleurPano;
}

const enVue = (c: Candidat, source: IdFournisseur): VueRue => ({
  id: `${source}:${c.id}`,
  url: c.url,
  angle: c.angle ?? undefined,
  pano: c.pano,
  attribution: c.attribution,
  source,
});

const nombre = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// --- Mapillary --------------------------------------------------------------------------------

export const ATTRIBUTION_MAPILLARY = 'Images © Mapillary (CC BY-SA)';

export function urlMapillary(p: Point, jeton: string): string {
  const champs = 'id,thumb_2048_url,thumb_1024_url,computed_compass_angle,compass_angle,geometry,captured_at,is_pano';
  return `https://graph.mapillary.com/images?access_token=${encodeURIComponent(jeton)}&fields=${champs}&bbox=${bboxAutour(p).join(',')}&limit=20`;
}

interface ImageMapillary {
  id?: string | number;
  thumb_2048_url?: string;
  thumb_1024_url?: string;
  computed_compass_angle?: number;
  compass_angle?: number;
  geometry?: { coordinates?: number[] };
  is_pano?: boolean;
}

export function candidatsMapillary(json: unknown): Candidat[] {
  const data = (json as { data?: ImageMapillary[] })?.data;
  if (!Array.isArray(data)) return [];
  const res: Candidat[] = [];
  for (const im of data) {
    const url = im.thumb_2048_url ?? im.thumb_1024_url;
    const [lon, lat] = im.geometry?.coordinates ?? [];
    if (im.id === undefined || !url || nombre(lat) === null || nombre(lon) === null) continue;
    res.push({
      id: String(im.id),
      url,
      angle: nombre(im.computed_compass_angle) ?? nombre(im.compass_angle),
      pano: im.is_pano === true,
      lat,
      lon,
      attribution: ATTRIBUTION_MAPILLARY,
    });
  }
  return res;
}

// --- Panoramax -------------------------------------------------------------------------------

export const ATTRIBUTION_PANORAMAX = 'Images Panoramax (licence ouverte)';

export function urlPanoramax(p: Point): string {
  return `https://api.panoramax.xyz/api/search?bbox=${bboxAutour(p).join(',')}&limit=20`;
}

interface ElementPanoramax {
  id?: string;
  geometry?: { coordinates?: number[] };
  assets?: Record<string, { href?: string } | undefined>;
  providers?: Array<{ name?: string; roles?: string[] }>;
  properties?: Record<string, unknown> & {
    'view:azimuth'?: number;
    license?: string;
    'geovisio:producer'?: string;
    'pers:interior_orientation'?: { field_of_view?: number };
    exif?: Record<string, string>;
  };
}

export function candidatsPanoramax(json: unknown): Candidat[] {
  const features = (json as { features?: ElementPanoramax[] })?.features;
  if (!Array.isArray(features)) return [];
  const res: Candidat[] = [];
  for (const f of features) {
    const url = f.assets?.sd?.href ?? f.assets?.hd?.href;
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (!f.id || !url || nombre(lat) === null || nombre(lon) === null) continue;
    const pr = f.properties ?? {};
    const pano =
      pr['pers:interior_orientation']?.field_of_view === 360 || pr.exif?.['Xmp.GPano.ProjectionType'] === 'equirectangular';
    const producteur = f.providers?.find((x) => x.roles?.includes('producer'))?.name ?? pr['geovisio:producer'];
    const licence = typeof pr.license === 'string' ? pr.license : null;
    const attribution =
      producteur || licence
        ? `Images Panoramax${producteur ? ` — ${producteur}` : ''}${licence ? ` (${licence})` : ''}`
        : ATTRIBUTION_PANORAMAX;
    res.push({ id: f.id, url, angle: nombre(pr['view:azimuth']), pano, lat, lon, attribution });
  }
  return res;
}

// --- Google Street View (optionnel, clé avec facturation) ------------------------------------

export const ATTRIBUTION_GOOGLE = 'Images © Google';

/** Réponse (partielle) de l'API Street View metadata (gratuite, ne consomme pas le quota d'images). */
export interface MetaStreetView {
  status: string;
  pano_id?: string;
}

export function urlMetaGoogle(p: Point, cle: string): string {
  return `https://maps.googleapis.com/maps/api/streetview/metadata?location=${p.lat},${p.lon}&radius=50&source=outdoor&key=${encodeURIComponent(cle)}`;
}

export function urlImageGoogle(panoId: string, cap: number, cle: string): string {
  return `https://maps.googleapis.com/maps/api/streetview?size=640x640&scale=2&pano=${encodeURIComponent(panoId)}&heading=${Math.round(cap)}&pitch=0&fov=90&key=${encodeURIComponent(cle)}`;
}

/** Vue Google pour un point, d'après ses métadonnées ; lève une erreur fatale pour clé refusée / quota. */
export function vueGoogle(meta: MetaStreetView, p: PointOriente, cle: string): VueRue | null {
  switch (meta.status) {
    case 'OK':
      if (!meta.pano_id) return null;
      return {
        id: `google:${meta.pano_id}`,
        url: urlImageGoogle(meta.pano_id, p.cap, cle),
        angle: p.cap,
        pano: false,
        attribution: ATTRIBUTION_GOOGLE,
        source: 'google',
      };
    case 'REQUEST_DENIED':
      throw new ErreurFournisseur('google', 'Clé Google refusée (clé, API activée, restriction de site ?) : Google ignoré.');
    case 'OVER_QUERY_LIMIT':
    case 'OVER_DAILY_LIMIT':
      throw new ErreurFournisseur('google', 'Quota Google atteint : Google ignoré pour cette séance.');
    case 'UNKNOWN_ERROR':
      throw new Error('Google : erreur temporaire');
    default:
      return null; // ZERO_RESULTS, NOT_FOUND…
  }
}

// --- Fournisseurs et repli -------------------------------------------------------------------

/** Erreur définitive d'un fournisseur (jeton refusé, quota) : il est écarté pour la séance. */
export class ErreurFournisseur extends Error {
  constructor(
    readonly fournisseur: IdFournisseur,
    message: string,
  ) {
    super(message);
  }
}

export interface Fournisseur {
  readonly id: IdFournisseur;
  chercher(p: PointOriente): Promise<VueRue | null>;
}

type Fetch = (url: string) => Promise<Response>;

export function fournisseurMapillary(jeton: string, f: Fetch): Fournisseur {
  return {
    id: 'mapillary',
    async chercher(p) {
      const rep = await f(urlMapillary(p, jeton));
      if (rep.status === 400 || rep.status === 401 || rep.status === 403) {
        throw new ErreurFournisseur('mapillary', 'Jeton Mapillary refusé : vérifie le « Client Token » dans les réglages.');
      }
      if (rep.status === 429) return null; // limite de débit : on passe au fournisseur suivant
      if (!rep.ok) throw new Error(`Mapillary ${rep.status}`);
      const c = choisirCandidat(candidatsMapillary(await rep.json()), p);
      return c ? enVue(c, 'mapillary') : null;
    },
  };
}

export function fournisseurPanoramax(f: Fetch): Fournisseur {
  return {
    id: 'panoramax',
    async chercher(p) {
      const rep = await f(urlPanoramax(p));
      if (rep.status === 429) return null;
      if (!rep.ok) throw new Error(`Panoramax ${rep.status}`);
      const c = choisirCandidat(candidatsPanoramax(await rep.json()), p);
      return c ? enVue(c, 'panoramax') : null;
    },
  };
}

export function fournisseurGoogle(cle: string, f: Fetch): Fournisseur {
  return {
    id: 'google',
    async chercher(p) {
      const rep = await f(urlMetaGoogle(p, cle));
      if (!rep.ok) throw new Error(`Google ${rep.status}`);
      return vueGoogle((await rep.json()) as MetaStreetView, p, cle);
    },
  };
}

/**
 * Essaie les fournisseurs dans l'ordre ; le suivant prend le relais quand le précédent n'a rien.
 * Un fournisseur en erreur définitive est écarté (message conservé). Lève une erreur seulement si
 * aucun n'a répondu (réseau), pour que l'appelant patiente.
 */
export class Repli {
  private readonly actifs: Fournisseur[];
  readonly alertes: string[] = [];

  constructor(fournisseurs: Fournisseur[]) {
    this.actifs = [...fournisseurs];
  }

  get vide(): boolean {
    return this.actifs.length === 0;
  }

  async chercher(p: PointOriente): Promise<VueRue | null> {
    let erreurReseau = false;
    let repondu = false;
    for (const fo of [...this.actifs]) {
      try {
        const v = await fo.chercher(p);
        repondu = true;
        if (v) return v;
      } catch (e) {
        if (e instanceof ErreurFournisseur) {
          const i = this.actifs.indexOf(fo);
          if (i >= 0) {
            this.actifs.splice(i, 1);
            this.alertes.push(e.message);
          }
        } else {
          erreurReseau = true;
        }
      }
    }
    if (erreurReseau && !repondu) throw new Error('Aucun fournisseur joignable');
    return null;
  }
}

/** Fournisseurs dans l'ordre de priorité selon les jetons présents. Panoramax est toujours là (sans clé). */
export function fournisseursDisponibles(jetonMapillary: string, cleGoogle: string, f: Fetch): Fournisseur[] {
  const liste: Fournisseur[] = [];
  if (jetonMapillary) liste.push(fournisseurMapillary(jetonMapillary, f));
  liste.push(fournisseurPanoramax(f));
  if (cleGoogle) liste.push(fournisseurGoogle(cleGoogle, f));
  return liste;
}
