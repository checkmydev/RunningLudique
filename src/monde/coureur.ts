import * as THREE from 'three';
import { choisirAnimation, CLIPS_COUREUR, reactionChoc, type NomAnimation } from './choix-animation';
import { Animateur, cloner, type Modeles } from './modeles';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });

function membre(longueur: number, couleur: number): THREE.Group {
  const pivot = new THREE.Group();
  const segment = new THREE.Mesh(new THREE.BoxGeometry(0.18, longueur, 0.18), mat(couleur));
  segment.position.y = -longueur / 2;
  pivot.add(segment);
  return pivot;
}

/** Coureur en formes simples (modèles 3D indisponibles). */
class CoureurSimple {
  readonly corps = new THREE.Group();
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

/** Os du haut du corps : le geste de tir s'y ajoute sans casser la foulée. */
const HAUT_DU_CORPS = /^(spine_0[23]|neck_01|Head|clavicle_|upperarm_|lowerarm_|hand_|index_|middle_|pinky_|ring_|thumb_)/;

/**
 * Le coureur : mannequin animé si les modèles sont chargés, formes simples sinon.
 * Il ne connaît aucune règle de jeu : le mode lui indique la phase de saut et les chocs.
 */
export class Coureur {
  readonly groupe = new THREE.Group();
  private readonly simple: CoureurSimple | null = null;
  private readonly animateur: Animateur | null = null;
  private readonly tir: THREE.AnimationAction | null = null;
  private readonly chocHaut: THREE.AnimationAction | null = null;
  private relancerChoc = false;
  private readonly ombre: THREE.Mesh;
  private phaseSaut: number | null = null;
  private depuisAtterrissageS = Infinity;
  private depuisToucheS = Infinity;
  private courante: NomAnimation | undefined;

  constructor(modeles: Modeles | null = null) {
    if (modeles) {
      const corps = cloner(modeles.coureur);
      corps.rotation.y = Math.PI; // le mannequin regarde +Z ; il doit courir vers -Z, dos à la caméra
      this.groupe.add(corps);
      this.animateur = new Animateur(corps, modeles.coureur.clips);
      this.tir = this.coucheHautDuCorps(modeles, 'Spell_Simple_Shoot');
      this.chocHaut = this.coucheHautDuCorps(modeles, CLIPS_COUREUR.touche);
    } else {
      this.simple = new CoureurSimple();
      this.groupe.add(this.simple.corps);
    }
    this.ombre = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.ombre.rotation.x = -Math.PI / 2;
    this.ombre.position.y = 0.03;
  }

  /** Geste ponctuel limité au haut du corps, ajouté par-dessus l'animation en cours. */
  private coucheHautDuCorps(modeles: Modeles, nomClip: string): THREE.AnimationAction | null {
    const clip = modeles.coureur.clips.find((c) => c.name === nomClip);
    if (!clip || !this.animateur) return null;
    const hautSeul = clip.clone();
    hautSeul.name = `${nomClip}-haut-du-corps`;
    hautSeul.tracks = hautSeul.tracks.filter((t) => HAUT_DU_CORPS.test(t.name.split('.')[0]));
    THREE.AnimationUtils.makeClipAdditive(hautSeul);
    const a = this.animateur.mixer.clipAction(hautSeul, undefined, THREE.AdditiveAnimationBlendMode);
    a.setLoop(THREE.LoopOnce, 1);
    return a;
  }

  /** L'ombre reste au sol pendant le saut : à ajouter à la scène, pas au groupe du coureur. */
  get ombreAuSol(): THREE.Object3D {
    return this.ombre;
  }

  /** Avancement du saut en cours (0 → 1), ou null hors saut. */
  definirSaut(phase: number | null): void {
    if (this.phaseSaut !== null && phase === null) this.depuisAtterrissageS = 0;
    this.phaseSaut = phase;
  }

  /** Réaction à un choc (obstacle percuté), visible au sol comme en plein saut. */
  encaisser(): void {
    if (reactionChoc(this.phaseSaut) === 'haut-du-corps' && this.chocHaut) {
      this.chocHaut.reset().play();
      return;
    }
    this.depuisToucheS = 0;
    this.relancerChoc = true; // un nouveau choc pendant le précédent repart du début
  }

  /** Geste de tir, joué sur le haut du corps par-dessus la course. */
  tirer(): void {
    this.tir?.reset().play();
  }

  animer(vitesseKmh: number, dt: number): void {
    const p = this.groupe.position;
    this.ombre.position.x = p.x;
    this.ombre.position.z = p.z;
    this.ombre.scale.setScalar(1 / (1 + p.y * 0.6));

    if (this.simple) {
      this.simple.animer(vitesseKmh, dt);
      return;
    }
    this.depuisAtterrissageS += dt;
    this.depuisToucheS += dt;
    const choix = choisirAnimation({
      vitesseKmh,
      phaseSaut: this.phaseSaut,
      depuisAtterrissageS: this.depuisAtterrissageS,
      depuisToucheS: this.depuisToucheS,
      precedente: this.courante,
    });
    const nouvelle = choix.nom !== this.courante;
    this.courante = choix.nom;
    const clip = CLIPS_COUREUR[choix.nom];
    if (nouvelle) {
      const ponctuelle = choix.nom === 'saut-debut' || choix.nom === 'saut-fin' || choix.nom === 'touche';
      this.animateur!.jouer(clip, {
        boucle: !ponctuelle,
        vitesse: choix.vitesseLecture,
        // Le saut logique décolle tout de suite : on saute l'accroupissement de Jump_Start ;
        // à la réception, on commence juste avant l'impact.
        debut: choix.nom === 'saut-debut' ? 0.1 : choix.nom === 'saut-fin' ? 0.12 : 0,
        fondu: choix.nom === 'saut-debut' || choix.nom === 'saut-fin' ? 0.08 : 0.2,
      });
    } else {
      const relancer = choix.nom === 'touche' && this.relancerChoc;
      this.animateur!.jouer(clip, { vitesse: choix.vitesseLecture, forcer: relancer });
    }
    this.relancerChoc = false;
    this.animateur!.mettreAJour(dt);
  }

  detruire(): void {
    this.animateur?.detruire();
  }
}
