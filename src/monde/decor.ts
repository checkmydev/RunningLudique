import * as THREE from 'three';
import { PARTAGE, type Modele, type Modeles } from './modeles';

const LONGUEUR = 100;
const Z_MAX = 10;
const NB_ELEMENTS = 50;

const GEO_TRONC = new THREE.CylinderGeometry(0.15, 0.2, 1, 5);
const MAT_TRONC = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, flatShading: true, roughness: 1 });
const GEO_FEUILLAGE = new THREE.ConeGeometry(1, 1, 6);
const MATS_FEUILLAGE = [0x2e8b57, 0x3cb371].map(
  (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }),
);
const GEO_DALLE = new THREE.BoxGeometry(0.3, 0.02, 1.2);
/** En passthrough, seuls les éléments à moins de cette distance du chemin restent (quelques arbres en bordure). */
const ECART_MAX_PASSTHROUGH = 7;
const OPACITE_CHEMIN_PASSTHROUGH = 0.55;
const MATRICE_NULLE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Un morceau d'élément de décor : une géométrie, un matériau et sa place dans l'élément. */
interface Piece {
  geometrie: THREE.BufferGeometry;
  materiau: THREE.Material;
  local: THREE.Matrix4;
}

/** Une sorte d'élément (arbre, rocher…), dessinée en un seul appel par morceau grâce à l'instanciation. */
interface Sorte {
  pieces: Piece[];
  /** Distance au chemin (min, étendue) et variation de taille uniforme (min, étendue). */
  ecart: [number, number];
  taille: [number, number];
  poids: number;
  /** Place propre à chaque élément de chaque morceau (sinon : `local` du morceau, taille uniforme). */
  varier?: (alea: () => number) => THREE.Matrix4[];
}

function piecesDuModele(m: Modele): Piece[] {
  const pieces: Piece[] = [];
  const racine = m.gabarit;
  racine.updateMatrixWorld(true);
  const inverse = racine.matrixWorld.clone().invert();
  racine.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const materiau of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
      pieces.push({ geometrie: mesh.geometry, materiau, local: inverse.clone().multiply(mesh.matrixWorld) });
  });
  return pieces;
}

/** Arbres en cônes (modèles indisponibles) : seul le feuillage varie, le tronc garde sa taille. */
function sortesSimples(): Sorte[] {
  const tronc = { geometrie: GEO_TRONC, materiau: MAT_TRONC, local: new THREE.Matrix4().makeTranslation(0, 0.5, 0) };
  return [0, 1].map((i) => ({
    pieces: [tronc, { geometrie: GEO_FEUILLAGE, materiau: MATS_FEUILLAGE[i], local: new THREE.Matrix4() }],
    ecart: [3.5, 15],
    taille: [1, 0],
    poids: 1,
    varier: (alea) => {
      const hauteur = 1.5 + alea() * 1.5;
      const rayon = 0.8 + alea() * 0.4;
      const feuillage = new THREE.Matrix4()
        .makeTranslation(0, 1 + hauteur / 2, 0)
        .multiply(new THREE.Matrix4().makeScale(rayon, hauteur, rayon));
      return [tronc.local, feuillage];
    },
  }));
}

function sortesModeles(d: Modeles['decor']): Sorte[] {
  const s = (m: Modele, ecart: [number, number], taille: [number, number], poids: number): Sorte => ({
    pieces: piecesDuModele(m),
    ecart,
    taille,
    poids,
  });
  return [
    s(d.arbre, [5, 14], [0.7, 0.6], 12),
    s(d.arbreFruits, [5, 14], [0.7, 0.5], 6),
    s(d.buisson, [3.4, 6], [0.8, 0.6], 8),
    s(d.buissonFruits, [3.4, 6], [0.8, 0.6], 4),
    s(d.caillou, [3.2, 8], [0.6, 1], 6),
    s(d.plante, [3, 5], [0.7, 0.6], 7),
    s(d.herbe, [2.8, 6], [0.8, 0.8], 7),
  ];
}

interface Element {
  repere: THREE.Object3D;
  /** Faux pour les dalles du chemin, toujours visibles. */
  masquable: boolean;
  maillages: THREE.InstancedMesh[];
  locaux: THREE.Matrix4[];
  index: number;
}

export class Decor {
  readonly groupe = new THREE.Group();
  readonly sol: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly chemin: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private passthrough = false;
  /** Repères de position de tout ce qui défile (dalles et éléments). */
  private readonly mobiles: THREE.Object3D[] = [];
  private readonly elements: Element[] = [];
  private readonly maillages: THREE.InstancedMesh[] = [];
  private readonly matrice = new THREE.Matrix4();

  constructor(alea: () => number = Math.random, modeles: Modeles | null = null) {
    const sol = (this.sol = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0x7cc957, roughness: 1 }),
    ));
    sol.rotation.x = -Math.PI / 2;

    const chemin = (this.chemin = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 200),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 1 }),
    ));
    chemin.rotation.x = -Math.PI / 2;
    chemin.position.y = 0.01;
    this.groupe.add(sol, chemin);

    const dalles: THREE.Object3D[] = [];
    for (let z = Z_MAX; z > Z_MAX - LONGUEUR; z -= 4) {
      for (const x of [-0.75, 0.75]) {
        const dalle = new THREE.Object3D();
        dalle.position.set(x, 0.02, z);
        dalles.push(dalle);
      }
    }
    const matDalle = new THREE.MeshStandardMaterial({ color: 0xf3e2c3, roughness: 1 });
    const sorteDalle: Sorte = {
      pieces: [{ geometrie: GEO_DALLE, materiau: matDalle, local: new THREE.Matrix4() }],
      ecart: [0, 0],
      taille: [1, 0],
      poids: 0,
    };
    this.ajouterSorte(sorteDalle, dalles.map((repere) => ({ repere, locaux: [sorteDalle.pieces[0].local] })), false, false);

    const sortes = modeles ? sortesModeles(modeles.decor) : sortesSimples();
    const poidsTotal = sortes.reduce((t, s) => t + s.poids, 0);
    const parSorte = sortes.map(() => [] as Array<{ repere: THREE.Object3D; locaux: THREE.Matrix4[] }>);
    for (let i = 0; i < NB_ELEMENTS; i++) {
      let tirage = alea() * poidsTotal;
      let k = 0;
      while (k < sortes.length - 1 && tirage >= sortes[k].poids) tirage -= sortes[k++].poids;
      const sorte = sortes[k];
      const cote = alea() < 0.5 ? -1 : 1;
      const repere = new THREE.Object3D();
      repere.position.set(cote * (sorte.ecart[0] + alea() * sorte.ecart[1]), 0, Z_MAX - alea() * (LONGUEUR - 1));
      repere.rotation.y = alea() * Math.PI * 2;
      repere.scale.setScalar(sorte.taille[0] + alea() * sorte.taille[1]);
      const locaux = sorte.varier ? sorte.varier(alea) : sorte.pieces.map((p) => p.local);
      parSorte[k].push({ repere, locaux });
    }
    sortes.forEach((s, k) => this.ajouterSorte(s, parSorte[k], modeles !== null, true));
    this.mettreAJourInstances();
  }

  private ajouterSorte(
    sorte: Sorte,
    elements: Array<{ repere: THREE.Object3D; locaux: THREE.Matrix4[] }>,
    partage: boolean,
    masquable: boolean,
  ): void {
    if (elements.length === 0) return;
    const maillages = sorte.pieces.map((p) => {
      const m = new THREE.InstancedMesh(p.geometrie, p.materiau, elements.length);
      m.frustumCulled = false; // les instances couvrent toute la bande de décor
      if (partage) m.userData[PARTAGE] = true;
      this.groupe.add(m);
      this.maillages.push(m);
      return m;
    });
    elements.forEach(({ repere, locaux }, index) => {
      this.mobiles.push(repere);
      this.elements.push({ repere, masquable, maillages, locaux, index });
    });
  }

  private mettreAJourInstances(): void {
    for (let i = 0; i < this.elements.length; i++) {
      const e = this.elements[i];
      e.repere.updateMatrix();
      const masque = this.passthrough && e.masquable && Math.abs(e.repere.position.x) > ECART_MAX_PASSTHROUGH;
      for (let j = 0; j < e.locaux.length; j++) {
        const m = masque ? MATRICE_NULLE : this.matrice.multiplyMatrices(e.repere.matrix, e.locaux[j]);
        e.maillages[j].setMatrixAt(e.index, m);
      }
    }
    for (let i = 0; i < this.maillages.length; i++) this.maillages[i].instanceMatrix.needsUpdate = true;
  }

  /** Passthrough : la pièce réelle remplace le sol ; chemin translucide, seuls les éléments proches restent. */
  definirPassthrough(actif: boolean): void {
    this.passthrough = actif;
    this.sol.visible = !actif;
    const m = this.chemin.material;
    m.transparent = actif;
    m.opacity = actif ? OPACITE_CHEMIN_PASSTHROUGH : 1;
    m.depthWrite = !actif;
    m.needsUpdate = true;
    this.mettreAJourInstances();
  }

  /** Fait défiler le décor vers le coureur de `metres`. */
  avancer(metres: number): void {
    if (!Number.isFinite(metres)) return;
    for (let i = 0; i < this.mobiles.length; i++) {
      const o = this.mobiles[i];
      o.position.z += metres;
      while (o.position.z > Z_MAX) o.position.z -= LONGUEUR;
    }
    this.mettreAJourInstances();
  }

  positionsZ(): number[] {
    return this.mobiles.map((o) => o.position.z);
  }
}
