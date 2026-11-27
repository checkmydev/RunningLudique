import * as THREE from 'three';
import { REGLES } from '../jeu/arcade/arcade';
import type { EtatArcade, TypeObjet } from '../jeu/arcade/types';

export const LARGEUR_COULOIR = 1.5;
const DISTANCE_BOSS = 25;

const mat = (color: number, emissive = 0x000000) =>
  new THREE.MeshStandardMaterial({ color, emissive, flatShading: true, roughness: 0.8 });

function creerObjet(type: TypeObjet): THREE.Object3D {
  const g = new THREE.Group();
  switch (type) {
    case 'rocher': {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), mat(0x8a8f98));
      m.position.y = 0.5;
      g.add(m);
      break;
    }
    case 'barriere': {
      const barre = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.18, 0.15), mat(0xffffff));
      barre.position.y = 0.55;
      const poteauG = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), mat(0xe63946));
      poteauG.position.set(-0.6, 0.3, 0);
      const poteauD = poteauG.clone();
      poteauD.position.x = 0.6;
      g.add(barre, poteauG, poteauD);
      break;
    }
    case 'piece': {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), mat(0xffd166, 0x6b4f00));
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.8;
      g.add(m);
      break;
    }
    case 'caisse': {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xb5793c));
      m.position.y = 0.4;
      g.add(m);
      break;
    }
    case 'creature': {
      const corps = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat(0x9b5de5));
      corps.position.y = 0.6;
      const oeilG = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), mat(0xffffff, 0x666666));
      oeilG.position.set(-0.16, 0.75, 0.42);
      const oeilD = oeilG.clone();
      oeilD.position.x = 0.16;
      g.add(corps, oeilG, oeilD);
      break;
    }
  }
  return g;
}

function creerBoss(): THREE.Group {
  const g = new THREE.Group();
  const corps = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.4), mat(0x2a9d8f));
  corps.position.y = 1.4;
  const oeilG = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), mat(0xffffff, 0x888888));
  oeilG.position.set(-0.5, 2, 0.71);
  const oeilD = oeilG.clone();
  oeilD.position.x = 0.5;
  const bouche = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.05), mat(0x1b1b1b));
  bouche.position.set(0, 1.2, 0.71);
  g.add(corps, oeilG, oeilD, bouche);
  return g;
}

/** Affiche l'état de l'Arcade : objets, boss et projectiles. N'a aucune règle de jeu. */
export class VueArcade {
  readonly groupe = new THREE.Group();
  private readonly objets = new Map<number, THREE.Object3D>();
  private readonly projectiles = new Map<number, THREE.Mesh>();
  private readonly boss = creerBoss();
  private readonly geoProjectile = new THREE.SphereGeometry(0.3, 8, 6);
  private readonly matProjectile = mat(0xff7b00, 0x7a2e00);
  private temps = 0;

  constructor() {
    this.boss.visible = false;
    this.boss.position.z = -DISTANCE_BOSS;
    this.groupe.add(this.boss);
  }

  synchroniser(etat: EtatArcade, dt: number): void {
    this.temps += dt;

    const vus = new Set<number>();
    for (const o of etat.objets) {
      if (!o.actif) continue;
      vus.add(o.id);
      let m = this.objets.get(o.id);
      if (!m) {
        m = creerObjet(o.type);
        this.objets.set(o.id, m);
        this.groupe.add(m);
      }
      m.position.x = o.couloir * LARGEUR_COULOIR;
      m.position.z = -(o.d - etat.distanceM);
      if (o.type === 'piece') m.rotation.y = this.temps * 3;
    }
    for (const [id, m] of this.objets) {
      if (!vus.has(id)) {
        this.groupe.remove(m);
        this.objets.delete(id);
      }
    }

    const b = etat.boss;
    this.boss.visible = b !== null;
    const projectilesVus = new Set<number>();
    if (b) {
      this.boss.position.x += (b.couloir * LARGEUR_COULOIR - this.boss.position.x) * Math.min(1, dt * 5);
      this.boss.position.y = Math.abs(Math.sin(this.temps * 2)) * 0.3;
      for (const p of b.projectiles) {
        projectilesVus.add(p.id);
        let m = this.projectiles.get(p.id);
        if (!m) {
          m = new THREE.Mesh(this.geoProjectile, this.matProjectile);
          this.projectiles.set(p.id, m);
          this.groupe.add(m);
        }
        const f = Math.max(0, p.impactDans / REGLES.volProjectileS); // 1 : au boss, 0 : au coureur
        m.position.set(p.couloir * LARGEUR_COULOIR, 0.6 + Math.sin(Math.PI * f) * 3, -DISTANCE_BOSS * f);
      }
    }
    for (const [id, m] of this.projectiles) {
      if (!projectilesVus.has(id)) {
        this.groupe.remove(m);
        this.projectiles.delete(id);
      }
    }
  }
}
