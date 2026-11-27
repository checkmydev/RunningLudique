import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Mesh } from 'three';
import type { EtatArcade, TypeObjet } from '../jeu/arcade/types';
import { prochesDuJoueur, VueArcade } from './arcade3d';
import { gabarit, type Modele, type Modeles } from './modeles';

const TYPES: TypeObjet[] = ['rocher', 'barriere', 'piece', 'caisse', 'creature'];

function etat(i: number): EtatArcade {
  return {
    distanceM: i,
    couloir: 0,
    sautRestantS: 0,
    trebucheRestantS: 0,
    pieces: 0,
    score: 0,
    combo: 0,
    multiplicateur: 1,
    objets: [{ id: i, type: TYPES[i % TYPES.length], couloir: 0, d: i + 20, actif: true }],
    boss: null,
    bossVaincus: 0,
    evenements: [],
  };
}

describe('VueArcade', () => {
  it('réutilise les ressources et ne laisse pas grossir la scène', () => {
    const vue = new VueArcade();
    const geos = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      vue.synchroniser(etat(i), 0.016);
      vue.groupe.traverse((o) => {
        if ((o as Mesh).isMesh) geos.add((o as Mesh).geometry.uuid);
      });
    }
    expect(vue.groupe.children.length).toBeLessThanOrEqual(3);
    expect(geos.size).toBeLessThanOrEqual(12);
    vue.detruire();
    vue.detruire();
  });
});

function fauxModele(clips: string[] = []): Modele {
  const objet = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  objet.name = 'corps';
  const piste = new THREE.NumberKeyframeTrack('corps.position[y]', [0, 1], [0, 1]);
  return { gabarit: gabarit(objet, { taille: 1 }), clips: clips.map((n) => new THREE.AnimationClip(n, 1, [piste])) };
}

describe('VueArcade avec modèles', () => {
  it('anime les créatures et libère leurs animateurs quand elles sortent', () => {
    const creature = fauxModele(['Idle', 'Walk']);
    const statique = fauxModele();
    const modeles = {
      piece: statique, caisse: statique, barriere: statique, rocher: statique, projectile: statique,
      creatures: [creature], boss: creature,
    } as unknown as Modeles;
    const vue = new VueArcade(modeles);
    for (let i = 0; i < 300; i++) vue.synchroniser(etat(i), 0.016);
    expect(vue.groupe.children.length).toBeLessThanOrEqual(3);
    const geos = new Set<string>();
    vue.groupe.traverse((o) => {
      if ((o as Mesh).isMesh) geos.add((o as Mesh).geometry.uuid);
    });
    expect(geos.size).toBeLessThanOrEqual(2); // les clones partagent la géométrie des gabarits
    vue.detruire();
    vue.detruire();
  });
});

describe('masquage autour du joueur en XR', () => {
  it('prochesDuJoueur : à moins de 1,5 m (au sol) du joueur', () => {
    expect(prochesDuJoueur(0, -1, 0)).toBe(true);
    expect(prochesDuJoueur(0, 1.4, 0.3)).toBe(true);
    expect(prochesDuJoueur(0, -2, 0)).toBe(false);
    expect(prochesDuJoueur(1.5, 0, 0)).toBe(false); // couloir voisin
  });

  it('cache les objets qui traverseraient la tête, seulement quand le joueur est en XR', () => {
    const vue = new VueArcade();
    const e = { ...etat(0), distanceM: 19 }; // objet à 1 m devant
    vue.synchroniser(e, 0.016);
    const objet = vue.groupe.children.find((o) => o.position.z === -1)!;
    expect(objet.visible).toBe(true);
    vue.definirJoueurXR(0);
    vue.synchroniser(e, 0.016);
    expect(objet.visible).toBe(false);
    vue.definirJoueurXR(1.5); // joueur dans le couloir voisin
    vue.synchroniser(e, 0.016);
    expect(objet.visible).toBe(true);
    vue.definirJoueurXR(null);
    vue.synchroniser(e, 0.016);
    expect(objet.visible).toBe(true);
    vue.detruire();
  });
});
