import * as THREE from 'three';
import { Coureur } from './coureur';
import { Decor } from './decor';
import { PARTAGE, type Modeles } from './modeles';

/** Vrai si le navigateur sait créer un contexte WebGL (le contexte d'essai est aussitôt rendu). */
export function webglDisponible(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

const FOV_BASE = 60;
const FOV_MAX = 85;
const FOV_HORIZONTAL_MIN = 60;

export class Monde {
  private readonly rendu: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  private readonly coureur: Coureur;
  private readonly decor: Decor;

  /** `modeles` : modèles 3D préchargés, ou null pour les formes simples. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly modeles: Modeles | null = null,
  ) {
    this.coureur = new Coureur(modeles);
    this.decor = new Decor(Math.random, modeles);
    this.rendu = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.scene.background = new THREE.Color(0x9fd8ff);
    this.scene.fog = new THREE.Fog(0x9fd8ff, 30, 90);
    this.placerCamera(0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8f3c, 1.2));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.5);
    soleil.position.set(5, 10, 4);
    this.scene.add(soleil, this.decor.groupe, this.coureur.ombreAuSol, this.coureur.groupe);
    this.redimensionner();
  }

  redimensionner(): void {
    const l = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (l === 0 || h === 0) return;
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    // FOV vertical de base 60° ; en portrait on élargit pour que les 3 couloirs tiennent en largeur.
    const demiHorizontale = Math.tan(((FOV_HORIZONTAL_MIN * Math.PI) / 180) / 2);
    const fovPortrait = (2 * Math.atan(demiHorizontale / this.camera.aspect) * 180) / Math.PI;
    this.camera.fov = Math.min(FOV_MAX, Math.max(FOV_BASE, fovPortrait));
    this.camera.updateProjectionMatrix();
  }

  mettreAJour(vitesseKmh: number, dt: number): void {
    this.decor.avancer((vitesseKmh / 3.6) * dt);
    this.coureur.animer(vitesseKmh, dt);
  }

  /** Ajoute un objet 3D à la scène (vues des modes de jeu). */
  ajouter(objet: THREE.Object3D): void {
    this.scene.add(objet);
  }

  /** Place le coureur (x : couloir, y : hauteur de saut ; phaseSaut : avancement du saut 0 → 1, null au sol). */
  positionnerCoureur(x: number, y: number, phaseSaut: number | null = null): void {
    this.coureur.groupe.position.set(x, y, 0);
    this.coureur.definirSaut(phaseSaut);
    this.placerCamera(x);
  }

  /** Gestes ponctuels du coureur, déclenchés par le mode de jeu. */
  signalerCoureur(geste: 'touche' | 'tir'): void {
    if (geste === 'touche') this.coureur.encaisser();
    else this.coureur.tirer();
  }

  /** La caméra, haute et inclinée, suit le coureur à moitié pour que son couloir reste visible devant lui. */
  private placerCamera(x: number): void {
    this.camera.position.set(x * 0.5, 4.5, 7);
    this.camera.lookAt(x * 0.5, 0, -12);
  }

  afficher(): void {
    this.rendu.render(this.scene, this.camera);
  }

  /**
   * Un rendu par course (repris dans le plan Quest/WebXR, qui gardera un seul WebGLRenderer pour toute l'appli).
   * En attendant, les géométries et matériaux partagés des modèles gardent un écouteur « dispose » vers chaque
   * rendu passé : ces rendus restent référencés, même après forceContextLoss.
   */
  detruire(): void {
    this.coureur.detruire();
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose(); // tampon des instances, propre à cette course
      // Les géométries et matériaux des modèles chargés servent aux prochaines courses : on les garde.
      if (!(o instanceof THREE.Mesh) || o.userData[PARTAGE]) return;
      o.geometry.dispose();
      const materiaux: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      materiaux.forEach((m) => m.dispose());
    });
    this.rendu.dispose();
    this.rendu.forceContextLoss();
  }
}
