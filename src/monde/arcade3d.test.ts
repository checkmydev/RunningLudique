import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import type { EtatArcade, TypeObjet } from '../jeu/arcade/types';
import { VueArcade } from './arcade3d';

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
