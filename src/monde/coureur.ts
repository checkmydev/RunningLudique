import * as THREE from 'three';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });

function membre(longueur: number, couleur: number): THREE.Group {
  const pivot = new THREE.Group();
  const segment = new THREE.Mesh(new THREE.BoxGeometry(0.18, longueur, 0.18), mat(couleur));
  segment.position.y = -longueur / 2;
  pivot.add(segment);
  return pivot;
}

export class Coureur {
  readonly groupe = new THREE.Group();
  private readonly corps = new THREE.Group();
  private readonly brasG = membre(0.6, 0xffc48a);
  private readonly brasD = membre(0.6, 0xffc48a);
  private readonly jambeG = membre(0.8, 0x1b2a4a);
  private readonly jambeD = membre(0.8, 0x1b2a4a);
  private phase = 0;

  constructor() {
    const torse = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.3), mat(0xff5a36));
    torse.position.y = 1.25;
    const tete = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), mat(0xffc48a));
    tete.position.y = 1.85;
    this.brasG.position.set(-0.36, 1.55, 0);
    this.brasD.position.set(0.36, 1.55, 0);
    this.jambeG.position.set(-0.14, 0.9, 0);
    this.jambeD.position.set(0.14, 0.9, 0);
    this.corps.add(torse, tete, this.brasG, this.brasD, this.jambeG, this.jambeD);
    this.groupe.add(this.corps);
  }

  animer(vitesseKmh: number, dt: number): void {
    if (vitesseKmh > 0) {
      this.phase += dt * (6 + vitesseKmh * 0.6);
      const amplitude = Math.min(0.9, 0.2 + vitesseKmh * 0.05);
      const s = Math.sin(this.phase) * amplitude;
      this.jambeG.rotation.x = s;
      this.jambeD.rotation.x = -s;
      this.brasG.rotation.x = -s;
      this.brasD.rotation.x = s;
      this.corps.position.y = Math.abs(Math.sin(this.phase)) * 0.08;
    } else {
      const k = Math.pow(0.85, dt * 60);
      for (const m of [this.jambeG, this.jambeD, this.brasG, this.brasD]) m.rotation.x *= k;
      this.corps.position.y *= k;
    }
  }
}
