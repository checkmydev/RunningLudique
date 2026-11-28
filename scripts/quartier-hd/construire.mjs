// Étape 2 du pipeline « Quartier HD » : construit le modèle 3D compressé du quartier à partir des données
// téléchargées (étape 1) — bâtiments UrbIS 3D, toits texturés par l'orthophoto UrbIS, façades des deux îlots
// texturées par les photos Panoramax (ou procédurales à défaut), bâtiments de contexte, sol et revêtements OSM.
// Usage : node scripts/quartier-hd/construire.mjs <dossier-donnees> <dossier-sortie> [--sans-photos]
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ShapeUtils, Vector2 } from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { QUARTIER } from './config.mjs';
import { rangerEtageres } from './lib/atlas.mjs';
import { empriseAuSol, grouperEnIlots, ilotDeGraine, lireVolumes } from './lib/batiments.mjs';
import { dansPolygone, estVerticale, planDeFace } from './lib/facade.mjs';
import { lambertVersWgs84, repereLocal, wgs84VersLambert } from './lib/geo.mjs';
import { segmentsSeCoupent } from './lib/panorama.mjs';
import { carteRevetements, ReliefSol, REVETEMENTS, revetementVoie } from './lib/sol.mjs';
import { MOTIF_CONTEXTE, svgFacade, svgMotifContexte, svgMurSimple, svgRevetement, TAILLE_DETAIL_M, empreinte, teinteBatiment } from './lib/textures.mjs';
import { texturerParPhotos } from './photos.mjs';

const [donnees, sortie, ...options] = process.argv.slice(2);
if (!donnees || !sortie) throw new Error('Usage : node construire.mjs <dossier-donnees> <dossier-sortie> [--sans-photos]');
const avecPhotos = !options.includes('--sans-photos');
const t0 = Date.now();
const journal = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${m}`);

/** Densités de texture (px/m). */
const DENSITE = { photo: 40, procedurale: 32, pignon: 10 };
const PAGE = 4096;
const MARGE = 4;
/** Les murs descendent sous le sol interpolé : pas de jour entre façade et chaussée. */
const TABLIER_M = 0.8;
const PAS_SOL_M = 1.5;
const RES_CARTE_M = 0.1;

// ---------------------------------------------------------------- trajet et repère
const haversine = (a, b) => {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const route = JSON.parse(readFileSync(join(donnees, 'osrm', 'route.json'), 'utf8')).routes[0].geometry.coordinates;
// même arrondi que l'appli (5 décimales) : les deux trajets coïncident
const pointsRoute = route.map(([lon, lat]) => ({ lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 }));
const cumuls = [0];
for (let i = 1; i < pointsRoute.length; i++) cumuls.push(cumuls[i - 1] + haversine(pointsRoute[i - 1], pointsRoute[i]));
const positionA = (d) => {
  let i = 1;
  while (i < cumuls.length - 1 && cumuls[i] < d) i++;
  const t = (d - cumuls[i - 1]) / Math.max(1e-9, cumuls[i] - cumuls[i - 1]);
  const a = pointsRoute[i - 1];
  const b = pointsRoute[i];
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
};
const { debutM, finM } = QUARTIER.segment;
const segment = [];
for (let d = debutM; d < finM; d += 2) segment.push(positionA(d));
segment.push(positionA(finM));
const origine = segment[0];
const local = repereLocal(origine, 0);
const versLocal2D = (lat, lon) => {
  const [x, , z] = local(lat, lon, 0);
  return [x, z];
};
const segmentLocal = segment.map((p) => versLocal2D(p.lat, p.lon));
journal(`segment du trajet : ${debutM}–${finM} m, ${segment.length} points`);

// ---------------------------------------------------------------- bâtiments
const baseShp = join(donnees, 'urbis', 'shp_148170', 'shp', 'UrbISBuildings3D_148170_');
const volumes = lireVolumes(baseShp, QUARTIER.emprise);
const emprises = new Map([...volumes].map(([id, v]) => [id, empriseAuSol(v)]));
const ilots = grouperEnIlots(emprises);
const ilotsChoisis = QUARTIER.graines.map((g) => {
  const ilot = ilotDeGraine(ilots, emprises, g);
  if (!ilot) throw new Error(`îlot introuvable pour ${g.nom}`);
  return ilot;
});
const dansIlot = (id) => ilotsChoisis.findIndex((s) => s.has(id));

// conversion Lambert → local (hauteurs relatives au sol de l'origine, fixé plus bas)
const cache = new Map();
const lambertLocal = (x, y) => {
  const cle = `${x.toFixed(3)},${y.toFixed(3)}`;
  if (!cache.has(cle)) {
    const g = lambertVersWgs84(x, y);
    cache.set(cle, versLocal2D(g.lat, g.lon));
  }
  return cache.get(cle);
};
// relief : altitudes des pieds de tous les bâtiments de l'emprise
const echantillons = [];
for (const v of volumes.values())
  for (const f of v.faces) if (f.type === 'GROUNDSURFACE') for (const [x, y, z] of f.anneau) echantillons.push([...lambertLocal(x, y), z]);
const reliefBrut = new ReliefSol(echantillons);
const altOrigine = reliefBrut.hauteur(0, 0);
const relief = { hauteur: (x, z) => reliefBrut.hauteur(x, z) - altOrigine };
journal(`${volumes.size} volumes, ${ilots.length} îlots ; sol à l'origine : ${altOrigine.toFixed(2)} m (DNG)`);

const distSegment2D = (p, poly) => {
  let m = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const [a, b] = [poly[i - 1], poly[i]];
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / l2)) : 0;
    m = Math.min(m, Math.hypot(a[0] + t * vx - p[0], a[1] + t * vz - p[1]));
  }
  return m;
};

/** Volumes retenus, convertis : faces locales, emprise locale, rôle (îlot 0/1 ou contexte). */
const retenus = [];
const empriseLocale = new Map();
for (const [id, e] of emprises) {
  empriseLocale.set(
    id,
    e.anneaux.map((a) => a.map(([x, y]) => lambertLocal(x, y))),
  );
}
for (const [id, v] of volumes) {
  const ilot = dansIlot(id);
  const anneaux = empriseLocale.get(id);
  const pts = anneaux.flat();
  if (!pts.length) continue;
  const centre = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  if (ilot < 0 && distSegment2D(centre, segmentLocal) > QUARTIER.contexteM) continue;
  const faces = v.faces.map((f) => ({
    type: f.type,
    lambert: f.anneau.map(([x, y]) => [x, y]),
    anneau: f.anneau.map(([x, y, z]) => {
      const [lx, lz] = lambertLocal(x, y);
      return [lx, z - altOrigine, lz];
    }),
  }));
  const toutes = faces.flatMap((f) => f.anneau);
  const centre3D = [0, 1, 2].map((k) => toutes.reduce((s, p) => s + p[k], 0) / toutes.length);
  retenus.push({ id, ilot, faces, centre3D, zSol: emprises.get(id).zSol - altOrigine, zHaut: emprises.get(id).zHaut - altOrigine });
}
journal(`retenus : ${retenus.filter((r) => r.ilot >= 0).length} volumes des îlots, ${retenus.filter((r) => r.ilot < 0).length} de contexte`);

// occultants 2D : arêtes des emprises de tous les volumes (vue depuis la rue)
const aretes = [];
for (const [id, anneaux] of empriseLocale)
  for (const a of anneaux) for (let i = 0; i < a.length; i++) aretes.push({ id, a: a[i], b: a[(i + 1) % a.length] });
const cellA = 8;
const grilleAretes = new Map();
aretes.forEach((ar, k) => {
  for (let i = Math.floor(Math.min(ar.a[0], ar.b[0]) / cellA); i <= Math.floor(Math.max(ar.a[0], ar.b[0]) / cellA); i++)
    for (let j = Math.floor(Math.min(ar.a[1], ar.b[1]) / cellA); j <= Math.floor(Math.max(ar.a[1], ar.b[1]) / cellA); j++) {
      const cle = `${i},${j}`;
      if (!grilleAretes.has(cle)) grilleAretes.set(cle, []);
      grilleAretes.get(cle).push(k);
    }
});
/** La ligne de vue 2D p → q traverse-t-elle une emprise de bâtiment ? (cellules parcourues grossièrement) */
export function vueBouchee(p, q) {
  const vues = new Set();
  const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (cellA / 2)) + 1;
  for (let s = 0; s <= n; s++) {
    const x = p[0] + ((q[0] - p[0]) * s) / n;
    const z = p[1] + ((q[1] - p[1]) * s) / n;
    for (const k of grilleAretes.get(`${Math.floor(x / cellA)},${Math.floor(z / cellA)}`) ?? []) {
      if (vues.has(k)) continue;
      vues.add(k);
      if (segmentsSeCoupent(p, q, aretes[k].a, aretes[k].b)) return true;
    }
  }
  return false;
}

// points de rue (voies OSM et trajet) d'où l'on regarde les façades
const osm = JSON.parse(readFileSync(join(donnees, 'osm', 'osm.json'), 'utf8')).elements;
const voies = [];
const aires = [];
for (const e of osm) {
  if (e.type !== 'way' || !e.geometry || !(e.tags.highway || e.tags['area:highway'])) continue;
  const points = e.geometry.map((g) => versLocal2D(g.lat, g.lon));
  const ferme = e.nodes?.[0] === e.nodes?.at(-1) || (points.length > 3 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 0.01);
  const r = revetementVoie(e.tags);
  if ((e.tags.area === 'yes' || e.tags['area:highway']) && ferme) aires.push({ classe: r.classe, anneau: points, tags: e.tags });
  else voies.push({ ...r, points, tags: e.tags });
}
// les petites aires d'abord (une place contient des aires plus fines)
const aireDe = (a) => Math.abs(a.anneau.reduce((s, p, i) => s + p[0] * a.anneau[(i + 1) % a.anneau.length][1] - a.anneau[(i + 1) % a.anneau.length][0] * p[1], 0) / 2);
aires.sort((a, b) => aireDe(a) - aireDe(b));
const pointsRue = [];
for (const v of voies) {
  if (/footway|steps|path/.test(v.tags.highway ?? '')) continue;
  for (let i = 1; i < v.points.length; i++) {
    const [a, b] = [v.points[i - 1], v.points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
    for (let k = 0; k <= n; k++) pointsRue.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
}
pointsRue.push(...segmentLocal);

// ---------------------------------------------------------------- classement des faces
const faces = { photo: [], procedurale: [], contexte: [], pignon: [], toit: [] };
let jetees = 0;
for (const vol of retenus) {
  for (const f of vol.faces) {
    if (f.type === 'GROUNDSURFACE') continue;
    let plan = planDeFace(f.anneau, vol.centre3D);
    if (plan.aire < 0.05) continue;
    if (f.type !== 'WALLSURFACE' || !estVerticale(plan)) {
      faces.toit.push({ vol, f, plan });
      continue;
    }
    // tablier : les sommets au pied du mur descendent sous le sol
    const yMin = Math.min(...f.anneau.map((p) => p[1]));
    if (yMin < vol.zSol + 0.3) {
      f.anneau = f.anneau.map((p) => (p[1] < yMin + 0.05 ? [p[0], p[1] - TABLIER_M, p[2]] : p));
      plan = planDeFace(f.anneau, vol.centre3D);
    }
    const yHaut = Math.max(...f.anneau.map((p) => p[1]));
    // mur mitoyen : de l'autre côté, un autre volume aussi haut → invisible
    const c = [0, 1, 2].map((k) => f.anneau.reduce((s, p) => s + p[k], 0) / f.anneau.length);
    const n2 = [plan.normale[0], plan.normale[2]];
    const nn = Math.hypot(n2[0], n2[1]) || 1;
    const sonde = [c[0] + (0.4 * n2[0]) / nn, c[2] + (0.4 * n2[1]) / nn];
    let mitoyen = false;
    for (const [id, anneaux] of empriseLocale) {
      if (id === vol.id || !anneaux.some((a) => dansPolygone(sonde, a))) continue;
      if (emprises.get(id).zHaut - altOrigine >= yHaut - 0.3) {
        mitoyen = 'cache';
        break;
      }
      mitoyen = 'pignon';
    }
    if (mitoyen === 'cache') {
      jetees++;
      continue;
    }
    if (vol.ilot < 0) {
      faces.contexte.push({ vol, f, plan });
      continue;
    }
    if (mitoyen === 'pignon') {
      faces.pignon.push({ vol, f, plan });
      continue;
    }
    // vue depuis la rue ?
    const depart = [c[0] + (0.15 * n2[0]) / nn, c[2] + (0.15 * n2[1]) / nn];
    const visible = pointsRue.some((q) => {
      const dx = q[0] - c[0];
      const dz = q[1] - c[2];
      const d = Math.hypot(dx, dz);
      return d < 45 && (dx * n2[0] + dz * n2[1]) / nn > 0.25 * d && !vueBouchee(depart, q);
    });
    (visible ? faces.procedurale : faces.contexte).push({ vol, f, plan });
  }
}
journal(
  `faces : ${faces.procedurale.length} façades sur rue, ${faces.contexte.length} murs simples, ${faces.pignon.length} pignons, ${faces.toit.length} toits, ${jetees} murs mitoyens retirés`,
);

// ---------------------------------------------------------------- textures des façades (atlas)
const rendreSvg = async (svg) => {
  const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#808080' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, largeur: info.width, hauteur: info.height };
};
const facadesRue = faces.procedurale;
for (const fa of facadesRue) {
  fa.densite = DENSITE.photo;
  // une face trop large pour une page : densité réduite
  const lMax = (PAGE - 2 * MARGE) / Math.max(fa.plan.largeur, fa.plan.hauteur);
  if (fa.densite > lMax) fa.densite = Math.floor(lMax);
  fa.baseT = Math.max(0, Math.min(...fa.f.anneau.map((p) => p[1])) + TABLIER_M - fa.vol.zSol);
}
journal(`façades sur rue : ${facadesRue.reduce((s, fa) => s + fa.plan.largeur * fa.plan.hauteur, 0).toFixed(0)} m²`);
for (const fa of facadesRue) {
  const teinte = teinteBatiment(fa.vol.id);
  const { svg } = svgFacade(fa.plan, fa.baseT - TABLIER_M, fa.densite, teinte, empreinte(fa.vol.id + fa.plan.largeur.toFixed(2)));
  fa.image = await rendreSvg(svg);
}
journal('façades procédurales rendues');
let attributionsPhotos = [];
if (avecPhotos) {
  const r = await texturerParPhotos({ donnees, facades: facadesRue, local, relief, vueBouchee, empriseLocale, retenus, journal });
  attributionsPhotos = r.attributions;
}

const rangement = rangerEtageres(
  facadesRue.map((fa) => ({ l: fa.image.largeur + 2 * MARGE, h: fa.image.hauteur + 2 * MARGE })),
  PAGE,
);
const pages = Array.from({ length: rangement.pages }, (_, p) => {
  const h = Math.ceil(rangement.hauteurs[p] / 4) * 4;
  return { largeur: PAGE, hauteur: h, data: Buffer.alloc(PAGE * h * 3, 128) };
});
facadesRue.forEach((fa, i) => {
  const place = rangement.places[i];
  fa.place = place;
  const page = pages[place.page];
  const { data, largeur, hauteur } = fa.image;
  // copie avec marge (bords répétés : pas de liseré au filtrage)
  for (let y = -MARGE; y < hauteur + MARGE; y++) {
    const sy = Math.max(0, Math.min(hauteur - 1, y));
    for (let x = -MARGE; x < largeur + MARGE; x++) {
      const sx = Math.max(0, Math.min(largeur - 1, x));
      const o = 3 * ((place.y + MARGE + y) * page.largeur + place.x + MARGE + x);
      const s = 3 * (sy * largeur + sx);
      page.data[o] = data[s];
      page.data[o + 1] = data[s + 1];
      page.data[o + 2] = data[s + 2];
    }
  }
});
const webp = (p, qualite = 82) => sharp(p.data, { raw: { width: p.largeur, height: p.hauteur, channels: 3 } }).webp({ quality: qualite, effort: 6 }).toBuffer();
const imagesPages = [];
for (const p of pages) imagesPages.push(await webp(p));
// copies de contrôle (non versionnées) dans le dossier des données
mkdirSync(join(donnees, "controle"), { recursive: true });
for (const [i, b] of imagesPages.entries()) writeFileSync(join(donnees, "controle", `atlas-${i}.webp`), b);
journal(`atlas : ${pages.length} page(s), ${(imagesPages.reduce((s, b) => s + b.length, 0) / 1e6).toFixed(2)} Mo`);

// ---------------------------------------------------------------- orthophoto (toits)
const ortho = JSON.parse(readFileSync(join(donnees, 'ortho', 'ortho.json'), 'utf8'));
const toitsLambert = faces.toit.flatMap((t) => t.f.lambert);
const ob = {
  xmin: Math.max(ortho.emprise.xmin, Math.min(...toitsLambert.map((p) => p[0])) - 1),
  xmax: Math.min(ortho.emprise.xmax, Math.max(...toitsLambert.map((p) => p[0])) + 1),
  ymin: Math.max(ortho.emprise.ymin, Math.min(...toitsLambert.map((p) => p[1])) - 1),
  ymax: Math.min(ortho.emprise.ymax, Math.max(...toitsLambert.map((p) => p[1])) + 1),
};
const oPx = {
  left: Math.floor((ob.xmin - ortho.emprise.xmin) / ortho.resolutionM),
  top: Math.floor((ortho.emprise.ymax - ob.ymax) / ortho.resolutionM),
};
oPx.width = Math.min(ortho.largeur - oPx.left, Math.ceil((ob.xmax - ob.xmin) / ortho.resolutionM));
oPx.height = Math.min(ortho.hauteur - oPx.top, Math.ceil((ob.ymax - ob.ymin) / ortho.resolutionM));
const orthoX0 = ortho.emprise.xmin + oPx.left * ortho.resolutionM;
const orthoY1 = ortho.emprise.ymax - oPx.top * ortho.resolutionM;
const imageOrtho = await sharp(join(donnees, 'ortho', 'ortho.jpg')).extract(oPx).webp({ quality: 80, effort: 6 }).toBuffer();
const uvOrtho = ([x, y]) => [(x - orthoX0) / (oPx.width * ortho.resolutionM), (orthoY1 - y) / (oPx.height * ortho.resolutionM)];
journal(`orthophoto des toits : ${oPx.width}×${oPx.height} px, ${(imageOrtho.length / 1e6).toFixed(2)} Mo`);

// ---------------------------------------------------------------- maillages
class Maillage {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.idx = [];
  }
  /** Ajoute un polygone plan triangulé ; `uvDe(point3D, indice)` donne ses coordonnées de texture. */
  polygone(anneau, plan, uvDe) {
    const contour = plan.pts2D.map(([s, t]) => new Vector2(s, t));
    if (ShapeUtils.isClockWise(contour)) contour.reverse();
    const ordre = plan.pts2D.map((_, i) => i);
    if (ShapeUtils.isClockWise(plan.pts2D.map(([s, t]) => new Vector2(s, t)))) ordre.reverse();
    const tris = ShapeUtils.triangulateShape(contour, []);
    const base = this.pos.length / 3;
    for (const k of ordre) {
      const p = anneau[k];
      this.pos.push(...p);
      this.nor.push(...plan.normale);
      this.uv.push(...uvDe(p, k));
    }
    // (s, t) direct avec u × v = normale : l'ordre anti-horaire dans le plan donne la face extérieure
    for (const [a, b, c] of tris) this.idx.push(base + a, base + b, base + c);
  }
}

const mFacades = pages.map(() => new Maillage());
for (const fa of facadesRue) {
  const { place, densite, image } = fa;
  const page = pages[place.page];
  mFacades[place.page].polygone(fa.f.anneau, fa.plan, (_p, k) => {
    const [s, t] = fa.plan.pts2D[k];
    return [(place.x + MARGE + s * densite) / page.largeur, (place.y + MARGE + image.hauteur - t * densite) / page.hauteur];
  });
}
const mToits = new Maillage();
for (const t of faces.toit) mToits.polygone(t.f.anneau, t.plan, (_p, k) => uvOrtho(t.f.lambert[k]));
const VARIANTES = [
  ['#ddd5c4', '#f2efe8'],
  ['#c9bfae', '#ebe7de'],
  ['#a65a40', '#e9e2d4'],
  ['#d9c9a8', '#f4f0e6'],
];
const mContexte = VARIANTES.map(() => new Maillage());
for (const c of faces.contexte) {
  const k = empreinte(c.vol.id) % VARIANTES.length;
  const base = c.vol.zSol;
  mContexte[k].polygone(c.f.anneau, c.plan, (p, i) => [c.plan.pts2D[i][0] / MOTIF_CONTEXTE.largeurM, 1 - (p[1] - base) / MOTIF_CONTEXTE.hauteurM]);
}
const mPignons = new Maillage();
for (const c of faces.pignon) mPignons.polygone(c.f.anneau, c.plan, (p, i) => [c.plan.pts2D[i][0] / 4, 1 - p[1] / 4]);

// sol : grille sur l'emprise des volumes retenus (+ marge)
const tous2D = retenus.flatMap((r) => empriseLocale.get(r.id).flat());
const cadre = {
  x0: Math.floor(Math.min(...tous2D.map((p) => p[0])) - 12),
  z0: Math.floor(Math.min(...tous2D.map((p) => p[1])) - 12),
};
cadre.largeur = Math.ceil(Math.max(...tous2D.map((p) => p[0])) + 12 - cadre.x0);
cadre.hauteur = Math.ceil(Math.max(...tous2D.map((p) => p[1])) + 12 - cadre.z0);
const mSol = new Maillage();
const nx = Math.ceil(cadre.largeur / PAS_SOL_M);
const nz = Math.ceil(cadre.hauteur / PAS_SOL_M);
for (let j = 0; j <= nz; j++)
  for (let i = 0; i <= nx; i++) {
    const x = cadre.x0 + (i * cadre.largeur) / nx;
    const z = cadre.z0 + (j * cadre.hauteur) / nz;
    mSol.pos.push(x, relief.hauteur(x, z), z);
    mSol.uv.push((x - cadre.x0) / cadre.largeur, (z - cadre.z0) / cadre.hauteur);
  }
for (let j = 0; j <= nz; j++)
  for (let i = 0; i <= nx; i++) {
    // normale par différences finies
    const h = (a, b) => mSol.pos[3 * (Math.max(0, Math.min(nz, b)) * (nx + 1) + Math.max(0, Math.min(nx, a))) + 1];
    const dx = (h(i + 1, j) - h(i - 1, j)) / (2 * PAS_SOL_M);
    const dz = (h(i, j + 1) - h(i, j - 1)) / (2 * PAS_SOL_M);
    const n = Math.hypot(dx, 1, dz);
    mSol.nor.push(-dx / n, 1 / n, -dz / n);
  }
for (let j = 0; j < nz; j++)
  for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i;
    // vue d'en haut (y vers nous), x à droite, z vers le bas : sens direct = a, a+nx+1, a+1
    mSol.idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
  }
const carte = carteRevetements(cadre, RES_CARTE_M, voies, aires);
const rvba = Buffer.alloc(carte.largeur * carte.hauteur * 4);
for (let k = 0; k < carte.carte.length; k++) rvba[4 * k + carte.carte[k]] = 255;
const imageCarte = await sharp(rvba, { raw: { width: carte.largeur, height: carte.hauteur, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
journal(`sol : ${(nx + 1) * (nz + 1)} sommets, carte des revêtements ${carte.largeur}×${carte.hauteur} (${(imageCarte.length / 1e3).toFixed(0)} Ko)`);

// ---------------------------------------------------------------- glb
const doc = new Document();
doc.createExtension(EXTTextureWebP).setRequired(true);
const tampon = doc.createBuffer();
const scene = doc.createScene('quartier');
const texture = (nom, image, type = 'image/webp') => doc.createTexture(nom).setImage(image).setMimeType(type);
const materiau = (nom, tex, { repeter = false, rugosite = 0.92 } = {}) => {
  const m = doc.createMaterial(nom).setMetallicFactor(0).setRoughnessFactor(rugosite);
  if (tex) {
    m.setBaseColorTexture(tex);
    if (repeter) m.getBaseColorTextureInfo().setWrapS(10497).setWrapT(10497);
    else m.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071);
  }
  return m;
};
const ajouter = (nom, maillage, mat) => {
  if (!maillage.idx.length) return;
  const acc = (type, tab, Classe) => doc.createAccessor().setType(type).setArray(new Classe(tab)).setBuffer(tampon);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', maillage.pos, Float32Array))
    .setAttribute('NORMAL', acc('VEC3', maillage.nor, Float32Array))
    .setAttribute('TEXCOORD_0', acc('VEC2', maillage.uv, Float32Array))
    .setIndices(acc('SCALAR', maillage.idx, Uint32Array))
    .setMaterial(mat);
  scene.addChild(doc.createNode(nom).setMesh(doc.createMesh(nom).addPrimitive(prim)));
};
mFacades.forEach((m, p) => ajouter(`facades-${p}`, m, materiau(`facades-${p}`, texture(`atlas-${p}`, imagesPages[p]))));
ajouter('toits', mToits, materiau('toits', texture('ortho', imageOrtho)));
for (let k = 0; k < VARIANTES.length; k++) {
  const { data } = await rendreSvg(svgMotifContexte(...VARIANTES[k]));
  const img = await sharp(data, { raw: { width: MOTIF_CONTEXTE.largeurPx, height: MOTIF_CONTEXTE.hauteurPx, channels: 3 } }).webp({ quality: 80 }).toBuffer();
  ajouter(`contexte-${k}`, mContexte[k], materiau(`contexte-${k}`, texture(`motif-${k}`, img), { repeter: true }));
}
{
  const { data } = await rendreSvg(svgMurSimple(256, 256, { brique: true, fond: '#94523c' }, 64));
  const img = await sharp(data, { raw: { width: 256, height: 256, channels: 3 } }).webp({ quality: 80 }).toBuffer();
  ajouter('pignons', mPignons, materiau('pignons', texture('pignon', img), { repeter: true }));
}
ajouter('sol', mSol, materiau('sol', texture('revetements', imageCarte, 'image/png')));

await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await MeshoptEncoder.ready;
mkdirSync(sortie, { recursive: true });
const fichierGlb = join(sortie, `${QUARTIER.id}.glb`);
writeFileSync(fichierGlb, await io.writeBinary(doc));

// revêtements du sol (partagés par les quartiers)
mkdirSync(join(sortie, 'sol'), { recursive: true });
for (const classe of REVETEMENTS) {
  const { data, largeur, hauteur } = await rendreSvg(svgRevetement(classe));
  writeFileSync(join(sortie, 'sol', `${classe}.webp`), await sharp(data, { raw: { width: largeur, height: hauteur, channels: 3 } }).webp({ quality: 82 }).toBuffer());
}

// ---------------------------------------------------------------- description
const arbres = [];
const bornes = [];
const lampadaires = [];
for (const e of osm) {
  if (e.type !== 'node') continue;
  const [x, z] = versLocal2D(e.lat, e.lon);
  if (x < cadre.x0 || x > cadre.x0 + cadre.largeur || z < cadre.z0 || z > cadre.z0 + cadre.hauteur) continue;
  const p = [Math.round(x * 100) / 100, Math.round(relief.hauteur(x, z) * 100) / 100, Math.round(z * 100) / 100];
  if (e.tags.natural === 'tree') arbres.push(p);
  else if (e.tags.barrier === 'bollard') bornes.push(p);
  else lampadaires.push(p);
}
const description = {
  id: QUARTIER.id,
  nom: QUARTIER.nom,
  origine: { lat: origine.lat, lon: origine.lon, altitudeDNG: Math.round(altOrigine * 100) / 100 },
  repere: 'x est, y haut, z sud (m) ; y = 0 au niveau de la rue à l’origine',
  // [lat, lon, hauteur du sol (m, repère local)]
  trajet: {
    id: 'bxl-paris',
    debutM,
    finM,
    points: segment.map((p, i) => [Math.round(p.lat * 1e6) / 1e6, Math.round(p.lon * 1e6) / 1e6, Math.round(relief.hauteur(...segmentLocal[i]) * 100) / 100]),
  },
  sol: { cadre, revetements: REVETEMENTS, tailleDetailM: TAILLE_DETAIL_M },
  boite: {
    min: [cadre.x0, Math.min(...mSol.pos.filter((_, i) => i % 3 === 1)) - 1, cadre.z0],
    max: [cadre.x0 + cadre.largeur, Math.max(...retenus.map((r) => r.zHaut)) + 1, cadre.z0 + cadre.hauteur],
  },
  arbres,
  bornes,
  lampadaires,
  ilots: QUARTIER.graines.map((g, i) => ({ nom: g.nom, volumes: ilotsChoisis[i].size })),
  statistiques: {
    facadesRue: facadesRue.length,
    facadesPhoto: facadesRue.filter((fa) => fa.couverturePhoto > 0.5).length,
    murs: faces.contexte.length + faces.pignon.length,
    toits: faces.toit.length,
  },
  attributions: {
    batiments: 'Bâtiments : UrbIS 3D © Paradigm – Région de Bruxelles-Capitale (CC0)',
    toits: 'Toits : orthophoto UrbIS © Paradigm (CC0)',
    rues: 'Rues et revêtements : © contributeurs OpenStreetMap (ODbL)',
    photos: attributionsPhotos.length
      ? `Façades : photos Panoramax ${[...new Set(attributionsPhotos.map((a) => a.auteur))].join(', ')} (${[...new Set(attributionsPhotos.map((a) => a.licence))].join(', ')})`
      : null,
  },
  // les textures de façade sont une adaptation des photos : elles en suivent la licence (partage à l'identique)
  licenceTextures: attributionsPhotos.length
    ? `Textures de façade dérivées des photos Panoramax citées ci-dessous, sous ${[...new Set(attributionsPhotos.map((a) => a.licence))].join(', ')}`
    : null,
  photos: attributionsPhotos,
};
writeFileSync(join(sortie, `${QUARTIER.id}.json`), `${JSON.stringify(description, null, 1)}\n`);
journal(`écrit ${fichierGlb} (${(statSync(fichierGlb).size / 1e6).toFixed(2)} Mo) et ${QUARTIER.id}.json`);
