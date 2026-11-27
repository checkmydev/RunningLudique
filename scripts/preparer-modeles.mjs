// Prépare les modèles 3D du jeu à partir des packs CC0 de Quaternius (dossier modeles-source/, non versionné).
// Écrit des .glb compressés (EXT_meshopt_compression) dans public/modeles/ : ce sont eux qui sont versionnés.
// Usage : npm run modeles
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join as joindre } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, join, meshopt, mergeDocuments, prune, resample, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const SOURCE = 'modeles-source';
const SORTIE = 'public/modeles';
const UAL = `${SOURCE}/ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`;
const KIT = `${SOURCE}/platformer/Platformer Game Kit - Dec 2021`;

/** Animations du mannequin conservées (les autres sont supprimées). */
const ANIMS_COUREUR = [
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Hit_Chest',
  'Spell_Simple_Shoot',
];
const ANIMS_CREATURE = ['Idle', 'Walk', 'Bite_Front', 'HitRecieve'];

/** Objets statiques regroupés dans un seul fichier : nom du nœud racine → fichier source. */
const OBJETS = {
  piece: `${KIT}/Powerups and Pickups/glTF/Coin.gltf`,
  caisse: `${KIT}/Cubes/glTF/Cube_Crate.gltf`,
  barriere: `${KIT}/Level and Mechanics/glTF/Fence_Middle.gltf`,
  rocher: `${KIT}/Nature/glTF/Rock_2.gltf`,
  projectile: `${KIT}/Level and Mechanics/glTF/Bomb.gltf`,
};
const DECOR = {
  arbre: `${KIT}/Nature/glTF/Tree.gltf`,
  arbreFruits: `${KIT}/Nature/glTF/Tree_Fruit.gltf`,
  buisson: `${KIT}/Nature/glTF/Bush.gltf`,
  buissonFruits: `${KIT}/Nature/glTF/Bush_Fruit.gltf`,
  caillou: `${KIT}/Nature/glTF/Rock_1.gltf`,
  plante: `${KIT}/Level and Mechanics/glTF/Plant_Large.gltf`,
  herbe: `${KIT}/Nature/glTF/Grass_2.gltf`,
};
const CREATURES = {
  monstre: `${KIT}/Enemies/glTF/Enemy.gltf`,
  crabe: `${KIT}/Enemies/glTF/Crab.gltf`,
  crane: `${KIT}/Enemies/glTF/Skull.gltf`,
};

/** Tenue du coureur, choisie selon l'os qui pèse le plus sur chaque sommet (couleurs sRGB). */
const PEAU = 0xf1c27d;
const TENUE = [
  [/^(Head|neck_01)$/, PEAU],
  [/^(spine_0[123]|clavicle_.|upperarm_.)$/, 0xff5a36], // maillot
  [/^(pelvis|root|thigh_.)$/, 0x1b2a4a], // short
  [/^(calf_.)$/, PEAU],
  [/^(foot_.|ball_.|ball_leaf_.)$/, 0xf5f7fa], // chaussures
  [/./, PEAU], // avant-bras, mains, doigts
];
const SEMELLE = 0x2ec4b6;

const manquants = [UAL, ...Object.values(OBJETS), ...Object.values(DECOR), ...Object.values(CREATURES)].filter(
  (f) => !existsSync(f),
);
if (manquants.length) {
  console.error(`Fichiers sources introuvables :
${manquants.map((f) => `  - ${f}`).join('\n')}

Télécharge les deux packs gratuits (CC0) de Quaternius et décompresse-les dans ${SOURCE}/ :
  - Universal Animation Library (Standard) → ${SOURCE}/ual/
      (doit contenir « Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb »)
  - Platformer Game Kit → ${SOURCE}/platformer/
      (doit contenir « Platformer Game Kit - Dec 2021/ » avec ses dossiers glTF)
Sites : https://quaternius.com (ou sa page itch.io).`);
  process.exit(1);
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const lineaire = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rvbLineaire = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => lineaire(v / 255));

/** Retire les coordonnées de texture (aucun de ces modèles n'a de texture). */
function retirerUV(doc) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives())
      for (const sem of prim.listSemantics()) if (sem.startsWith('TEXCOORD_')) prim.setAttribute(sem, null);
}

function garderAnimations(doc, noms) {
  const presentes = doc.getRoot().listAnimations();
  for (const a of presentes) if (!noms.includes(a.getName())) a.dispose();
  const manquantes = noms.filter((n) => !presentes.some((a) => a.getName() === n));
  if (manquantes.length) throw new Error(`Animations introuvables : ${manquantes.join(', ')}`);
}

/** Peint la tenue du coureur dans un attribut COLOR_0 (matériaux en blanc pour laisser parler les couleurs). */
function peindreCoureur(doc) {
  const joints = doc.getRoot().listSkins()[0].listJoints().map((j) => j.getName());
  const couleurOs = joints.map((nom) => rvbLineaire(TENUE.find(([re]) => re.test(nom))[1]));
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const J = prim.getAttribute('JOINTS_0');
      const W = prim.getAttribute('WEIGHTS_0');
      const P = prim.getAttribute('POSITION');
      const n = P.getCount();
      const couleurs = new Float32Array(n * 3);
      const j = [0, 0, 0, 0];
      const w = [0, 0, 0, 0];
      const p = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        J.getElement(i, j);
        W.getElement(i, w);
        P.getElement(i, p);
        let best = 0;
        for (let k = 1; k < 4; k++) if (w[k] > w[best]) best = k;
        const nomOs = joints[j[best]];
        // Semelle colorée : bas du pied (repère de liaison du mannequin, Y vers le haut, au sol en 0).
        const c = /^(foot_.|ball_.)/.test(nomOs) && p[1] < 0.035 ? rvbLineaire(SEMELLE) : couleurOs[j[best]];
        couleurs.set(c, i * 3);
      }
      const acc = doc.createAccessor().setType('VEC3').setArray(couleurs).setBuffer(doc.getRoot().listBuffers()[0]);
      prim.setAttribute('COLOR_0', acc);
      const mat = prim.getMaterial();
      if (mat) mat.setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.75).setMetallicFactor(0);
    }
  }
}

/** Fusionne plusieurs fichiers dans un seul document, chaque modèle sous un nœud racine nommé. */
async function regrouper(sources) {
  const doc = new Document();
  const scene = doc.createScene('Scene');
  for (const [nom, fichier] of Object.entries(sources)) {
    const src = await io.read(fichier);
    const map = mergeDocuments(doc, src);
    const racine = doc.createNode(nom);
    for (const s of src.getRoot().listScenes()) {
      const copie = map.get(s);
      for (const enfant of copie.listChildren()) racine.addChild(enfant);
      copie.dispose();
    }
    scene.addChild(racine);
  }
  doc.getRoot().setDefaultScene(scene);
  return doc;
}

async function ecrire(doc, nom, { simplifier = 0 } = {}) {
  retirerUV(doc);
  const etapes = [unpartition(), dedup(), prune(), resample(), weld()];
  if (simplifier) etapes.push(simplify({ simplifier: MeshoptSimplifier, ratio: simplifier, error: 0.002 }));
  etapes.push(join({ keepNamed: true }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await doc.transform(...etapes);
  const chemin = joindre(SORTIE, nom);
  await io.write(chemin, doc);
  return chemin;
}

function triangles(doc) {
  let t = 0;
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  return t;
}

mkdirSync(SORTIE, { recursive: true });
const ecrits = [];

const coureur = await io.read(UAL);
garderAnimations(coureur, ANIMS_COUREUR);
peindreCoureur(coureur);
ecrits.push([await ecrire(coureur, 'coureur.glb'), triangles(coureur)]);

for (const [nom, fichier] of Object.entries(CREATURES)) {
  const doc = await io.read(fichier);
  garderAnimations(doc, nom === 'monstre' ? [...ANIMS_CREATURE, 'Death'] : ANIMS_CREATURE);
  ecrits.push([await ecrire(doc, `${nom}.glb`), triangles(doc)]);
}

const objets = await regrouper(OBJETS);
ecrits.push([await ecrire(objets, 'objets.glb'), triangles(objets)]);

const decor = await regrouper(DECOR);
ecrits.push([await ecrire(decor, 'decor.glb', { simplifier: 0.5 }), triangles(decor)]);

writeFileSync(
  joindre(SORTIE, 'LICENCE.txt'),
  `Modèles 3D de Running Ludique

Quaternius — Universal Animation Library, Platformer Game Kit — CC0 1.0
https://quaternius.com — https://creativecommons.org/publicdomain/zero/1.0/

Fichiers dérivés (animations triées, couleurs du coureur, compression meshopt) produits par scripts/preparer-modeles.mjs.
`,
);

let total = 0;
for (const [chemin, tris] of ecrits) {
  const octets = statSync(chemin).size;
  total += octets;
  console.log(`${chemin.padEnd(32)} ${(octets / 1024).toFixed(0).padStart(6)} Ko  ${String(tris).padStart(6)} triangles`);
}
console.log(`${'Total'.padEnd(32)} ${(total / 1024).toFixed(0).padStart(6)} Ko`);
