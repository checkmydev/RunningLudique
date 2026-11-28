import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer';
import { Coureur } from '../monde/coureur';
import { PARTAGE, type Modeles } from '../monde/modeles';
import type { Affichage } from '../monde/monde';
import type { PointOriente } from '../streetview/geo';
import type { EtatSeance } from '../seance/types';
import { Hud3D } from '../xr/hud3d';
import { messageErreurTuiles, texteAttributions, type Attribution } from './erreurs';
import { poseCameraPrechargement, type MesurePreparation } from './prechargement';
import { ASSET_GOOGLE_3D } from './reglages';
import { changerRepere, doitRecentrer, RepereLocal, type Vec3 } from './repere';
import {
  ajusterLevee,
  coureurVisible,
  departRayon,
  ECARTS_SONDES_SOL,
  LEVEE_SANS_SOL_M,
  lisserCap,
  poseCamera,
  rapprocher,
  rotationYDuCap,
  SolLisse,
  solLePlusBas,
  type VueVille,
} from './suivi';

const CIEL = 0x9fd8ff;
/** Brouillard léger : cache le bord des tuiles lointaines, peu détaillées. */
const BROUILLARD = { debut: 350, fin: 2600 } as const;
const LOIN_M = 4000;
/** Recherche du sol sous le coureur : quelques fois par seconde suffisent (sol lissé entre deux mesures). */
const SONDE_SOL_S = 0.25;
const ATTRIBUTIONS_S = 1;
/** Erreurs de tuiles rapprochées avant d'avertir (une tuile isolée qui échoue ne mérite pas de message). */
const ERREURS_AVANT_ALERTE = 3;
/** Vue drone : coureur agrandi et halo au sol pour le repérer de haut. */
const ECHELLE_COUREUR_DRONE = 1.5;
const HALO_DIAMETRE_M = 2.5;
const HALO_COULEUR = 0xff5a36;

/** Disque lumineux doux (dégradé radial) posé sous le coureur : non éclairé, caché par les bâtiments. */
function creerHalo(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const toile = document.createElement('canvas');
  toile.width = toile.height = 64;
  const ctx = toile.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(HALO_DIAMETRE_M, HALO_DIAMETRE_M),
    new THREE.MeshBasicMaterial({
      map: texture,
      color: HALO_COULEUR,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.12;
  halo.renderOrder = 2; // après les tuiles (opaques)
  return halo;
}

/** Réglages de chargement pour une tablette (et le Quest) : qualité un peu en dessous du défaut, mémoire bornée. */
export const REGLAGES_TUILES = {
  /** Erreur d'écran visée (px) : 16 par défaut ; plus grand = moins de détails, moins de données. */
  errorTarget: 6,
  errorTargetXR: 12,
  /** Téléchargements simultanés par serveur (25 par défaut). */
  telechargements: 20,
  /** Décodages simultanés sur le fil principal (5 par défaut). */
  decodages: 4,
  /**
   * Mémoire des tuiles gardées (en mémoire seulement) : on décharge au-delà de `maxOctets`, jusqu'à `minOctets`.
   * Marge ajoutée pour la caméra d'anticipation : la bibliothèque ne décharge jamais une tuile utilisée par
   * une caméra ; cache plein = nouvelles tuiles refusées, d'où l'arrêt temporaire de l'anticipation (voir plus bas).
   */
  minOctets: 350 * 1024 * 1024,
  maxOctets: 550 * 1024 * 1024,
  /** Résolution de la caméra d'anticipation par rapport à l'écran : détail moyen, moins de données. */
  resolutionAnticipation: 0.6,
  /** Cache plein (tuiles refusées) : anticipation coupée pendant ce temps, priorité à ce qui est à l'écran. */
  pauseAnticipationS: 5,
} as const;

/** Statistiques de chargement de la bibliothèque (présentes à l'exécution, absentes de ses types). */
interface StatsTuiles {
  queued: number;
  downloading: number;
  parsing: number;
  /** Tuiles voulues mais refusées à la dernière mise à jour, le cache étant plein. */
  refused: number;
}
const statsTuiles = (t: TilesRenderer): StatsTuiles => (t as unknown as { stats: StatsTuiles }).stats;

export interface EtatVille {
  /** Message d'erreur à montrer (jeton, quota, réseau), null si tout va bien. */
  erreur: string | null;
  /** Les tuiles sont-elles en train de se charger (aucune visible) ? */
  chargement: boolean;
  /** Ligne d'attributions des données affichées. */
  attributions: string;
}

/**
 * Scène du mode « Ville en 3D » : tuiles Google Photorealistic (via Cesium ion) + coureur animé, sur le moteur unique.
 * Repère local : x est, y haut, z sud, origine sur le trajet (recentrée tous les 2 km).
 */
export class SceneVille {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, LOIN_M);
  /** Porte le coureur et son ombre, posé au sol et tourné vers le cap. */
  private readonly porteur = new THREE.Group();
  private readonly coureur: Coureur;
  /** Sol de secours tant qu'aucune tuile n'est visible (le coureur ne flotte pas dans le vide). */
  private readonly solSecours: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  /** Le joueur en XR (première personne) : porte la caméra du casque et le panneau d'informations. */
  private readonly joueur = new THREE.Group();
  private readonly cameraXR = new THREE.PerspectiveCamera(70, 1, 0.1, LOIN_M);
  readonly hud = new Hud3D();
  private readonly raycaster = new THREE.Raycaster();
  /** Rayon coureur → caméra drone : un bâtiment entre les deux fait monter la caméra. */
  private readonly rayonVue = new THREE.Raycaster();
  private readonly halo = creerHalo();
  private leveeOcclusion = 0;
  private occulte = false;
  private tiles: TilesRenderer | null = null;
  private liberer: Array<() => void> = [];
  private repere: RepereLocal | null = null;
  private readonly sol = new SolLisse();
  private cap: number | null = null;
  private posCamera: Vec3 | null = null;
  private cibleCamera: Vec3 | null = null;
  private sondeS = 0;
  private attributionsS = ATTRIBUTIONS_S;
  private erreursTuiles = 0;
  private affichage: Affichage = 'ecran';
  private detruite = false;
  /** Caméras invisibles du préchargement de départ, posées le long du trajet (retirées à la fin de la préparation). */
  private camerasDepart: Array<{ camera: THREE.PerspectiveCamera; point: PointOriente }> = [];
  /** Caméra invisible d'anticipation, devant le coureur en course (écran seulement). */
  private readonly cameraAnticipation = new THREE.PerspectiveCamera(60, 1, 0.3, LOIN_M);
  private pointAnticipation: PointOriente | null = null;
  private anticipationBranchee = false;
  private anticipationEnPauseS = 0;
  readonly etat: EtatVille = { erreur: null, chargement: true, attributions: texteAttributions([]) };

  constructor(
    private readonly rendu: THREE.WebGLRenderer,
    modeles: Modeles | null,
    private readonly jeton: string,
    private vue: VueVille,
  ) {
    this.scene.background = new THREE.Color(CIEL);
    this.scene.fog = new THREE.Fog(CIEL, BROUILLARD.debut, BROUILLARD.fin);
    this.rendu.setClearAlpha(1);
    // les tuiles Google sont « non éclairées » ; la lumière sert au coureur
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7a7a7a, 1.3));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.4);
    soleil.position.set(30, 60, 20);
    this.scene.add(soleil);

    this.coureur = new Coureur(modeles);
    this.porteur.add(this.coureur.groupe, this.coureur.ombreAuSol);
    this.solSecours = new THREE.Mesh(
      new THREE.CircleGeometry(300, 48),
      new THREE.MeshBasicMaterial({ color: 0x8f9a8a }),
    );
    this.solSecours.rotation.x = -Math.PI / 2;
    this.solSecours.position.y = -0.05;
    this.porteur.add(this.solSecours, this.halo);
    this.liberer.push(() => this.halo.material.map?.dispose());
    this.scene.add(this.porteur);

    this.joueur.add(this.cameraXR, this.hud.objet);
    this.scene.add(this.joueur);
    // occultation : arrêt au premier impact (option reconnue par 3d-tiles-renderer) ; le sol, lui, veut
    // tous les impacts le long du rayon pour garder le plus bas (sinon on reste perché sur les arbres)
    (this.rayonVue as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true;
    this.raycaster.ray.direction.set(0, -1, 0);

    // En XR, le casque cadence les images : la bibliothèque doit planifier ses tâches sur la session.
    const debutXR = () => void this.planifierSurSession(this.rendu.xr.getSession());
    const finXR = () => void this.planifierSurSession(null);
    this.rendu.xr.addEventListener('sessionstart', debutXR);
    this.rendu.xr.addEventListener('sessionend', finXR);
    this.liberer.push(() => {
      this.rendu.xr.removeEventListener('sessionstart', debutXR);
      this.rendu.xr.removeEventListener('sessionend', finXR);
    });
    this.redimensionner();
    void this.chargerTuiles();
  }

  /** Charge la bibliothèque à la demande (les autres modes ne la téléchargent pas) et branche Cesium ion. */
  private async chargerTuiles(): Promise<void> {
    let lib: typeof import('3d-tiles-renderer');
    let plugins: typeof import('3d-tiles-renderer/plugins');
    let draco: typeof import('three/examples/jsm/loaders/DRACOLoader.js');
    try {
      [lib, plugins, draco] = await Promise.all([
        import('3d-tiles-renderer'),
        import('3d-tiles-renderer/plugins'),
        import('three/examples/jsm/loaders/DRACOLoader.js'),
      ]);
    } catch {
      this.etat.erreur = 'Ville 3D : chargement du moteur de tuiles impossible (réseau ?). La séance continue.';
      return;
    }
    if (this.detruite) return;
    const dracoLoader = new draco.DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const tiles = new lib.TilesRenderer();
    // `useRecommendedSettings: false` : on garde nos propres réglages (sinon errorTarget est imposé à 20 plus tard)
    tiles.registerPlugin(
      new plugins.CesiumIonAuthPlugin({
        apiToken: this.jeton,
        assetId: ASSET_GOOGLE_3D,
        autoRefreshToken: true,
        useRecommendedSettings: false,
      }),
    );
    tiles.registerPlugin(new plugins.GLTFExtensionsPlugin({ dracoLoader }));
    tiles.registerPlugin(new plugins.TileCompressionPlugin());
    tiles.errorTarget = this.affichage === 'ecran' ? REGLAGES_TUILES.errorTarget : REGLAGES_TUILES.errorTargetXR;
    tiles.downloadQueue.maxJobsPerOrigin = REGLAGES_TUILES.telechargements;
    tiles.parseQueue.maxJobs = REGLAGES_TUILES.decodages;
    tiles.lruCache.minBytesSize = REGLAGES_TUILES.minOctets;
    tiles.lruCache.maxBytesSize = REGLAGES_TUILES.maxOctets;
    // Le sol des tuiles Google sort parfois de leurs volumes englobants : rayon testé sur la géométrie chargée.
    tiles.accelerateRaycast = false;

    const surErreur = (e: { tile: unknown; error: unknown; url: unknown }) => {
      if (e.tile === null) {
        this.etat.erreur = messageErreurTuiles(e.error, true, String(e.url ?? ''));
      } else if (++this.erreursTuiles >= ERREURS_AVANT_ALERTE) {
        this.etat.erreur = messageErreurTuiles(e.error, false);
      }
    };
    const surChargee = () => {
      // une tuile arrive : les erreurs passées (réseau momentané) ne valent plus d'alerte
      this.erreursTuiles = 0;
      if (this.etat.erreur && !/jeton|ressource|accès refusé/.test(this.etat.erreur)) this.etat.erreur = null;
    };
    tiles.addEventListener('load-error', surErreur as never);
    tiles.addEventListener('load-model', surChargee);
    this.liberer.push(() => {
      tiles.removeEventListener('load-error', surErreur as never);
      tiles.removeEventListener('load-model', surChargee);
      tiles.dispose();
      dracoLoader.dispose();
      this.planifierSurSession(null);
    });
    this.tiles = tiles;
    this.planifierSur = (session) => lib.Scheduler.setXRSession(session as XRSession);
    if (this.rendu.xr.isPresenting) this.planifierSurSession(this.rendu.xr.getSession());
    if (this.repere) this.appliquerRepere();
    tiles.setCamera(this.cameraActive());
    tiles.setResolutionFromRenderer(this.cameraActive(), this.rendu);
    for (const c of this.camerasDepart) this.brancherCamera(c.camera, 1);
    this.scene.add(tiles.group);
  }

  /** Inscrit une caméra invisible auprès du moteur de tuiles, à `facteur` × la résolution de l'écran. */
  private brancherCamera(cam: THREE.PerspectiveCamera, facteur: number): void {
    if (!this.tiles) return;
    cam.fov = this.camera.fov;
    cam.aspect = this.camera.aspect;
    cam.updateProjectionMatrix();
    const taille = this.rendu.getDrawingBufferSize(new THREE.Vector2());
    this.tiles.setCamera(cam);
    this.tiles.setResolution(cam, Math.max(1, Math.round(taille.x * facteur)), Math.max(1, Math.round(taille.y * facteur)));
  }

  /**
   * Préchargement du départ : une caméra invisible par point (vue drone vers l'avant), qui fait charger
   * les tuiles du début du trajet avant que le coureur n'y soit. Retirées par `finirPreparation()`.
   */
  prechargerTrajet(points: readonly PointOriente[]): void {
    this.finirPreparation();
    this.camerasDepart = points.map((point) => ({ camera: new THREE.PerspectiveCamera(60, 1, 0.3, LOIN_M), point }));
    for (const c of this.camerasDepart) this.brancherCamera(c.camera, 1);
  }

  finirPreparation(): void {
    for (const c of this.camerasDepart) this.tiles?.deleteCamera(c.camera);
    this.camerasDepart = [];
  }

  /** Point du trajet que la caméra d'anticipation doit couvrir (null : pas d'anticipation). */
  definirAnticipation(point: PointOriente | null): void {
    this.pointAnticipation = point;
  }

  /** État du chargement des tuiles, pour la préparation du départ. */
  mesurePreparation(): MesurePreparation {
    const t = this.tiles;
    if (!t) return { progression: 0, enAttente: 0, racine: false, erreur: this.etat.erreur !== null };
    const { queued, downloading, parsing } = statsTuiles(t);
    return {
      progression: t.loadProgress,
      enAttente: queued + downloading + parsing,
      racine: t.root !== null,
      erreur: this.etat.erreur !== null,
    };
  }

  /** Pose une caméra invisible au-dessus d'un point du trajet (dans le repère local courant). */
  private poserCameraInvisible(cam: THREE.PerspectiveCamera, point: PointOriente): void {
    const p = this.repere!.depuisGeo(point.lat, point.lon, 0);
    // relief inconnu plus loin : on suppose le sol à la hauteur de celui du coureur
    const pose = poseCameraPrechargement({ x: p.x, y: this.sol.hauteur, z: p.z }, point.cap);
    cam.position.set(pose.position.x, pose.position.y, pose.position.z);
    cam.lookAt(pose.cible.x, pose.cible.y, pose.cible.z);
    cam.updateMatrixWorld();
  }

  /** Anticipation active à l'écran seulement, hors pause « cache plein ». */
  private majCamerasInvisibles(dt: number): void {
    if (!this.tiles || !this.repere) return;
    for (const c of this.camerasDepart) this.poserCameraInvisible(c.camera, c.point);
    this.anticipationEnPauseS = Math.max(0, this.anticipationEnPauseS - dt);
    const voulue = this.pointAnticipation !== null && this.affichage === 'ecran' && this.anticipationEnPauseS === 0;
    if (voulue && !this.anticipationBranchee) this.brancherCamera(this.cameraAnticipation, REGLAGES_TUILES.resolutionAnticipation);
    if (!voulue && this.anticipationBranchee) this.tiles.deleteCamera(this.cameraAnticipation);
    this.anticipationBranchee = voulue;
    if (voulue) this.poserCameraInvisible(this.cameraAnticipation, this.pointAnticipation!);
  }

  private planifierSur: ((session: XRSession | null) => void) | null = null;
  private planifierSurSession(session: XRSession | null): void {
    try {
      this.planifierSur?.(session);
    } catch {
      // ignoré : la bibliothèque reprend la planification de la fenêtre
    }
  }

  private cameraActive(): THREE.PerspectiveCamera {
    return this.affichage === 'ecran' ? this.camera : this.cameraXR;
  }

  /** Place les tuiles (ECEF) dans le repère local courant. */
  private appliquerRepere(): void {
    if (!this.tiles || !this.repere) return;
    const g = this.tiles.group;
    const m = new THREE.Matrix4().set(...(this.repere.matriceEcefVersLocal() as Parameters<THREE.Matrix4['set']>));
    m.decompose(g.position, g.quaternion, g.scale);
    g.updateMatrixWorld(true);
  }

  /** Change la vue caméra (drone / coureur) en cours de route. */
  definirVue(vue: VueVille): void {
    this.vue = vue;
  }

  /** Bascule entre l'écran et le casque (VR seulement : première personne). */
  definirAffichage(affichage: Affichage, _solConnu = true): void {
    const avant = this.cameraActive();
    this.affichage = affichage;
    const xr = affichage !== 'ecran';
    this.coureur.groupe.visible = !xr;
    this.coureur.ombreAuSol.visible = !xr;
    if (this.tiles) {
      this.tiles.deleteCamera(avant);
      this.tiles.setCamera(this.cameraActive());
      this.tiles.errorTarget = xr ? REGLAGES_TUILES.errorTargetXR : REGLAGES_TUILES.errorTarget;
    }
    if (!xr) requestAnimationFrame(() => this.redimensionner());
  }

  redimensionner(): void {
    const l = this.rendu.domElement.clientWidth;
    const h = this.rendu.domElement.clientHeight;
    if (l === 0 || h === 0 || this.rendu.xr.isPresenting) return;
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    this.camera.fov = l < h ? 75 : 60; // portrait : un peu plus large
    this.camera.updateProjectionMatrix();
    this.tiles?.setResolutionFromRenderer(this.camera, this.rendu);
    for (const c of this.camerasDepart) this.brancherCamera(c.camera, 1);
    if (this.anticipationBranchee) this.brancherCamera(this.cameraAnticipation, REGLAGES_TUILES.resolutionAnticipation);
  }

  /**
   * Avance d'une image : `point` = position et cap sur le trajet, `vitesseKmh` pour l'animation du coureur.
   */
  mettreAJour(point: PointOriente, vitesseKmh: number, dt: number, seance: EtatSeance): void {
    if (!this.repere) {
      this.repere = new RepereLocal(point);
      this.appliquerRepere();
    }
    let p = this.repere.depuisGeo(point.lat, point.lon, 0);
    if (doitRecentrer(p)) {
      this.recentrer(point);
      p = this.repere.depuisGeo(point.lat, point.lon, 0);
    }

    // sol sous le coureur, cherché quelques fois par seconde dans les tuiles chargées
    this.sondeS += dt;
    let sonde = false;
    if (this.sondeS >= SONDE_SOL_S) {
      this.sol.mesurer(this.sonderSol(p), this.sondeS);
      this.sondeS = 0;
      sonde = true;
    }
    const pied: Vec3 = { x: p.x, y: this.sol.hauteur, z: p.z };
    this.cap = this.cap === null ? point.cap : lisserCap(this.cap, point.cap, dt);
    const drone = this.vue === 'drone' && this.affichage === 'ecran';
    // un bâtiment entre le coureur et la caméra drone : la caméra monte en douceur (testé à la cadence du sol)
    if (sonde) this.occulte = drone && this.sol.estConnu && this.estOcculte(pied, poseCamera(pied, this.cap, 'drone').position);
    this.leveeOcclusion = ajusterLevee(this.leveeOcclusion, this.occulte, dt);

    this.porteur.position.set(pied.x, pied.y, pied.z);
    this.porteur.rotation.y = rotationYDuCap(this.cap);
    this.coureur.animer(vitesseKmh, dt);
    this.coureur.groupe.scale.setScalar(drone ? ECHELLE_COUREUR_DRONE : 1);
    // première personne (vue coureur ou casque) : la caméra est dans sa tête, on ne le montre pas
    const montrer = coureurVisible(this.vue, this.affichage);
    this.coureur.groupe.visible = montrer;
    this.coureur.ombreAuSol.visible = montrer;
    const visibles = this.tiles?.visibleTiles.size ?? 0;
    this.solSecours.visible = visibles === 0;
    this.halo.visible = drone;
    this.etat.chargement = visibles === 0;

    // caméra écran : suit en douceur ; levée tant que le sol n'est pas trouvé (on voit la ville se charger)
    // (sans tuiles — erreur, pas de moteur de tuiles — la caméra reste près du coureur et du sol de secours)
    const enAttente = !this.sol.estConnu && this.tiles !== null && this.etat.erreur === null;
    const pose = poseCamera(pied, this.cap, this.vue, (enAttente ? LEVEE_SANS_SOL_M : 0) + (drone ? this.leveeOcclusion : 0));
    const premiere = this.posCamera === null;
    this.posCamera = premiere ? pose.position : rapprocher(this.posCamera!, pose.position, dt, this.vue === 'drone' ? 0.35 : 0.12);
    this.cibleCamera = premiere ? pose.cible : rapprocher(this.cibleCamera!, pose.cible, dt, 0.25);
    this.camera.position.set(this.posCamera.x, this.posCamera.y, this.posCamera.z);
    this.camera.lookAt(this.cibleCamera.x, this.cibleCamera.y, this.cibleCamera.z);

    // casque : le joueur est le coureur (sol réel du casque = sol de la ville), tourné vers le cap
    this.joueur.position.set(pied.x, pied.y, pied.z);
    this.joueur.rotation.y = rotationYDuCap(this.cap);

    const xr = this.affichage !== 'ecran' && this.rendu.xr.isPresenting;
    this.hud.seance(seance);
    this.hud.mettreAJour(dt, xr, xr ? this.hauteurYeux() : null);

    if (this.tiles) {
      const cam = this.cameraActive();
      cam.updateMatrixWorld();
      if (xr) this.resolutionXR(cam);
      this.majCamerasInvisibles(dt);
      this.tiles.update();
      // cache plein : des tuiles voulues ont été refusées — on coupe l'anticipation un moment
      if (statsTuiles(this.tiles).refused > 0 && this.anticipationBranchee) this.anticipationEnPauseS = REGLAGES_TUILES.pauseAnticipationS;
    }
    this.attributionsS += dt;
    if (this.attributionsS >= ATTRIBUTIONS_S && this.tiles) {
      this.attributionsS = 0;
      this.etat.attributions = texteAttributions(this.tiles.getAttributions([]) as Attribution[]);
    }
  }

  /** Résolution d'un œil du casque (l'erreur d'écran des tuiles en dépend). */
  private resolutionXR(cam: THREE.Camera): void {
    const couche = this.rendu.xr.getSession()?.renderState.baseLayer;
    if (couche && this.tiles) this.tiles.setResolution(cam, couche.framebufferWidth / 2, couche.framebufferHeight);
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

  /** Hauteur du sol sous `p` dans les tuiles chargées, ou null (pas encore de tuile à cet endroit). */
  private sonderSol(p: Vec3): number | null {
    if (!this.tiles || !this.tiles.root) return null;
    const depart = departRayon(this.sol);
    this.raycaster.far = depart - this.sol.hauteur + 1000;
    const impacts: number[][] = [];
    try {
      for (const e of ECARTS_SONDES_SOL) {
        this.raycaster.ray.origin.set(p.x + e.x, depart, p.z + e.z);
        const touches: THREE.Intersection[] = [];
        // le groupe des tuiles délègue au moteur de tuiles (tuiles actives seulement)
        this.raycaster.intersectObject(this.tiles.group, false, touches);
        impacts.push(touches.map((t) => t.point.y));
      }
    } catch {
      return null;
    }
    return solLePlusBas(impacts);
  }

  /** Un bâtiment (tuile chargée) coupe-t-il la ligne entre le haut du coureur et la caméra ? */
  private estOcculte(pied: Vec3, camera: Vec3): boolean {
    if (!this.tiles || !this.tiles.root) return false;
    const origine = new THREE.Vector3(pied.x, pied.y + 2, pied.z);
    const vers = new THREE.Vector3(camera.x, camera.y, camera.z).sub(origine);
    const longueur = vers.length();
    if (longueur < 1) return false;
    this.rayonVue.set(origine, vers.divideScalar(longueur));
    this.rayonVue.far = longueur - 0.5;
    const touches: THREE.Intersection[] = [];
    try {
      this.rayonVue.intersectObject(this.tiles.group, false, touches);
    } catch {
      return false;
    }
    return touches.length > 0;
  }

  /** Nouvelle origine sous le coureur : les tuiles, la caméra et le sol lissé sont ré-exprimés dans ce repère. */
  private recentrer(point: PointOriente): void {
    const ancien = this.repere!;
    const nouveau = new RepereLocal(point);
    const pied = ancien.depuisGeo(point.lat, point.lon, 0);
    pied.y = this.sol.hauteur;
    this.sol.decaler(changerRepere(pied, ancien, nouveau).y - pied.y);
    if (this.posCamera) this.posCamera = changerRepere(this.posCamera, ancien, nouveau);
    if (this.cibleCamera) this.cibleCamera = changerRepere(this.cibleCamera, ancien, nouveau);
    this.repere = nouveau;
    this.appliquerRepere();
  }

  afficher(): void {
    this.rendu.render(this.scene, this.rendu.xr.isPresenting ? this.cameraXR : this.camera);
  }

  detruire(): void {
    this.detruite = true;
    this.liberer.forEach((f) => f());
    this.liberer = [];
    this.tiles = null;
    this.coureur.detruire();
    this.hud.detruire();
    this.porteur.traverse((o) => {
      // géométries et matériaux des modèles chargés : partagés avec les prochaines courses
      if (!(o instanceof THREE.Mesh) || o.userData[PARTAGE]) return;
      o.geometry.dispose();
      const materiaux: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      materiaux.forEach((m) => m.dispose());
    });
    this.scene.clear();
    this.rendu.renderLists.dispose();
  }
}
