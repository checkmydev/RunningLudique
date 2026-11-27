import { describe, expect, it } from 'vitest';
import type { Action } from '../../commandes/types';
import { Arcade } from './arcade';
import type { EtatArcade, Evenement } from './types';

/** Avance de `n` ticks de 0,1 s ; les actions ne sont envoyées qu'au premier tick. */
function avancer(a: Arcade, n: number, kmh: number, actions: Action[] = []) {
  const evenements: Evenement[] = [];
  let etat!: EtatArcade;
  for (let i = 0; i < n; i++) {
    etat = a.tick(0.1, kmh, i === 0 ? actions : []);
    evenements.push(...etat.evenements);
  }
  return { etat, evenements };
}

const sansGeneration = () => new Arcade({ graine: 1, generer: false });

describe('Arcade', () => {
  it('borne les couloirs', () => {
    const a = sansGeneration();
    expect(a.tick(0.1, 10, ['gauche', 'gauche']).couloir).toBe(-1);
    expect(a.tick(0.1, 10, ['droite', 'droite', 'droite']).couloir).toBe(1);
  });

  it('ramasse les pièces de son couloir seulement', () => {
    const a = sansGeneration();
    a.ajouter('piece', 0, 3);
    a.ajouter('piece', 1, 4);
    const { etat } = avancer(a, 20, 10.8);
    expect(etat.pieces).toBe(1);
    expect(etat.score).toBe(1);
  });

  it('touché par un rocher : pièces perdues, combo à zéro, trébuche', () => {
    const a = sansGeneration();
    for (let d = 1; d <= 12; d++) a.ajouter('piece', 0, d * 0.5);
    a.ajouter('rocher', 1, 7);
    a.ajouter('rocher', 0, 8);
    const { etat, evenements } = avancer(a, 30, 10.8);
    expect(evenements.filter((e) => e.type === 'touche')).toHaveLength(1);
    expect(evenements).toContainEqual({ type: 'touche', id: 14 });
    expect(etat.pieces).toBe(2); // 12 ramassées − 10
    expect(etat.combo).toBe(0);
    expect(etat.trebucheRestantS).toBeGreaterThan(0);
  });

  it('esquive un rocher dans un autre couloir', () => {
    const a = sansGeneration();
    a.ajouter('rocher', 1, 2);
    const { etat } = avancer(a, 10, 10.8);
    expect(etat.combo).toBe(1);
    expect(etat.score).toBe(10);
  });

  it('saute une barrière, sinon elle fait tomber', () => {
    const avecSaut = sansGeneration();
    avecSaut.ajouter('barriere', 0, 2);
    expect(avancer(avecSaut, 10, 10.8, ['sauter']).evenements.some((e) => e.type === 'esquive')).toBe(true);

    const sansSaut = sansGeneration();
    sansSaut.ajouter('barriere', 0, 2);
    expect(avancer(sansSaut, 10, 10.8).evenements.some((e) => e.type === 'touche')).toBe(true);
  });

  it('saute au-dessus de tous les obstacles, créatures comprises', () => {
    for (const type of ['rocher', 'caisse', 'creature'] as const) {
      const a = sansGeneration();
      a.ajouter(type, 0, 2.5);
      const { evenements } = avancer(a, 12, 10.8, ['sauter']);
      expect(evenements.some((e) => e.type === 'touche')).toBe(false);
      expect(evenements.some((e) => e.type === 'esquive')).toBe(true);
    }
    const sansSaut = sansGeneration();
    sansSaut.ajouter('creature', 0, 2.5);
    expect(avancer(sansSaut, 12, 10.8).evenements.some((e) => e.type === 'touche')).toBe(true);
  });

  it('reste invulnérable une seconde après un choc', () => {
    const a = sansGeneration();
    a.ajouter('rocher', 0, 2);
    a.ajouter('rocher', 0, 3);
    const { evenements } = avancer(a, 20, 10.8);
    expect(evenements.filter((e) => e.type === 'touche')).toHaveLength(1);
  });

  it('tire sur la caisse la plus proche, avec une recharge', () => {
    const a = sansGeneration();
    a.ajouter('caisse', 0, 10);
    a.ajouter('creature', 0, 15);
    const etat = a.tick(0.1, 10, ['tirer', 'tirer']);
    expect(etat.evenements).toContainEqual({ type: 'tir' });
    expect(etat.evenements.filter((e) => e.type === 'tir')).toHaveLength(1);
    expect(etat.evenements).toContainEqual({ type: 'detruit', objet: 'caisse', id: 1 });
    expect(etat.evenements.filter((e) => e.type === 'detruit')).toHaveLength(1);
    expect(etat.pieces).toBe(5);
    expect(etat.objets.some((o) => o.type === 'creature')).toBe(true);
  });

  it('ne touche rien hors de portée', () => {
    const a = sansGeneration();
    a.ajouter('creature', 0, 40);
    expect(a.tick(0.1, 10, ['tirer']).evenements).toEqual([{ type: 'tir' }]);
  });

  it('est figé à l’arrêt', () => {
    const a = sansGeneration();
    const etat = a.tick(0.1, 0, ['gauche']);
    expect(etat.distanceM).toBe(0);
    expect(etat.couloir).toBe(0);
  });

  it('monte le multiplicateur toutes les 5 esquives', () => {
    const a = sansGeneration();
    for (let i = 1; i <= 5; i++) a.ajouter('rocher', 1, i * 2);
    const { etat } = avancer(a, 40, 10.8);
    expect(etat.combo).toBe(5);
    expect(etat.score).toBe(50);
    expect(etat.multiplicateur).toBe(2);
  });

  it('fait apparaître un boss à 2 km et le bat en le visant', () => {
    const a = sansGeneration();
    const { etat: arrivee, evenements } = avancer(a, 2005, 36); // marge pour les arrondis flottants
    expect(arrivee.boss).not.toBeNull();
    expect(evenements.some((e) => e.type === 'boss-arrive')).toBe(true);

    let etat = arrivee;
    for (let i = 0; i < 600 && etat.bossVaincus === 0; i++) {
      const actions: Action[] = ['tirer'];
      if (etat.boss && etat.boss.couloir < etat.couloir) actions.unshift('gauche');
      if (etat.boss && etat.boss.couloir > etat.couloir) actions.unshift('droite');
      etat = a.tick(0.1, 36, actions);
    }
    expect(etat.bossVaincus).toBe(1);
    expect(etat.boss).toBeNull();
    expect(etat.pieces).toBe(50); // les projectiles reçus avant (à 0 pièce) ne coûtent rien
  });

  it('signale les tirs qui touchent le boss', () => {
    const a = sansGeneration();
    const { etat } = avancer(a, 2005, 36);
    expect(etat.boss?.couloir).toBe(0);
    expect(a.tick(0.1, 36, ['tirer']).evenements).toContainEqual({ type: 'boss-touche' });
  });

  it('place les boss à distances fixes (4 km après le premier)', () => {
    const a = sansGeneration();
    let boss = 0;
    let distanceDeuxieme = 0;
    for (let i = 0; i < 4500 && !distanceDeuxieme; i++) {
      const etat = a.tick(0.1, 36, []);
      if (etat.evenements.some((e) => e.type === 'boss-arrive')) {
        boss++;
        if (boss === 2) distanceDeuxieme = etat.distanceM;
      }
    }
    expect(distanceDeuxieme).toBeGreaterThanOrEqual(4000);
    expect(distanceDeuxieme).toBeLessThan(4004);
  });

  it('laisse partir le boss au bout de 60 s', () => {
    const a = sansGeneration();
    avancer(a, 2005, 36);
    const { etat, evenements } = avancer(a, 610, 36);
    expect(etat.boss).toBeNull();
    expect(etat.bossVaincus).toBe(0);
    expect(evenements.some((e) => e.type === 'boss-parti')).toBe(true);
  });

  it('génère des objets devant le coureur, de façon reproductible', () => {
    const a = new Arcade({ graine: 42 });
    const b = new Arcade({ graine: 42 });
    const ea = avancer(a, 300, 36).etat;
    const eb = avancer(b, 300, 36).etat;
    expect(ea.objets.length).toBeGreaterThan(0);
    expect(ea.objets).toEqual(eb.objets);
    expect(ea.objets.every((o) => o.d > ea.distanceM - 5 && o.d <= ea.distanceM + 90)).toBe(true);
  });

  it('donne le résultat de la partie', () => {
    const a = sansGeneration();
    a.ajouter('piece', 0, 1);
    avancer(a, 5, 10.8);
    expect(a.resultat()).toEqual({ score: 1, pieces: 1, bossVaincus: 0 });
  });
});
