// Sol du quartier : relief interpolé (altitudes des pieds de bâtiments UrbIS) et carte des revêtements
// (OpenStreetMap : pavés, asphalte, dalles des trottoirs, bordures). Calculs purs.
import { dansPolygone } from './facade.mjs';

/**
 * Altitude du sol par pondération inverse de la distance (k plus proches échantillons).
 * `echantillons` : [[x, z, y]…] (repère local, y = altitude).
 */
export class ReliefSol {
  constructor(echantillons, { cellule = 10, k = 8 } = {}) {
    this.k = k;
    this.cellule = cellule;
    this.grille = new Map();
    for (const e of echantillons) {
      const cle = `${Math.floor(e[0] / cellule)},${Math.floor(e[1] / cellule)}`;
      if (!this.grille.has(cle)) this.grille.set(cle, []);
      this.grille.get(cle).push(e);
    }
    this.moyenne = echantillons.reduce((s, e) => s + e[2], 0) / Math.max(1, echantillons.length);
  }

  hauteur(x, z) {
    const cx = Math.floor(x / this.cellule);
    const cz = Math.floor(z / this.cellule);
    for (let r = 1; r <= 6; r++) {
      const proches = [];
      for (let i = cx - r; i <= cx + r; i++)
        for (let j = cz - r; j <= cz + r; j++) for (const e of this.grille.get(`${i},${j}`) ?? []) proches.push(e);
      if (proches.length < this.k && r < 6) continue;
      if (!proches.length) return this.moyenne;
      proches.sort((a, b) => (a[0] - x) ** 2 + (a[1] - z) ** 2 - ((b[0] - x) ** 2 + (b[1] - z) ** 2));
      let s = 0;
      let w = 0;
      for (const e of proches.slice(0, this.k)) {
        const d2 = (e[0] - x) ** 2 + (e[1] - z) ** 2;
        if (d2 < 1e-4) return e[2];
        s += e[2] / d2;
        w += 1 / d2;
      }
      return s / w;
    }
    return this.moyenne;
  }
}

/** Classes de revêtement (une couche par canal de la carte RVBA). */
export const REVETEMENTS = ['asphalte', 'paves', 'dalles', 'bordure'];
const PAVES = /^(sett|cobblestone|unhewn_cobblestone|cobblestone:flattened|stone|granite)$/;
const DALLES = /^(paving_stones|concrete|concrete:plates|tiles|paved)$/;

/** Revêtement d'une voie OSM (classe) et sa demi-largeur (m). */
export function revetementVoie(tags) {
  const hw = tags.highway ?? tags['area:highway'];
  const surface = tags.surface ?? '';
  let classe = PAVES.test(surface) ? 'paves' : surface === 'asphalt' ? 'asphalte' : DALLES.test(surface) ? 'dalles' : null;
  if (hw === 'footway' || hw === 'path' || hw === 'steps' || hw === 'platform') return { classe: classe ?? 'dalles', demiLargeur: 0 };
  const largeur = Number.parseFloat(tags.width);
  const defaut = { pedestrian: 3.5, living_street: 2.8, residential: 3.2, service: 2.5, tertiary: 3.5, secondary: 4, unclassified: 3 }[hw] ?? 2.5;
  classe ??= hw === 'pedestrian' || hw === 'living_street' ? 'paves' : 'asphalte';
  return { classe, demiLargeur: Number.isFinite(largeur) ? Math.min(8, largeur / 2) : defaut };
}

function distSeg(px, pz, a, b) {
  const vx = b[0] - a[0];
  const vz = b[1] - a[1];
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (pz - a[1]) * vz) / l2)) : 0;
  return Math.hypot(a[0] + t * vx - px, a[1] + t * vz - pz);
}

/**
 * Carte des revêtements : pour chaque pixel (résolution `res` m) de l'emprise locale { x0, z0, largeur, hauteur },
 * index de classe (Uint8Array). `voies` : [{ classe, demiLargeur, points: [[x, z]…] }] ;
 * `aires` : [{ classe, anneau: [[x, z]…] }] (places piétonnes) ; le reste est trottoir (dalles).
 * Une bande de bordure sépare chaussée et trottoir.
 */
export function carteRevetements(cadre, res, voies, aires, { bordureM = 0.2 } = {}) {
  const l = Math.round(cadre.largeur / res);
  const h = Math.round(cadre.hauteur / res);
  const carte = new Uint8Array(l * h).fill(REVETEMENTS.indexOf('dalles'));
  const cellule = 6;
  const seaux = new Map();
  const segs = [];
  for (const v of voies) {
    if (v.demiLargeur <= 0) continue;
    for (let i = 1; i < v.points.length; i++) segs.push({ a: v.points[i - 1], b: v.points[i], v });
  }
  segs.forEach((s, idx) => {
    const marge = s.v.demiLargeur + bordureM;
    for (let i = Math.floor((Math.min(s.a[0], s.b[0]) - marge) / cellule); i <= Math.floor((Math.max(s.a[0], s.b[0]) + marge) / cellule); i++)
      for (let j = Math.floor((Math.min(s.a[1], s.b[1]) - marge) / cellule); j <= Math.floor((Math.max(s.a[1], s.b[1]) + marge) / cellule); j++) {
        const cle = `${i},${j}`;
        if (!seaux.has(cle)) seaux.set(cle, []);
        seaux.get(cle).push(idx);
      }
  });
  const iBordure = REVETEMENTS.indexOf('bordure');
  const boites = aires.map((a) => [
    Math.min(...a.anneau.map((p) => p[0])),
    Math.min(...a.anneau.map((p) => p[1])),
    Math.max(...a.anneau.map((p) => p[0])),
    Math.max(...a.anneau.map((p) => p[1])),
  ]);
  for (let py = 0; py < h; py++) {
    const z = cadre.z0 + (py + 0.5) * res;
    for (let px = 0; px < l; px++) {
      const x = cadre.x0 + (px + 0.5) * res;
      let classe = -1;
      for (let k = 0; k < aires.length; k++) {
        const b = boites[k];
        if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
        if (dansPolygone([x, z], aires[k].anneau)) {
          classe = REVETEMENTS.indexOf(aires[k].classe);
          break;
        }
      }
      if (classe < 0) {
        let bord = false;
        for (const idx of seaux.get(`${Math.floor(x / cellule)},${Math.floor(z / cellule)}`) ?? []) {
          const s = segs[idx];
          const d = distSeg(x, z, s.a, s.b);
          if (d <= s.v.demiLargeur) {
            classe = REVETEMENTS.indexOf(s.v.classe);
            break;
          }
          if (d <= s.v.demiLargeur + bordureM) bord = true;
        }
        if (classe < 0 && bord) classe = iBordure;
      }
      if (classe >= 0) carte[py * l + px] = classe;
    }
  }
  return { largeur: l, hauteur: h, carte };
}
