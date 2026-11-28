// Texturage des façades sur rue par les photos 360° de Panoramax (licences ouvertes, attribution par photo).
// 1. choix des photos proches des façades ; 2. téléchargement HD (cache) ; 3. recalage de chaque pose sur la
// ligne de ciel des toits (GPS faux de plusieurs mètres) ; 4. projection : chaque texel de façade est pris dans
// les photos qui le voient de face et de près (poids), hors ciel et hors bâtiments masquants.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { QUARTIER } from './config.mjs';
import { pointDeFace } from './lib/facade.mjs';
import { anglesCamera, anglesVersPixel, cielObserve, cielPrevu, decouperArete, ecartCiel, poidsVue, recaler } from './lib/panorama.mjs';

const LICENCES = /^(CC-BY-SA-4\.0|CC-BY-4\.0|CC0|CC0-1\.0|etalab-2\.0)$/i;
const UA = { 'user-agent': 'running-ludique-quartier-hd/0.1 (prototype)' };
/** Image réduite pour le recalage. */
const CIEL_L = 1024;
const CIEL_H = 512;
/** Écart de ciel (px de l'image réduite) au-delà duquel une photo est jugée mal recalée. */
const ECART_MAX = 7;
const MAX_PHOTOS = 140;

const distPointRect = (p, fa) => {
  // distance horizontale du point au segment de base de la façade
  const a = pointDeFace(fa.plan, 0, 0);
  const b = pointDeFace(fa.plan, fa.plan.largeur, 0);
  const vx = b[0] - a[0];
  const vz = b[2] - a[2];
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[2] - a[2]) * vz) / l2)) : 0;
  return Math.hypot(a[0] + t * vx - p[0], a[2] + t * vz - p[2]);
};
const devant = (p, fa) => {
  const c = pointDeFace(fa.plan, fa.plan.largeur / 2, 0);
  return (p[0] - c[0]) * fa.plan.normale[0] + (p[2] - c[2]) * fa.plan.normale[2] > 0.5;
};

async function telecharger(url, fichier) {
  if (existsSync(fichier)) return;
  const rep = await fetch(url, { headers: UA });
  if (!rep.ok) throw new Error(`${url} : HTTP ${rep.status}`);
  writeFileSync(fichier, Buffer.from(await rep.arrayBuffer()));
}

/** Arêtes du contour des toits (haut des murs, arêtes des toits), en morceaux d'au plus 1,5 m. */
function contourToits(retenus) {
  const segs = [];
  for (const vol of retenus)
    for (const f of vol.faces) {
      if (f.type === 'GROUNDSURFACE') continue;
      const a = f.anneau;
      for (let i = 0; i < a.length; i++) {
        const p = a[i];
        const q = a[(i + 1) % a.length];
        if (f.type === 'WALLSURFACE' && (p[1] < vol.zSol + 1 || q[1] < vol.zSol + 1)) continue; // arêtes basses
        decouperArete(p, q, 1.5, segs);
      }
    }
  return new Float64Array(segs);
}

function aretesProches(tous, c, rayon) {
  const res = [];
  for (let i = 0; i < tous.length; i += 6) {
    if (Math.abs(tous[i] - c[0]) < rayon && Math.abs(tous[i + 2] - c[2]) < rayon) for (let k = 0; k < 6; k++) res.push(tous[i + k]);
  }
  return new Float64Array(res);
}

export async function texturerParPhotos({ donnees, facades, local, relief, vueBouchee, retenus, journal }) {
  const dossierHd = join(donnees, 'panoramax', 'hd');
  mkdirSync(dossierHd, { recursive: true });
  const recherche = JSON.parse(readFileSync(join(donnees, 'panoramax', 'recherche.json'), 'utf8')).features;

  // 1. photos 360° sous licence ouverte, devant une façade sur rue et proches d'elle
  let candidates = [];
  for (const ph of recherche) {
    const pr = ph.properties ?? {};
    if (pr['pers:interior_orientation']?.field_of_view !== 360 || !LICENCES.test(pr.license ?? '')) continue;
    if (!ph.assets?.hd?.href || !/^https:\/\//.test(ph.assets.hd.href)) continue;
    const [lon, lat] = ph.geometry.coordinates;
    const [x, , z] = local(lat, lon, 0);
    const p = [x, 0, z];
    const proche = facades.some((fa) => distPointRect(p, fa) < QUARTIER.photosM && devant(p, fa));
    if (!proche) continue;
    candidates.push({
      id: ph.id,
      sequence: ph.collection,
      url: ph.assets.hd.href,
      x,
      z,
      cap: Number(pr['view:azimuth'] ?? 0),
      date: pr.datetime ?? '',
      auteur: pr['geovisio:producer'] ?? ph.providers?.find((q) => q.roles?.includes('producer'))?.name ?? 'inconnu',
      licence: pr.license,
      lien: `https://api.panoramax.xyz/#focus=pic&pic=${ph.id}`,
    });
  }
  // éclaircir : une photo tous les 3 m par séquence ; ordre stable
  candidates.sort((a, b) => a.sequence.localeCompare(b.sequence) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const gardees = [];
  for (const c of candidates) {
    if (gardees.some((g) => g.sequence === c.sequence && Math.hypot(g.x - c.x, g.z - c.z) < 3)) continue;
    gardees.push(c);
  }
  candidates = gardees.slice(0, MAX_PHOTOS);
  journal(`photos Panoramax retenues : ${candidates.length}`);

  // 2. téléchargement (cache local, jamais versionné)
  for (let i = 0; i < candidates.length; i += 4) {
    await Promise.all(candidates.slice(i, i + 4).map((c) => telecharger(c.url, join(dossierHd, `${c.id}.jpg`))));
  }
  journal('photos HD téléchargées');

  // 3. recalage sur la ligne de ciel
  const contour = contourToits(retenus);
  const recalees = [];
  // cache des poses recalées (le recalage prend ~5 s par photo) ; à effacer si la géométrie change
  const fichierPoses = join(donnees, 'panoramax', 'poses-v3.json');
  const poses = existsSync(fichierPoses) ? JSON.parse(readFileSync(fichierPoses, 'utf8')) : {};
  for (const c of candidates) {
    const fichier = join(dossierHd, `${c.id}.jpg`);
    const { data } = await sharp(fichier).resize(CIEL_L, CIEL_H, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const observe = cielObserve(data, CIEL_L, CIEL_H);
    const sol = relief.hauteur(c.x, c.z);
    const points = aretesProches(contour, [c.x, 0, c.z], 55);
    const cout = (pose) => ecartCiel(observe, cielPrevu(points, pose, CIEL_L, CIEL_H));
    // (un coût infini devient null en JSON)
    let meilleur = poses[c.id] ? { ...poses[c.id], cout: poses[c.id].cout ?? Infinity } : null;
    // plusieurs départs autour de la position GPS (la descente s'arrête sur des minimums locaux)
    if (!meilleur) for (const [dx, dz] of [
      [0, 0],
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
    ]) {
      const depart = { position: [c.x + dx, sol + 2, c.z + dz], cap: c.cap, tangage: 0, roulis: 0, sol };
      const r = recaler(depart, cout, { bornesM: 7, bornesCap: 20, bornesAngle: 10, bornesH: [0.8, 3.5] });
      if (!meilleur || r.cout < meilleur.cout) meilleur = r;
    }
    // échec : caméra très penchée (vélo, caméra 360° sur perche) — balayage grossier du tangage, du roulis
    // et du cap, puis descente depuis les trois meilleurs points
    if (meilleur.cout > ECART_MAX && !meilleur.balaye) {
      const grille = [];
      for (let tangage = -20; tangage <= 20; tangage += 5)
        for (let roulis = -20; roulis <= 20; roulis += 5)
          for (const dc of [-15, -7.5, 0, 7.5, 15]) {
            const pose = { position: [c.x, sol + 2, c.z], cap: c.cap + dc, tangage, roulis };
            grille.push({ pose, cout: cout(pose) });
          }
      grille.sort((a, b) => a.cout - b.cout);
      const origine = { position: [c.x, sol + 2, c.z], cap: c.cap, tangage: 0, roulis: 0, sol };
      for (const g of grille.slice(0, 3)) {
        const r = recaler({ ...g.pose, sol }, cout, { origine, bornesM: 7, bornesCap: 25, bornesAngle: 25, bornesH: [0.8, 3.5] });
        if (r.cout < meilleur.cout) meilleur = r;
      }
      meilleur.balaye = true;
    }
    poses[c.id] = meilleur;
    const initial = cout({ position: [c.x, sol + 2, c.z], cap: c.cap, tangage: 0, roulis: 0 });
    const ok = meilleur.cout <= ECART_MAX;
    const p = meilleur.pose;
    journal(
      `  ${c.id.slice(0, 8)} ${c.auteur} : écart de ciel ${initial.toFixed(1)} → ${meilleur.cout.toFixed(1)} px ; ` +
        `décalage ${(p.position[0] - c.x).toFixed(1)}, ${(p.position[2] - c.z).toFixed(1)} m, cap ${(p.cap - c.cap).toFixed(1)}°, ` +
        `h ${(p.position[1] - sol).toFixed(2)} m${ok ? '' : ' — écartée'}`,
    );
    if (ok) recalees.push({ ...c, pose: p, observe, cout: meilleur.cout });
  }
  writeFileSync(fichierPoses, JSON.stringify(poses));
  journal(`photos recalées : ${recalees.length} / ${candidates.length}`);

  // 4. projection sur les façades
  const accus = facades.map((fa) => ({
    somme: new Float32Array(fa.image.largeur * fa.image.hauteur * 3),
    poids: new Float32Array(fa.image.largeur * fa.image.hauteur),
  }));
  const utilisees = new Map();
  for (const ph of recalees) {
    const { data, info } = await sharp(join(dossierHd, `${ph.id}.jpg`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const L = info.width;
    const H = info.height;
    const echelleCiel = H / CIEL_H;
    const cam = ph.pose.position;
    let apport = 0;
    facades.forEach((fa, k) => {
      if (distPointRect(cam, fa) > 30 || !devant(cam, fa)) return;
      const { largeur: lp, hauteur: hp } = fa.image;
      const dens = fa.densite;
      const acc = accus[k];
      const n = fa.plan.normale;
      for (let x = 0; x < lp; x++) {
        const s = (x + 0.5) / dens;
        const base = pointDeFace(fa.plan, s, 0);
        // ligne de vue 2D (au ras du mur, un peu devant lui) : un autre bâtiment masque-t-il cette colonne ?
        if (vueBouchee([base[0] + n[0] * 0.15, base[2] + n[2] * 0.15], [cam[0], cam[2]])) continue;
        for (let y = 0; y < hp; y++) {
          const t = (hp - y - 0.5) / dens;
          const p = pointDeFace(fa.plan, s, t);
          let w = poidsVue(p, n, cam);
          if (w <= 0) continue;
          const [px, py] = anglesVersPixel(anglesCamera([p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]], ph.pose), L, H);
          // ciel observé au-dessus de ce pixel : le modèle déborde du vrai bâtiment, on n'en prend rien
          const ciel = ph.observe[Math.min(CIEL_L - 1, Math.floor((px / L) * CIEL_L))];
          if (ciel > 0 && py < (ciel + 2) * echelleCiel) continue;
          w = w * w * w; // la meilleure vue domine nettement : moins de dédoublement entre photos
          // bilinéaire (x bouclé)
          const x0 = Math.floor(px - 0.5);
          const y0 = Math.max(0, Math.min(H - 2, Math.floor(py - 0.5)));
          const fx = px - 0.5 - x0;
          const fy = Math.max(0, Math.min(1, py - 0.5 - y0));
          const xa = ((x0 % L) + L) % L;
          const xb = (xa + 1) % L;
          const i00 = 3 * (y0 * L + xa);
          const i10 = 3 * (y0 * L + xb);
          const i01 = 3 * ((y0 + 1) * L + xa);
          const i11 = 3 * ((y0 + 1) * L + xb);
          const o = y * lp + x;
          for (let ch = 0; ch < 3; ch++) {
            const v = (data[i00 + ch] * (1 - fx) + data[i10 + ch] * fx) * (1 - fy) + (data[i01 + ch] * (1 - fx) + data[i11 + ch] * fx) * fy;
            acc.somme[3 * o + ch] += v * w;
          }
          acc.poids[o] += w;
          apport++;
        }
      }
    });
    if (apport > 0) utilisees.set(ph.id, ph);
  }
  journal(`projection : ${utilisees.size} photos utilisées`);

  // 5. la photo remplace la façade procédurale partout où au moins une photo voit le texel
  facades.forEach((fa, k) => {
    const { somme, poids } = accus[k];
    const img = fa.image.data;
    let couverts = 0;
    for (let o = 0; o < poids.length; o++) {
      if (poids[o] <= 0) continue;
      couverts++;
      for (let ch = 0; ch < 3; ch++) img[3 * o + ch] = Math.round(somme[3 * o + ch] / poids[o]);
    }
    fa.couverturePhoto = couverts / poids.length;
  });
  const couvertes = facades.filter((fa) => fa.couverturePhoto > 0.5).length;
  journal(`façades couvertes à plus de 50 % par les photos : ${couvertes} / ${facades.length}`);
  return {
    attributions: [...utilisees.values()]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => ({ id: p.id, auteur: p.auteur, licence: p.licence, date: p.date.slice(0, 10), lien: p.lien })),
  };
}
