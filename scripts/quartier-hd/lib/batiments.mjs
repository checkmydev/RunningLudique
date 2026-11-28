// Bâtiments UrbIS 3D : lecture des faces (sol, murs, toits) par volume, regroupement en îlots.
import { readFileSync } from 'node:fs';
import { ouvrirAnneau, dansPolygone } from './facade.mjs';
import { lireDbf, lireMultiPatch } from './shp.mjs';

/**
 * Lit les faces des volumes (BuildingFaces) dont la boîte touche l'emprise (Lambert 72).
 * Rend une Map idVolume → { id, faces: [{ type, anneau: [[x, y, z]…] }] } en Lambert 72 + altitude.
 */
export function lireVolumes(baseShp, emprise) {
  const dbf = lireDbf(readFileSync(`${baseShp}BuildingFaces.dbf`));
  const volumes = new Map();
  const dansEmprise = (b) => b[2] >= emprise.xmin && b[0] <= emprise.xmax && b[3] >= emprise.ymin && b[1] <= emprise.ymax;
  for (const rec of lireMultiPatch(readFileSync(`${baseShp}BuildingFaces.shp`), dansEmprise)) {
    const attr = dbf.lire(rec.index);
    const id = String(attr.BUSOLID_ID).split('/').pop();
    if (!volumes.has(id)) volumes.set(id, { id, faces: [] });
    for (const partie of rec.parties) {
      // anneaux extérieurs seulement (les trous de façade sont rares en LOD2 et ignorés)
      if (partie.type === 3 || partie.points.length < 3) continue;
      volumes.get(id).faces.push({ type: attr.TYPE, anneau: ouvrirAnneau(partie.points) });
    }
  }
  return volumes;
}

/** Emprise au sol d'un volume (anneaux des faces GROUNDSURFACE, en 2D) et son altitude de sol. */
export function empriseAuSol(volume) {
  const sols = volume.faces.filter((f) => f.type === 'GROUNDSURFACE');
  const murs = volume.faces.filter((f) => f.type === 'WALLSURFACE');
  const anneaux = sols.map((f) => f.anneau.map(([x, y]) => [x, y]));
  const zs = (sols.length ? sols : murs).flatMap((f) => f.anneau.map((p) => p[2]));
  const toutZ = volume.faces.flatMap((f) => f.anneau.map((p) => p[2]));
  return { anneaux, zSol: zs.length ? Math.min(...zs) : 0, zHaut: toutZ.length ? Math.max(...toutZ) : 0 };
}

function distPointSegment(p, a, b) {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)) : 0;
  return Math.hypot(a[0] + t * (b[0] - a[0]) - p[0], a[1] + t * (b[1] - a[1]) - p[1]);
}

/** Distance minimale entre deux ensembles d'anneaux 2D (sommets contre arêtes, dans les deux sens). */
export function distanceAnneaux(as, bs) {
  let min = Infinity;
  const passe = (xs, ys) => {
    for (const anneau of xs)
      for (const p of anneau)
        for (const autre of ys)
          for (let i = 0; i < autre.length; i++) {
            const d = distPointSegment(p, autre[i], autre[(i + 1) % autre.length]);
            if (d < min) min = d;
          }
  };
  passe(as, bs);
  passe(bs, as);
  return min;
}

/**
 * Îlots : composantes connexes des volumes dont les emprises se touchent (à `toleranceM` près).
 * Rend un tableau de Set d'identifiants, et l'îlot de chaque volume.
 */
export function grouperEnIlots(emprises, toleranceM = 0.3) {
  const ids = [...emprises.keys()];
  const parent = new Map(ids.map((id) => [id, id]));
  const racine = (id) => {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)));
      id = parent.get(id);
    }
    return id;
  };
  const boites = new Map(
    ids.map((id) => {
      const pts = emprises.get(id).anneaux.flat();
      return [id, pts.length ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] : null];
    }),
  );
  for (let i = 0; i < ids.length; i++) {
    const a = boites.get(ids[i]);
    if (!a) continue;
    for (let j = i + 1; j < ids.length; j++) {
      const b = boites.get(ids[j]);
      if (!b || a[0] > b[2] + toleranceM || b[0] > a[2] + toleranceM || a[1] > b[3] + toleranceM || b[1] > a[3] + toleranceM) continue;
      if (distanceAnneaux(emprises.get(ids[i]).anneaux, emprises.get(ids[j]).anneaux) <= toleranceM) parent.set(racine(ids[i]), racine(ids[j]));
    }
  }
  const groupes = new Map();
  for (const id of ids) {
    const r = racine(id);
    if (!groupes.has(r)) groupes.set(r, new Set());
    groupes.get(r).add(id);
  }
  return [...groupes.values()];
}

/**
 * L'îlot d'un point (Lambert 72) : celui dont une emprise contient la graine, sinon le plus proche à moins de
 * `maxM` (graine tombée dans une cour intérieure).
 */
export function ilotDeGraine(ilots, emprises, graine, maxM = 15) {
  const p = [graine.x, graine.y];
  const contient = ilots.find((ilot) => [...ilot].some((id) => emprises.get(id).anneaux.some((a) => dansPolygone(p, a))));
  if (contient) return contient;
  let meilleur = null;
  let dMin = maxM;
  for (const ilot of ilots)
    for (const id of ilot) {
      const d = distanceAnneaux([[p]], emprises.get(id).anneaux);
      if (d < dMin) [dMin, meilleur] = [d, ilot];
    }
  return meilleur;
}
