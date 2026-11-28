import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Coureur } from '../monde/coureur';
import { PARTAGE, type Modeles } from '../monde/modeles';
import type { Affichage } from '../monde/monde';
import type { EtatSeance } from '../seance/types';
import { creerHalo, ECHELLE_COUREUR_DRONE } from '../ville3d/halo';
import {
  ajusterLevee,
  coureurVisible,
  lisserCap,
  poseCamera,
  rapprocher,
  rotationYDuCap,
  type VueVille,
} from '../ville3d/suivi';
import type { Vec3 } from '../ville3d/repere';
import { Hud3D } from '../xr/hud3d';
import type { DescriptionQuartier, PositionBoucle } from './description';
import { materiauSol } from './sol';

const CIEL_HAUT = '#5f97d6';
const CIEL_HORIZON = '#d6e4ee';
const BROUILLARD = { debut: 90, fin: 420 } as const;
const LOIN_M = 1500;
/** Occultation de la caméra drone par un bâtiment : testée quelques fois par seconde. */
const OCCULTATION_S = 0.25;

/** Ciel en dégradé (texture équirectangulaire calculée une fois) : bleu au zénith, clair à l'horizon. */
function texturerCiel(): THREE.Texture {
  const toile = document.createElement('canvas');
  toile.width = 4;
  toile.height = 256;
  const ctx = toile.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, CIEL_HAUT);
    g.addColorStop(0.47, CIEL_HORIZON);
    g.addColorStop(0.5, CIEL_HORIZON);
    g.addColorStop(1, '#9aa3a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
  }
  const t = new THREE.CanvasTexture(toile);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Arbres simples (tronc + houppier) et bornes, en instances. */
function creerMobilier(d: DescriptionQuartier): THREE.Object3D[] {
  const objets: THREE.Object3D[] = [];
  const m = new THREE.Matrix4();
  if (d.arbres.length) {
    const tronc = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.14, 0.2, 3.2, 8).translate(0, 1.6, 0),
      new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 1 }),
      d.arbres.length,
    );
    const houppier = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(2.2, 1).scale(1, 1.15, 1).translate(0, 4.6, 0),
      new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1, flatShading: true }),
      d.arbres.length,
    );
    d.arbres.forEach(([x, y, z], i) => {
      m.makeTranslation(x, y, z);
      tronc.setMatrixAt(i, m);
      houppier.setMatrixAt(i, m);
    });
    objets.push(tronc, houppier);
  }
  if (d.bornes.length) {
    const bornes = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.9, 10).translate(0, 0.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6, metalness: 0.3 }),
      d.bornes.length,
    );
    d.bornes.forEach(([x, y, z], i) => bornes.setMatrixAt(i, m.makeTranslation(x, y, z)));
    objets.push(bornes);
  }
  if (d.lampadaires.length) {
    const lampes = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.1, 4.5, 8).translate(0, 2.25, 0),
      new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.5, metalness: 0.4 }),
      d.lampadaires.length,
    );
    d.lampadaires.forEach(([x, y, z], i) => lampes.setMatrixAt(i, m.makeTranslation(x, y, z)));
    objets.push(lampes);
  }
  return objets;
}

/**
 * Scène du mode « Quartier HD (démo) » : le quartier pré-construit (un .glb), le ciel, le coureur animé
 * et la caméra drone / première personne de la Ville en 3D. Aucun service extérieur, aucun jeton.
 */
export class SceneQuartier {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.2, LOIN_M);
  private readonly porteur = new THREE.Group();
  private readonly coureur: Coureur;
  private readonly halo = creerHalo();
  private readonly joueur = new THREE.Group();
  private readonly cameraXR = new THREE.PerspectiveCamera(70, 1, 0.1, LOIN_M);
  readonly hud = new Hud3D();
  private readonly rayonVue = new THREE.Raycaster();
  /** Maillages des bâtiments (occultation de la caméra drone). */
  private batiments: THREE.Object3D[] = [];
  private quartier: THREE.Object3D | null = null;
  private textures: THREE.Texture[] = [];
  private cap: number | null = null;
  private posCamera: Vec3 | null = null;
  private cibleCamera: Vec3 | null = null;
  private levee = 0;
  private occulte = false;
  private occultationS = 0;
  private affichage: Affichage = 'ecran';
  private detruite = false;
  /** Le quartier est chargé et affiché. */
  pret = false;
  erreur: string | null = null;

  constructor(
    private readonly rendu: THREE.WebGLRenderer,
    modeles: Modeles | null,
    private readonly description: DescriptionQuartier,
    private vue: VueVille,
    urlGlb: string,
    urlDetails: (revetement: string) => string,
  ) {
    const ciel = texturerCiel();
    this.textures.push(ciel);
    this.scene.background = ciel;
    this.scene.fog = new THREE.Fog(CIEL_HORIZON, BROUILLARD.debut, BROUILLARD.fin);
    this.rendu.setClearAlpha(1);
    this.scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x8a8174, 1.9));
    const soleil = new THREE.DirectionalLight(0xfff4e0, 1.1);
    soleil.position.set(-40, 70, 30); // sud-ouest, l'après-midi
    this.scene.add(soleil);

    this.coureur = new Coureur(modeles);
    this.porteur.add(this.coureur.groupe, this.coureur.ombreAuSol, this.halo);
    this.scene.add(this.porteur);
    this.joueur.add(this.cameraXR, this.hud.objet);
    this.scene.add(this.joueur);
    for (const o of creerMobilier(description)) this.scene.add(o);
    this.redimensionner();
    void this.charger(urlGlb, urlDetails);
  }

  private async charger(urlGlb: string, urlDetails: (revetement: string) => string): Promise<void> {
    try {
      const chargeur = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const chargeurTex = new THREE.TextureLoader();
      const [gltf, ...details] = await Promise.all([
        chargeur.loadAsync(urlGlb),
        ...this.description.sol.revetements.map((r) => chargeurTex.loadAsync(urlDetails(r))),
      ]);
      if (this.detruite) {
        details.forEach((t) => t.dispose());
        return;
      }
      this.textures.push(...details);
      const racine = gltf.scene;
      const anisotropie = Math.min(8, this.rendu.capabilities.getMaxAnisotropy());
      racine.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mat = o.material as THREE.MeshStandardMaterial;
        if (o.name === 'sol' && mat.map) {
          o.material = materiauSol(mat.map, details, this.description);
          mat.dispose();
          return;
        }
        if (mat.map) mat.map.anisotropy = anisotropie;
        this.batiments.push(o);
      });
      racine.updateMatrixWorld(true);
      this.scene.add(racine);
      this.quartier = racine;
      this.pret = true;
    } catch (e) {
      console.error('Quartier HD : chargement impossible', e);
      if (!this.detruite) this.erreur = `Quartier HD : le modèle du quartier n’a pas pu être chargé (${(e as Error).message}). La séance continue.`;
    }
  }

  definirVue(vue: VueVille): void {
    this.vue = vue;
  }

  definirAffichage(affichage: Affichage): void {
    this.affichage = affichage;
    if (affichage === 'ecran') requestAnimationFrame(() => this.redimensionner());
  }

  redimensionner(): void {
    const l = this.rendu.domElement.clientWidth;
    const h = this.rendu.domElement.clientHeight;
    if (l === 0 || h === 0 || this.rendu.xr.isPresenting) return;
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    this.camera.fov = l < h ? 75 : 60;
    this.camera.updateProjectionMatrix();
  }

  mettreAJour(position: PositionBoucle, vitesseKmh: number, dt: number, seance: EtatSeance, teleporte: boolean): void {
    const pied = position.pied;
    this.cap = this.cap === null || teleporte ? position.cap : lisserCap(this.cap, position.cap, dt);
    const drone = this.vue === 'drone' && this.affichage === 'ecran';
    this.occultationS += dt;
    if (this.occultationS >= OCCULTATION_S) {
      this.occultationS = 0;
      this.occulte = drone && this.estOcculte(pied, poseCamera(pied, this.cap, 'drone').position);
    }
    this.levee = ajusterLevee(this.levee, this.occulte, dt);

    this.porteur.position.set(pied.x, pied.y, pied.z);
    this.porteur.rotation.y = rotationYDuCap(this.cap);
    this.coureur.animer(vitesseKmh, dt);
    this.coureur.groupe.scale.setScalar(drone ? ECHELLE_COUREUR_DRONE : 1);
    const montrer = coureurVisible(this.vue, this.affichage);
    this.coureur.groupe.visible = montrer;
    this.coureur.ombreAuSol.visible = montrer;
    this.halo.visible = drone;

    const pose = poseCamera(pied, this.cap, this.vue, drone ? this.levee : 0);
    // retour au début de la boucle : la caméra saute avec le coureur au lieu de traverser le quartier
    const saut = this.posCamera === null || teleporte;
    this.posCamera = saut ? pose.position : rapprocher(this.posCamera!, pose.position, dt, this.vue === 'drone' ? 0.35 : 0.12);
    this.cibleCamera = saut ? pose.cible : rapprocher(this.cibleCamera!, pose.cible, dt, 0.25);
    this.camera.position.set(this.posCamera.x, this.posCamera.y, this.posCamera.z);
    this.camera.lookAt(this.cibleCamera.x, this.cibleCamera.y, this.cibleCamera.z);

    this.joueur.position.set(pied.x, pied.y, pied.z);
    this.joueur.rotation.y = rotationYDuCap(this.cap);
    const xr = this.affichage !== 'ecran' && this.rendu.xr.isPresenting;
    this.hud.seance(seance);
    this.hud.mettreAJour(dt, xr, xr ? this.hauteurYeux() : null);
  }

  private hauteurYeux(): number | null {
    const image = this.rendu.xr.getFrame();
    const repere = this.rendu.xr.getReferenceSpace();
    if (!image || !repere) return null;
    try {
      return image.getViewerPose(repere)?.transform.position.y ?? null;
    } catch {
      return null;
    }
  }

  /** Un bâtiment coupe-t-il la ligne entre le haut du coureur et la caméra drone ? */
  private estOcculte(pied: Vec3, camera: Vec3): boolean {
    if (!this.batiments.length) return false;
    const origine = new THREE.Vector3(pied.x, pied.y + 2, pied.z);
    const vers = new THREE.Vector3(camera.x, camera.y, camera.z).sub(origine);
    const longueur = vers.length();
    if (longueur < 1) return false;
    this.rayonVue.set(origine, vers.divideScalar(longueur));
    this.rayonVue.far = longueur - 0.5;
    return this.rayonVue.intersectObjects(this.batiments, false).length > 0;
  }

  afficher(): void {
    this.rendu.render(this.scene, this.rendu.xr.isPresenting ? this.cameraXR : this.camera);
  }

  /** Pour les tests de bout en bout : nombre de maillages du quartier chargés. */
  get maillages(): number {
    let n = 0;
    this.quartier?.traverse((o) => {
      if (o instanceof THREE.Mesh) n++;
    });
    return n;
  }

  detruire(): void {
    this.detruite = true;
    this.coureur.detruire();
    this.hud.detruire();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData[PARTAGE]) return;
      o.geometry.dispose();
      const materiaux: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materiaux) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      }
    });
    this.textures.forEach((t) => t.dispose());
    this.scene.clear();
    this.rendu.renderLists.dispose();
  }
}
