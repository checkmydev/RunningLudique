// Étape 1 du pipeline « Quartier HD » : téléchargement des données sources ouvertes (rien de Google).
//   - UrbIS 3D (bâtiments LOD2, Paradigm / Région de Bruxelles-Capitale, CC0) : dalle(s) SHP couvrant l'emprise
//   - UrbIS Ortho (orthophoto la plus récente, CC0) : WMS, pour les toits
//   - OpenStreetMap (Overpass, ODbL) : rues, revêtements, arbres, lampadaires
//   - Panoramax (métadonnées des photos, CC-BY-SA surtout) : les images HD sont téléchargées à l'étape 2
//   - OSRM (géométrie du trajet, données OSM)
// Usage : node scripts/quartier-hd/telecharger.mjs <dossier-donnees> [--rafraichir]
// Les fichiers déjà présents ne sont pas retéléchargés (pipeline reproductible), sauf avec --rafraichir.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUARTIER } from './config.mjs';
import { lambertVersWgs84 } from './lib/geo.mjs';

const [dossier, option] = process.argv.slice(2);
if (!dossier) throw new Error('Usage : node telecharger.mjs <dossier-donnees> [--rafraichir]');
const rafraichir = option === '--rafraichir';
const UA = { 'user-agent': 'running-ludique-quartier-hd/0.1 (prototype)' };
const ATOM = 'https://urbisdownload.datastore.brussels/atomfeed/e9ec2aa4-cffd-11ee-bccc-00090ffe0001-en.xml';
const WMS = 'https://geoservices-urbis.irisnet.be/geoserver/urbisgrid/wms';

async function obtenir(url, fichier, init = {}) {
  if (existsSync(fichier) && !rafraichir) return readFileSync(fichier);
  const rep = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) } });
  if (!rep.ok) throw new Error(`${url} : HTTP ${rep.status}`);
  const buf = Buffer.from(await rep.arrayBuffer());
  writeFileSync(fichier, buf);
  console.log(`  ${fichier} (${(buf.length / 1024).toFixed(0)} Ko)`);
  return buf;
}
const sous = (...p) => {
  const d = join(dossier, ...p);
  mkdirSync(d, { recursive: true });
  return d;
};

const { emprise: E } = QUARTIER;
const coins = [lambertVersWgs84(E.xmin, E.ymin), lambertVersWgs84(E.xmax, E.ymax), lambertVersWgs84(E.xmin, E.ymax), lambertVersWgs84(E.xmax, E.ymin)];
const bbox = {
  s: Math.min(...coins.map((c) => c.lat)),
  n: Math.max(...coins.map((c) => c.lat)),
  o: Math.min(...coins.map((c) => c.lon)),
  e: Math.max(...coins.map((c) => c.lon)),
};

console.log('Trajet (OSRM)…');
const { depart: a, arrivee: b } = QUARTIER;
await obtenir(
  `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`,
  join(sous('osrm'), 'route.json'),
);

console.log('UrbIS 3D…');
const atom = (await obtenir(ATOM, join(sous('urbis'), 'atom.xml'))).toString('utf8');
const dalles = new Set();
for (let x = Math.floor(E.xmin / 1000); x <= Math.floor(E.xmax / 1000); x++)
  for (let y = Math.floor(E.ymin / 1000); y <= Math.floor(E.ymax / 1000); y++) dalles.add(`${x}${y}`);
for (const dalle of dalles) {
  const liens = [...atom.matchAll(new RegExp(String.raw`https://urbisdownload\.datastore\.brussels/[^"]*_SHP_${dalle}_(\d{8})\.zip`, 'g'))];
  if (!liens.length) throw new Error(`dalle UrbIS ${dalle} absente du flux Atom`);
  const [url] = liens.sort((p, q) => p[1].localeCompare(q[1])).at(-1); // version la plus récente
  const zip = join(sous('urbis'), `shp_${dalle}.zip`);
  await obtenir(url, zip);
  const cible = sous('urbis', `shp_${dalle}`);
  if (!readdirSync(cible).length) {
    // Windows : le tar.exe système (bsdtar) lit les .zip ; ailleurs, unzip
    if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', cible]);
    else execFileSync('unzip', ['-o', '-q', zip, '-d', cible]);
  }
}

console.log('UrbIS Ortho (WMS)…');
const RES_ORTHO = 0.1; // m par pixel
const largeur = Math.round((E.xmax - E.xmin) / RES_ORTHO);
const hauteur = Math.round((E.ymax - E.ymin) / RES_ORTHO);
await obtenir(
  `${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=Ortho&styles=&crs=EPSG:31370` +
    `&bbox=${E.xmin},${E.ymin},${E.xmax},${E.ymax}&width=${largeur}&height=${hauteur}&format=image/jpeg`,
  join(sous('ortho'), 'ortho.jpg'),
);
writeFileSync(join(sous('ortho'), 'ortho.json'), JSON.stringify({ emprise: E, resolutionM: RES_ORTHO, largeur, hauteur, couche: 'Ortho' }));

console.log('OpenStreetMap (Overpass)…');
const bb = `${bbox.s},${bbox.o},${bbox.n},${bbox.e}`;
const requete = `[out:json][timeout:90];(
  way["highway"](${bb});
  way["area:highway"](${bb});
  relation["highway"]["type"="multipolygon"](${bb});
  node["natural"="tree"](${bb});
  node["highway"="street_lamp"](${bb});
  node["man_made"="street_lamp"](${bb});
  node["barrier"="bollard"](${bb});
);out tags geom;`;
// serveur principal souvent saturé : on essaie aussi un miroir
for (const serveur of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
  try {
    await obtenir(serveur, join(sous('osm'), 'osm.json'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(requete)}`,
    });
    break;
  } catch (e) {
    console.warn(`  ${e.message}`);
    if (serveur.includes('coffee')) throw e;
  }
}

console.log('Panoramax (métadonnées)…');
const fichierPhotos = join(sous('panoramax'), 'recherche.json');
if (!existsSync(fichierPhotos) || rafraichir) {
  const toutes = [];
  let url = `https://api.panoramax.xyz/api/search?bbox=${bbox.o},${bbox.s},${bbox.e},${bbox.n}&limit=1000`;
  for (let page = 0; url && page < 20; page++) {
    const rep = await fetch(url, { headers: UA });
    if (!rep.ok) throw new Error(`Panoramax : HTTP ${rep.status}`);
    const json = await rep.json();
    toutes.push(...(json.features ?? []));
    url = (json.links ?? []).find((l) => l.rel === 'next')?.href ?? null;
  }
  writeFileSync(fichierPhotos, JSON.stringify({ type: 'FeatureCollection', features: toutes }));
  console.log(`  ${toutes.length} photos`);
}
console.log('Téléchargement terminé.');
