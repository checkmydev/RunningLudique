import * as THREE from 'three';

const LONGUEUR = 100;
const Z_MAX = 10;

const GEO_TRONC = new THREE.CylinderGeometry(0.15, 0.2, 1, 5);
const MAT_TRONC = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, flatShading: true, roughness: 1 });
const GEO_FEUILLAGE = new THREE.ConeGeometry(1, 1, 6);
const MATS_FEUILLAGE = [0x2e8b57, 0x3cb371].map(
  (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }),
);
const GEO_DALLE = new THREE.BoxGeometry(0.3, 0.02, 1.2);

function creerArbre(alea: () => number): THREE.Group {
  const arbre = new THREE.Group();
  const tronc = new THREE.Mesh(GEO_TRONC, MAT_TRONC);
  tronc.position.y = 0.5;
  const hauteur = 1.5 + alea() * 1.5;
  const rayon = 0.8 + alea() * 0.4;
  const feuillage = new THREE.Mesh(GEO_FEUILLAGE, MATS_FEUILLAGE[alea() < 0.5 ? 0 : 1]);
  feuillage.scale.set(rayon, hauteur, rayon);
  feuillage.position.y = 1 + hauteur / 2;
  arbre.add(tronc, feuillage);
  return arbre;
}

export class Decor {
  readonly groupe = new THREE.Group();
  private readonly mobiles: THREE.Object3D[] = [];

  constructor(alea: () => number = Math.random) {
    const sol = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0x7cc957, roughness: 1 }),
    );
    sol.rotation.x = -Math.PI / 2;

    const chemin = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 200),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 1 }),
    );
    chemin.rotation.x = -Math.PI / 2;
    chemin.position.y = 0.01;
    this.groupe.add(sol, chemin);

    const matDalle = new THREE.MeshStandardMaterial({ color: 0xf3e2c3, roughness: 1 });
    for (let z = Z_MAX; z > Z_MAX - LONGUEUR; z -= 4) {
      for (const x of [-0.75, 0.75]) {
        const dalle = new THREE.Mesh(GEO_DALLE, matDalle);
        dalle.position.set(x, 0.02, z);
        this.ajouterMobile(dalle);
      }
    }
    for (let i = 0; i < 50; i++) {
      const arbre = creerArbre(alea);
      const cote = alea() < 0.5 ? -1 : 1;
      arbre.position.set(cote * (3.5 + alea() * 15), 0, Z_MAX - alea() * (LONGUEUR - 1));
      this.ajouterMobile(arbre);
    }
  }

  private ajouterMobile(o: THREE.Object3D): void {
    this.mobiles.push(o);
    this.groupe.add(o);
  }

  /** Fait défiler le décor vers le coureur de `metres`. */
  avancer(metres: number): void {
    if (!Number.isFinite(metres)) return;
    for (const o of this.mobiles) {
      o.position.z += metres;
      while (o.position.z > Z_MAX) o.position.z -= LONGUEUR;
    }
  }

  positionsZ(): number[] {
    return this.mobiles.map((o) => o.position.z);
  }
}
