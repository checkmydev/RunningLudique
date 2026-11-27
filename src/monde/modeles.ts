import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as clonerSquelette } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { normaliser, type Cible } from './echelle';

/** Un modèle prêt à cloner : posé au sol, centré, à la bonne taille. */
export interface Modele {
  readonly gabarit: THREE.Object3D;
  readonly clips: THREE.AnimationClip[];
}

export interface Modeles {
  coureur: Modele;
  piece: Modele;
  caisse: Modele;
  barriere: Modele;
  rocher: Modele;
  projectile: Modele;
  creatures: Modele[];
  boss: Modele;
  /** Éléments du décor, du plus grand au plus petit. */
  decor: Record<'arbre' | 'arbreFruits' | 'buisson' | 'buissonFruits' | 'caillou' | 'plante' | 'herbe', Modele>;
}

/** Marque des ressources partagées par tous les clones : Monde.detruire() ne doit pas les libérer. */
export const PARTAGE = 'ressourcePartagee';

const CIBLES = {
  coureur: { hauteur: 1.8 },
  piece: { taille: 0.6 },
  caisse: { taille: 0.8 },
  barriere: { largeur: 1.3, hauteur: 0.6 },
  rocher: { taille: 1 },
  projectile: { taille: 0.6 },
  creature: { taille: 1 },
  boss: { hauteur: 3 },
  arbre: { hauteur: 4.5 },
  buisson: { hauteur: 1 },
  caillou: { taille: 0.7 },
  plante: { hauteur: 0.9 },
  herbe: { hauteur: 0.35 },
} satisfies Record<string, Cible>;

/** Enveloppe `objet` dans un groupe qui le pose au sol, centré, à la taille voulue. */
export function gabarit(objet: THREE.Object3D, cible: Cible, nom = objet.name): THREE.Group {
  objet.updateMatrixWorld(true);
  const n = normaliser(new THREE.Box3().setFromObject(objet), cible);
  objet.scale.multiply(new THREE.Vector3(n.echelle.x, n.echelle.y, n.echelle.z));
  objet.position.multiply(new THREE.Vector3(n.echelle.x, n.echelle.y, n.echelle.z));
  objet.position.add(new THREE.Vector3(n.decalage.x, n.decalage.y, n.decalage.z));
  const g = new THREE.Group();
  g.name = nom;
  g.add(objet);
  g.traverse((o) => {
    o.userData[PARTAGE] = true;
    // Les maillages animés sortent de leur boîte de liaison : on ne les élimine pas hors champ.
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
  });
  return g;
}

/** Copie indépendante d'un modèle (squelette compris) ; géométries et matériaux restent partagés. */
export function cloner(m: Modele): THREE.Object3D {
  return clonerSquelette(m.gabarit);
}

/** Libère les squelettes d'un clone (texture des os) ; géométries et matériaux partagés sont conservés. */
export function libererSquelettes(racine: THREE.Object3D): void {
  racine.traverse((o) => {
    const s = o as THREE.SkinnedMesh;
    if (s.isSkinnedMesh) s.skeleton.dispose();
  });
}

const chemin = (fichier: string) => `${import.meta.env.BASE_URL}modeles/${fichier}`;

async function charger(): Promise<Modeles> {
  const chargeur = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const lire = (f: string) => chargeur.loadAsync(chemin(f));
  const [coureur, monstre, crabe, crane, objets, decor] = await Promise.all(
    ['coureur.glb', 'monstre.glb', 'crabe.glb', 'crane.glb', 'objets.glb', 'decor.glb'].map(lire),
  );
  const anime = (gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }, cible: Cible): Modele => ({
    gabarit: gabarit(gltf.scene, cible),
    clips: gltf.animations,
  });
  const partie = (racine: THREE.Object3D, nom: string, cible: Cible): Modele => {
    const o = racine.getObjectByName(nom);
    if (!o) throw new Error(`Modèle absent : ${nom}`);
    o.removeFromParent();
    o.position.set(0, 0, 0);
    return { gabarit: gabarit(o, cible), clips: [] };
  };
  const boss = anime({ scene: clonerSquelette(monstre.scene), animations: monstre.animations }, CIBLES.boss);
  return {
    coureur: anime(coureur, CIBLES.coureur),
    piece: partie(objets.scene, 'piece', CIBLES.piece),
    caisse: partie(objets.scene, 'caisse', CIBLES.caisse),
    barriere: partie(objets.scene, 'barriere', CIBLES.barriere),
    rocher: partie(objets.scene, 'rocher', CIBLES.rocher),
    projectile: partie(objets.scene, 'projectile', CIBLES.projectile),
    creatures: [anime(monstre, CIBLES.creature), anime(crabe, CIBLES.creature), anime(crane, CIBLES.creature)],
    boss,
    decor: {
      arbre: partie(decor.scene, 'arbre', CIBLES.arbre),
      arbreFruits: partie(decor.scene, 'arbreFruits', CIBLES.arbre),
      buisson: partie(decor.scene, 'buisson', CIBLES.buisson),
      buissonFruits: partie(decor.scene, 'buissonFruits', CIBLES.buisson),
      caillou: partie(decor.scene, 'caillou', CIBLES.caillou),
      plante: partie(decor.scene, 'plante', CIBLES.plante),
      herbe: partie(decor.scene, 'herbe', CIBLES.herbe),
    },
  };
}

let enCours: Promise<Modeles | null> | null = null;

/** `?modeles=0` dans l'adresse : formes simples uniquement (tests e2e déterministes, appareils faibles). */
export function modelesDesactives(recherche = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(recherche).get('modeles') === '0';
}

/**
 * Charge une seule fois tous les modèles. Renvoie null en cas d'échec (hors ligne, fichier abîmé…) :
 * le jeu garde alors ses formes simples.
 */
export function chargerModeles(delaiMaxMs = 20_000): Promise<Modeles | null> {
  if (modelesDesactives()) return Promise.resolve(null);
  if (enCours) return enCours;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  enCours = Promise.race([
    charger(),
    new Promise<never>((_, refuser) => {
      minuteur = setTimeout(() => refuser(new Error('délai dépassé')), delaiMaxMs);
    }),
  ]).then(
    (m) => {
      clearTimeout(minuteur);
      return m;
    },
    (e: unknown) => {
      clearTimeout(minuteur);
      console.warn('Modèles 3D indisponibles, formes simples utilisées :', e);
      enCours = null; // un prochain essai pourra réussir (retour du réseau)
      return null;
    },
  );
  return enCours;
}

interface OptionsJeu {
  fondu?: number;
  boucle?: boolean;
  vitesse?: number;
  debut?: number;
  /** Relance l'animation depuis `debut` même si elle est déjà en cours. */
  forcer?: boolean;
}

/** Petit chef d'orchestre des clips d'un modèle : fondus enchaînés, gestes ponctuels, nettoyage. */
export class Animateur {
  readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private courante: THREE.AnimationAction | null = null;
  private retour: { nom: string; restantS: number } | null = null;

  constructor(
    private readonly racine: THREE.Object3D,
    private readonly clips: THREE.AnimationClip[],
  ) {
    this.mixer = new THREE.AnimationMixer(racine);
  }

  action(nom: string): THREE.AnimationAction | null {
    let a = this.actions.get(nom);
    if (!a) {
      const clip = this.clips.find((c) => c.name === nom);
      if (!clip) return null;
      a = this.mixer.clipAction(clip);
      this.actions.set(nom, a);
    }
    return a;
  }

  /** Passe en fondu à `nom` (ne fait rien si c'est déjà l'animation courante). */
  jouer(nom: string, { fondu = 0.2, boucle = true, vitesse = 1, debut = 0, forcer = false }: OptionsJeu = {}): void {
    const a = this.action(nom);
    if (!a) return;
    a.timeScale = vitesse;
    if (a === this.courante) {
      if (forcer) {
        a.reset();
        a.time = debut;
        a.play();
      }
      return;
    }
    a.reset();
    a.time = debut;
    a.setLoop(boucle ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !boucle;
    a.play();
    if (this.courante) this.courante.crossFadeTo(a, fondu, false);
    else a.fadeIn(fondu);
    this.courante = a;
  }

  /** Joue `nom` une fois puis revient en fondu à `ensuite`. */
  ponctuel(nom: string, ensuite: string, vitesse = 1): void {
    const a = this.action(nom);
    if (!a) return;
    this.jouer(nom, { boucle: false, vitesse, fondu: 0.1, forcer: true });
    this.retour = { nom: ensuite, restantS: a.getClip().duration / vitesse - 0.1 };
  }

  mettreAJour(dt: number): void {
    if (this.retour) {
      this.retour.restantS -= dt;
      if (this.retour.restantS <= 0) {
        const { nom } = this.retour;
        this.retour = null;
        this.jouer(nom, { fondu: 0.25 });
      }
    }
    this.mixer.update(dt);
  }

  detruire(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.racine);
    libererSquelettes(this.racine);
    this.actions.clear();
    this.courante = null;
    this.retour = null;
  }
}
