import { describe, expect, it } from 'vitest';
import { LecteurManettesXR, type EntreeXR } from './xr';

/** Manette xr-standard : boutons 0 gâchette, 1 poignée, 3 stick, 4 A/X, 5 B/Y ; axes 2-3 stick. */
function manette(main: 'left' | 'right', appuyes: number[] = [], stick: [number, number] = [0, 0]): EntreeXR {
  return {
    handedness: main,
    gamepad: {
      buttons: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ pressed: appuyes.includes(i) })),
      axes: [0, 0, stick[0], stick[1]],
    },
  };
}

describe('LecteurManettesXR', () => {
  it('gâchette : tirer une seule fois par appui', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('right', [0])]).actions).toEqual(['tirer']);
    expect(l.lire([manette('right', [0])]).actions).toEqual([]);
    expect(l.lire([manette('right')]).actions).toEqual([]);
    expect(l.lire([manette('right', [0])]).actions).toEqual(['tirer']);
  });

  it('A/X : sauter ; la poignée ne fait rien (les mains tiennent les montants)', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('right', [4])]).actions).toEqual(['sauter']);
    expect(l.lire([manette('left', [1])]).actions).toEqual([]);
  });

  it('stick en diagonale : seul l’axe dominant compte', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('left', [], [0.7, -0.8])])).toEqual({ actions: [], vitesseDelta: 0.5, basculerAuto: false, quitterXR: false });
    l.lire([manette('left')]);
    expect(l.lire([manette('left', [], [0.8, -0.7])])).toEqual({ actions: ['droite'], vitesseDelta: 0, basculerAuto: false, quitterXR: false });
  });

  it('stick enfoncé 1 s (n’importe quelle main) : quitter le casque, une seule fois par appui', () => {
    const l = new LecteurManettesXR(1);
    expect(l.lire([manette('left', [3])], 0.5).quitterXR).toBe(false);
    expect(l.lire([manette('left', [3])], 0.4).quitterXR).toBe(false);
    expect(l.lire([manette('left', [3])], 0.2).quitterXR).toBe(true);
    expect(l.lire([manette('left', [3])], 1).quitterXR).toBe(false);
    l.lire([manette('left')], 0.1);
    expect(l.lire([manette('right', [3])], 0.6).quitterXR).toBe(false);
    expect(l.lire([manette('right')], 0.6).quitterXR).toBe(false); // relâché trop tôt : compteur remis à zéro
    expect(l.lire([manette('right', [3])], 0.6).quitterXR).toBe(false);
  });

  it('stick horizontal avec hystérésis : 0,7 droite, 0,5 rien, 0,2 relâché, 0,7 droite', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('left', [], [0.7, 0])]).actions).toEqual(['droite']);
    expect(l.lire([manette('left', [], [0.5, 0])]).actions).toEqual([]);
    expect(l.lire([manette('left', [], [0.2, 0])]).actions).toEqual([]);
    expect(l.lire([manette('left', [], [0.7, 0])]).actions).toEqual(['droite']);
    expect(l.lire([manette('left', [], [-0.7, 0])]).actions).toEqual(['gauche']);
  });

  it('stick vertical : haut +0,5 km/h, bas −0,5 km/h, une fois par poussée', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('right', [], [0, -0.8])]).vitesseDelta).toBe(0.5);
    expect(l.lire([manette('right', [], [0, -0.8])]).vitesseDelta).toBe(0);
    expect(l.lire([manette('right')]).vitesseDelta).toBe(0);
    expect(l.lire([manette('right', [], [0, 0.8])]).vitesseDelta).toBe(-0.5);
    expect(l.lire([manette('right', [], [0, 0.8])]).actions).toEqual([]);
  });

  it('B/Y : bascule Auto', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('right', [5])]).basculerAuto).toBe(true);
    expect(l.lire([manette('right', [5])]).basculerAuto).toBe(false);
  });

  it('les deux mains sont lues séparément', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([manette('left', [0]), manette('right')]).actions).toEqual(['tirer']);
    expect(l.lire([manette('left', [0]), manette('right', [0])]).actions).toEqual(['tirer']);
  });

  it('une entrée sans manette (mains, regard) est ignorée', () => {
    const l = new LecteurManettesXR();
    expect(l.lire([{ handedness: 'right', gamepad: null }, { handedness: 'none' }])).toEqual({
      actions: [],
      vitesseDelta: 0,
      basculerAuto: false,
      quitterXR: false,
    });
  });

  it('une manette qui disparaît puis revient repart de zéro', () => {
    const l = new LecteurManettesXR();
    l.lire([manette('right', [0])]);
    l.lire([]);
    expect(l.lire([manette('right', [0])]).actions).toEqual(['tirer']);
  });
});
