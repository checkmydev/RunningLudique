import * as THREE from 'three';
import { Coureur } from './coureur';
import { Decor } from './decor';

export class Monde {
  private readonly rendu: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  private readonly coureur = new Coureur();
  private readonly decor = new Decor();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.rendu = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x9fd8ff);
    this.scene.fog = new THREE.Fog(0x9fd8ff, 30, 90);
    this.camera.position.set(0, 3.2, 6);
    this.camera.lookAt(0, 1, -4);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8f3c, 1.2));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.5);
    soleil.position.set(5, 10, 4);
    this.scene.add(soleil, this.decor.groupe, this.coureur.groupe);
    this.redimensionner();
  }

  redimensionner(): void {
    const l = this.canvas.clientWidth;
    const h = Math.max(1, this.canvas.clientHeight);
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    this.camera.updateProjectionMatrix();
  }

  mettreAJour(vitesseKmh: number, dt: number): void {
    this.decor.avancer((vitesseKmh / 3.6) * dt);
    this.coureur.animer(vitesseKmh, dt);
  }

  afficher(): void {
    this.rendu.render(this.scene, this.camera);
  }

  detruire(): void {
    this.rendu.dispose();
  }
}
