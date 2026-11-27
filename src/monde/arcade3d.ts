import * as THREE from 'three';
import { REGLES } from '../jeu/arcade/arcade';
import type { EtatArcade, TypeObjet } from '../jeu/arcade/types';
import { Animateur, cloner, type Modeles } from './modeles';

export const LARGEUR_COULOIR = 1.5;
const DISTANCE_BOSS = 25;
const HAUTEUR_PIECE = 0.5;
/** En XR, rayon (au sol) autour du joueur dans lequel les objets sont cachés : rien ne traverse la tête. */
const RAYON_MASQUE_XR_M = 1.5;

/** Vrai si un objet en (x, z) est trop près du joueur placé en (joueurX, 0). Affichage seulement. */
export function prochesDuJoueur(x: number, z: number, joueurX: number, rayon = RAYON_MASQUE_XR_M): boolean {
  return Math.hypot(x - joueurX, z) < rayon;
}

const mat = (color: number, emissive = 0x000000) =>
  new THREE.MeshStandardMaterial({ color, emissive, flatShading: true, roughness: 0.8 });

/** Ressources 3D partagées par tous les objets en formes simples (créées une fois, libérées par detruire). */
interface Ressources {
  rocher: [THREE.BufferGeometry, THREE.Material];
  barre: [THREE.BufferGeometry, THREE.Material];
  poteau: [THREE.BufferGeometry, THREE.Material];
  piece: [THREE.BufferGeometry, THREE.Material];
  caisse: [THREE.BufferGeometry, THREE.Material];
  creature: [THREE.BufferGeometry, THREE.Material];
  oeilCreature: [THREE.BufferGeometry, THREE.Material];
  bossCorps: [THREE.BufferGeometry, THREE.Material];
  bossOeil: [THREE.BufferGeometry, THREE.Material];
  bossBouche: [THREE.BufferGeometry, THREE.Material];
  projectile: [THREE.BufferGeometry, THREE.Material];
}

let ressources: Ressources | null = null;

function res(): Ressources {
  ressources ??= {
    rocher: [new THREE.DodecahedronGeometry(0.6, 0), mat(0x8a8f98)],
    barre: [new THREE.BoxGeometry(1.3, 0.18, 0.15), mat(0xffffff)],
    poteau: [new THREE.BoxGeometry(0.12, 0.6, 0.12), mat(0xe63946)],
    piece: [new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), mat(0xffd166, 0x6b4f00)],
    caisse: [new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xb5793c)],
    creature: [new THREE.IcosahedronGeometry(0.5, 0), mat(0x9b5de5)],
    oeilCreature: [new THREE.SphereGeometry(0.09, 6, 4), mat(0xffffff, 0x666666)],
    bossCorps: [new THREE.BoxGeometry(2.2, 2.4, 1.4), mat(0x2a9d8f)],
    bossOeil: [new THREE.SphereGeometry(0.25, 8, 6), mat(0xffffff, 0x888888)],
    bossBouche: [new THREE.BoxGeometry(1.2, 0.2, 0.05), mat(0x1b1b1b)],
    projectile: [new THREE.SphereGeometry(0.3, 8, 6), mat(0xff7b00, 0x7a2e00)],
  };
  return ressources;
}

const mesh = ([g, m]: [THREE.BufferGeometry, THREE.Material]) => new THREE.Mesh(g, m);

function creerObjetSimple(type: TypeObjet): THREE.Object3D {
  const r = res();
  const g = new THREE.Group();
  switch (type) {
    case 'rocher': {
      const m = mesh(r.rocher);
      m.position.y = 0.5;
      g.add(m);
      break;
    }
    case 'barriere': {
      const barre = mesh(r.barre);
      barre.position.y = 0.55;
      const poteauG = mesh(r.poteau);
      poteauG.position.set(-0.6, 0.3, 0);
      const poteauD = poteauG.clone();
      poteauD.position.x = 0.6;
      g.add(barre, poteauG, poteauD);
      break;
    }
    case 'piece': {
      const m = mesh(r.piece);
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.8;
      g.add(m);
      break;
    }
    case 'caisse': {
      const m = mesh(r.caisse);
      m.position.y = 0.4;
      g.add(m);
      break;
    }
    case 'creature': {
      const corps = mesh(r.creature);
      corps.position.y = 0.6;
      const oeilG = mesh(r.oeilCreature);
      oeilG.position.set(-0.16, 0.75, 0.42);
      const oeilD = oeilG.clone();
      oeilD.position.x = 0.16;
      g.add(corps, oeilG, oeilD);
      break;
    }
  }
  return g;
}

function creerBossSimple(): THREE.Group {
  const r = res();
  const g = new THREE.Group();
  const corps = mesh(r.bossCorps);
  corps.position.y = 1.4;
  const oeilG = mesh(r.bossOeil);
  oeilG.position.set(-0.5, 2, 0.71);
  const oeilD = oeilG.clone();
  oeilD.position.x = 0.5;
  const bouche = mesh(r.bossBouche);
  bouche.position.set(0, 1.2, 0.71);
  g.add(corps, oeilG, oeilD, bouche);
  return g;
}

/** Objet affiché, avec son animateur s'il est animé (créatures). */
interface Affiche {
  objet: THREE.Object3D;
  animateur: Animateur | null;
}

/** Affiche l'état de l'Arcade : objets, boss et projectiles. N'a aucune règle de jeu. */
export class VueArcade {
  readonly groupe = new THREE.Group();
  private readonly objets = new Map<number, Affiche>();
  private readonly projectiles = new Map<number, THREE.Object3D>();
  private readonly boss: THREE.Object3D;
  private readonly animateurBoss: Animateur | null = null;
  private temps = 0;
  /** Position latérale du joueur en XR (première personne), null à l'écran. */
  private joueurXR: number | null = null;

  /** En XR, les objets proches du joueur sont cachés (aucune règle de jeu n'est changée). */
  definirJoueurXR(x: number | null): void {
    this.joueurXR = x;
  }

  private masquerSiProche(o: THREE.Object3D): void {
    o.visible = this.joueurXR === null || !prochesDuJoueur(o.position.x, o.position.z, this.joueurXR);
  }

  /** `modeles` : modèles 3D chargés, ou null pour les formes simples. */
  constructor(private readonly modeles: Modeles | null = null) {
    if (modeles) {
      this.boss = cloner(modeles.boss);
      this.animateurBoss = new Animateur(this.boss, modeles.boss.clips);
      this.animateurBoss.jouer('Idle');
    } else {
      this.boss = creerBossSimple();
    }
    this.boss.visible = false;
    this.boss.position.z = -DISTANCE_BOSS;
    this.groupe.add(this.boss);
  }

  private creerObjet(type: TypeObjet, id: number): Affiche {
    const m = this.modeles;
    if (!m) return { objet: creerObjetSimple(type), animateur: null };
    if (type === 'creature') {
      const modele = m.creatures[id % m.creatures.length];
      const objet = cloner(modele);
      const animateur = new Animateur(objet, modele.clips);
      animateur.jouer('Walk', { fondu: 0 });
      animateur.mixer.setTime((id * 0.37) % 1); // pas toutes au même pas
      return { objet, animateur };
    }
    const objet = new THREE.Group();
    const modele = cloner(m[type]);
    if (type === 'piece') modele.position.y = HAUTEUR_PIECE;
    objet.add(modele);
    return { objet, animateur: null };
  }

  /** Projectile centré sur son origine (le modèle est posé sur son bas) pour tourner sur lui-même. */
  private creerProjectile(m: Modeles): THREE.Object3D {
    const g = new THREE.Group();
    const bombe = cloner(m.projectile);
    bombe.position.y = -0.3;
    g.add(bombe);
    return g;
  }

  synchroniser(etat: EtatArcade, dt: number): void {
    this.temps += dt;

    const vus = new Set<number>();
    for (const o of etat.objets) {
      if (!o.actif) continue;
      vus.add(o.id);
      let a = this.objets.get(o.id);
      if (!a) {
        a = this.creerObjet(o.type, o.id);
        this.objets.set(o.id, a);
        this.groupe.add(a.objet);
      }
      a.objet.position.x = o.couloir * LARGEUR_COULOIR;
      a.objet.position.z = -(o.d - etat.distanceM);
      if (o.type === 'piece') {
        a.objet.rotation.y = this.temps * 3;
        a.objet.position.y = Math.sin(this.temps * 4 + o.id) * 0.08;
      }
      this.masquerSiProche(a.objet);
      a.animateur?.mettreAJour(dt);
    }
    for (const [id, a] of this.objets) {
      if (!vus.has(id)) {
        this.groupe.remove(a.objet);
        a.animateur?.detruire();
        this.objets.delete(id);
      }
    }

    const b = etat.boss;
    this.boss.visible = b !== null;
    const projectilesVus = new Set<number>();
    if (b) {
      for (const ev of etat.evenements) if (ev.type === 'boss-touche') this.animateurBoss?.ponctuel('HitRecieve', 'Idle');
      this.boss.position.x += (b.couloir * LARGEUR_COULOIR - this.boss.position.x) * Math.min(1, dt * 5);
      if (!this.animateurBoss) this.boss.position.y = Math.abs(Math.sin(this.temps * 2)) * 0.3;
      for (const p of b.projectiles) {
        projectilesVus.add(p.id);
        let m = this.projectiles.get(p.id);
        if (!m) {
          m = this.modeles ? this.creerProjectile(this.modeles) : mesh(res().projectile);
          this.projectiles.set(p.id, m);
          this.groupe.add(m);
          this.animateurBoss?.ponctuel('Bite_Front', 'Idle'); // le boss crache le projectile
        }
        const f = Math.max(0, p.impactDans / REGLES.volProjectileS); // 1 : au boss, 0 : au coureur
        m.position.set(p.couloir * LARGEUR_COULOIR, 0.6 + Math.sin(Math.PI * f) * 3, -DISTANCE_BOSS * f);
        this.masquerSiProche(m);
        if (this.modeles) m.rotation.x = this.temps * 6;
      }
    }
    if (this.boss.visible) this.animateurBoss?.mettreAJour(dt);
    for (const [id, m] of this.projectiles) {
      if (!projectilesVus.has(id)) {
        this.groupe.remove(m);
        this.projectiles.delete(id);
      }
    }
  }

  /** Retire la vue de la scène et libère ses ressources (sans danger si répété). */
  detruire(): void {
    this.groupe.removeFromParent();
    for (const a of this.objets.values()) a.animateur?.detruire();
    this.objets.clear();
    this.animateurBoss?.detruire();
    if (!ressources) return;
    for (const [g, m] of Object.values(ressources)) {
      g.dispose();
      m.dispose();
    }
    ressources = null;
  }
}
