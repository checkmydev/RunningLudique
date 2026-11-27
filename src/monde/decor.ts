import * as THREE from 'three';

const LONGUEUR = 100;
const Z_MAX = 10;

function creerArbre(alea: () => number): THREE.Group {
  const arbre = new THREE.Group();
  const tronc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.2, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, flatShading: true, roughness: 1 }),
  );
  tronc.position.y = 0.5;
  const hauteur = 1.5 + alea() * 1.5;
  const feuillage = new THREE.Mesh(
    new THREE.ConeGeometry(0.8 + alea() * 0.4, hauteur, 6),
    new THREE.MeshStandardMaterial({ color: alea() < 0.5 ? 0x2e8b57 : 0x3cb371, flatShading: true, roughness: 1 }),
  );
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
      new THREE.PlaneGeometry(3, 200),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 1 }),
    );
    chemin.rotation.x = -Math.PI / 2;
    chemin.position.y = 0.01;
    this.groupe.add(sol, chemin);

    const matDalle = new THREE.MeshStandardMaterial({ color: 0xf3e2c3, roughness: 1 });
    for (let z = Z_MAX; z > Z_MAX - LONGUEUR; z -= 4) {
      const dalle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 1.2), matDalle);
      dalle.position.set(0, 0.02, z);
      this.ajouterMobile(dalle);
    }
    for (let i = 0; i < 50; i++) {
      const arbre = creerArbre(alea);
      const cote = alea() < 0.5 ? -1 : 1;
      arbre.position.set(cote * (3 + alea() * 15), 0, Z_MAX - alea() * (LONGUEUR - 1));
      this.ajouterMobile(arbre);
    }
  }

  private ajouterMobile(o: THREE.Object3D): void {
    this.mobiles.push(o);
    this.groupe.add(o);
  }

  /** Fait défiler le décor vers le coureur de `metres`. */
  avancer(metres: number): void {
    for (const o of this.mobiles) {
      o.position.z += metres;
      while (o.position.z > Z_MAX) o.position.z -= LONGUEUR;
    }
  }

  positionsZ(): number[] {
    return this.mobiles.map((o) => o.position.z);
  }
}
