import * as THREE from 'three';
import { Coureur } from './coureur';
import { Decor } from './decor';
import { PARTAGE, type Modeles } from './modeles';
import { Hud3D } from '../xr/hud3d';
import { amortir, leveeSaut, type Amorti } from '../xr/rig';

/** Où la course est vue : écran de la tablette, casque en VR complète ou en passthrough. */
export type Affichage = 'ecran' | 'vr' | 'passthrough';

/** Hauteur des yeux supposée quand le casque ne connaît pas le sol (espace « local »). */
const YEUX_SANS_SOL_M = 1.6;
const CIEL = 0x9fd8ff;

const FOV_BASE = 60;
const FOV_MAX = 85;
const FOV_HORIZONTAL_MIN = 60;

/** La scène d'une course. Le moteur de rendu (unique, voir `rendu.ts`) lui est prêté : elle ne le détruit pas. */
export class Monde {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  private readonly coureur: Coureur;
  private readonly decor: Decor;
  /** Le joueur en XR (première personne) : porte la caméra du casque et les manettes. */
  private readonly joueur = new THREE.Group();
  private readonly cameraXR = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  private readonly manettes: THREE.Object3D[] = [];
  private readonly reperesManettes: THREE.Object3D[] = [];
  private readonly glissement: Amorti = { valeur: 0, vitesse: 0 };
  private cibleJoueur = { x: 0, y: 0 };
  private decalageY = 0;
  private affichage: Affichage = 'ecran';
  /** Panneau d'informations visible dans le casque (le HUD DOM reste pour la tablette). */
  readonly hud = new Hud3D();

  /** `modeles` : modèles 3D préchargés, ou null pour les formes simples. */
  constructor(
    private readonly rendu: THREE.WebGLRenderer,
    readonly modeles: Modeles | null = null,
  ) {
    this.coureur = new Coureur(modeles);
    this.decor = new Decor(Math.random, modeles);
    this.placerCamera(0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8f3c, 1.2));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.5);
    soleil.position.set(5, 10, 4);
    this.scene.add(soleil, this.decor.groupe, this.coureur.ombreAuSol, this.coureur.groupe);
    this.joueur.add(this.cameraXR, this.hud.objet);
    this.ajouterManettes();
    this.scene.add(this.joueur);
    this.definirAffichage('ecran');
    this.redimensionner();
  }

  /** Les manettes suivent le joueur ; un petit rayon et une bille les montrent (pas de modèle à télécharger). */
  private ajouterManettes(): void {
    const geoRayon = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.3)]);
    const matRayon = new THREE.LineBasicMaterial({ color: 0xffd166 });
    const geoBille = new THREE.SphereGeometry(0.015, 8, 6);
    const matBille = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (const i of [0, 1]) {
      const manette = this.rendu.xr.getController(i); // objet du moteur, réutilisé d'une course à l'autre
      const repere = new THREE.Group();
      repere.add(new THREE.Line(geoRayon, matRayon), new THREE.Mesh(geoBille, matBille));
      manette.add(repere);
      this.joueur.add(manette);
      this.manettes.push(manette);
      this.reperesManettes.push(repere);
    }
  }

  /** Bascule entre l'écran et le casque. `solConnu` : faux si le casque n'a pas d'origine au sol. */
  definirAffichage(affichage: Affichage, solConnu = true): void {
    this.affichage = affichage;
    const xr = affichage !== 'ecran';
    this.coureur.groupe.visible = !xr; // première personne : on est le coureur
    this.decalageY = xr && !solConnu ? YEUX_SANS_SOL_M : 0;
    // Passthrough : la pièce réelle sert de fond (ni ciel, ni brouillard, ni grand sol).
    const passthrough = affichage === 'passthrough';
    this.scene.background = passthrough ? null : new THREE.Color(CIEL);
    this.scene.fog = passthrough ? null : new THREE.Fog(CIEL, 30, 90);
    this.rendu.setClearAlpha(passthrough ? 0 : 1);
    this.decor.definirPassthrough(passthrough);
    // En sortie de session, le moteur reprend sa taille d'écran juste après : on recalcule à l'image suivante.
    if (!xr) requestAnimationFrame(() => this.redimensionner());
  }

  /** Position latérale du joueur dans le casque, null à l'écran. */
  positionJoueurXR(): number | null {
    return this.affichage === 'ecran' ? null : this.joueur.position.x;
  }

  get affichageCourant(): Affichage {
    return this.affichage;
  }

  redimensionner(): void {
    const l = this.rendu.domElement.clientWidth;
    const h = this.rendu.domElement.clientHeight;
    if (l === 0 || h === 0 || this.rendu.xr.isPresenting) return; // en XR, la taille est celle du casque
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
    amortir(this.glissement, this.cibleJoueur.x, dt);
    this.joueur.position.set(this.glissement.valeur, this.cibleJoueur.y + this.decalageY, 0);
    const xr = this.affichage !== 'ecran' && this.rendu.xr.isPresenting;
    this.hud.mettreAJour(dt, xr, xr ? this.hauteurYeux() : null);
  }

  /** Hauteur des yeux dans le repère du joueur (espace de référence XR), null sans pose du casque. */
  private hauteurYeux(): number | null {
    const image = this.rendu.xr.getFrame();
    const repere = this.rendu.xr.getReferenceSpace();
    if (!image || !repere) return null;
    try {
      return image.getViewerPose(repere)?.transform.position.y ?? null;
    } catch {
      return null; // image périmée (hors de la boucle XR)
    }
  }

  /** Ajoute un objet 3D à la scène (vues des modes de jeu). */
  ajouter(objet: THREE.Object3D): void {
    this.scene.add(objet);
  }

  /**
   * Place le coureur (x : position latérale, y : hauteur de saut ; phaseSaut : avancement du saut 0 → 1, null au sol).
   * `xCouloir` : centre du couloir visé, que le joueur en XR rejoint en glissant doucement.
   */
  positionnerCoureur(x: number, y: number, phaseSaut: number | null = null, xCouloir = x): void {
    this.coureur.groupe.position.set(x, y, 0);
    this.coureur.definirSaut(phaseSaut);
    this.placerCamera(x);
    this.cibleJoueur = { x: xCouloir, y: leveeSaut(phaseSaut) };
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
    this.rendu.render(this.scene, this.rendu.xr.isPresenting ? this.cameraXR : this.camera);
  }

  /** Libère les objets propres à cette course ; le moteur et les modèles partagés restent pour la suivante. */
  detruire(): void {
    this.coureur.detruire();
    this.hud.detruire();
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose(); // tampon des instances, propre à cette course
      // Les géométries et matériaux des modèles chargés servent aux prochaines courses : on les garde.
      if (!(o instanceof THREE.Mesh) || o.userData[PARTAGE]) return;
      o.geometry.dispose();
      const materiaux: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      materiaux.forEach((m) => m.dispose());
    });
    // Les manettes appartiennent au moteur : on leur retire nos repères (rayon compris) et on les détache.
    this.manettes.forEach((m, i) => {
      const rayon = this.reperesManettes[i].children.find((o): o is THREE.Line => o instanceof THREE.Line);
      rayon?.geometry.dispose();
      (rayon?.material as THREE.Material | undefined)?.dispose();
      m.remove(this.reperesManettes[i]);
      m.removeFromParent();
    });
    this.scene.clear();
    this.rendu.renderLists.dispose(); // les listes de rendu ne doivent plus retenir les objets de cette scène
  }
}
