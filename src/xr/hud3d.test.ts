import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Cadence, DISTANCE_M, hauteurPanneau, inclinaisonPanneau, MessageTemporaire, SOUS_LES_YEUX_M, texteHud, type DonneesHud } from './hud3d';

const base: DonneesHud = {
  seance: { vitesseKmh: 9.96, distanceM: 1234, dureeS: 754, enPause: false },
  jeu: null,
};

describe('texteHud', () => {
  it('séance : vitesse à un chiffre après la virgule, distance et durée', () => {
    expect(texteHud(base)).toEqual({ vitesse: '10.0 km/h', seance: '1,23 km · 12:34', jeu: null, boss: null });
  });

  it('signale la pause', () => {
    expect(texteHud({ ...base, seance: { ...base.seance, enPause: true } }).seance).toBe('1,23 km · 12:34 · PAUSE');
  });

  it('arcade : score, pièces, combo et barre de boss bornée', () => {
    const t = texteHud({ ...base, jeu: { score: 120, pieces: 7, multiplicateur: 3, boss: { pv: 3, pvMax: 12 } } });
    expect(t.jeu).toBe('120 pts · 7 pièces · ×3');
    expect(t.boss).toBe(0.25);
    expect(texteHud({ ...base, jeu: { score: 0, pieces: 0, multiplicateur: 1, boss: { pv: -1, pvMax: 12 } } }).boss).toBe(0);
    expect(texteHud({ ...base, jeu: { score: 0, pieces: 0, multiplicateur: 1, boss: null } }).boss).toBeNull();
  });
});

describe('MessageTemporaire', () => {
  it('affiche le message 1,5 s puis l’efface ; un nouveau message repart de zéro', () => {
    const m = new MessageTemporaire(1.5);
    expect(m.texte).toBeNull();
    m.montrer('Aïe !');
    m.avancer(1);
    expect(m.texte).toBe('Aïe !');
    m.montrer('Boss vaincu !');
    m.avancer(1);
    expect(m.texte).toBe('Boss vaincu !');
    m.avancer(0.6);
    expect(m.texte).toBeNull();
  });
});

describe('Cadence', () => {
  it('rafraîchit 4 fois par seconde', () => {
    const c = new Cadence(4);
    let n = 0;
    for (let i = 0; i < 72; i++) if (c.avancer(1 / 72)) n++;
    expect(n).toBe(4);
  });

  it('rafraîchit tout de suite quand on le demande', () => {
    const c = new Cadence(4);
    c.avancer(0.01);
    c.forcer();
    expect(c.avancer(0.01)).toBe(true);
  });
});

describe('placement du panneau', () => {
  it('sa face regarde les yeux', () => {
    const yeux = new THREE.Vector3(0, 1.7, 0);
    const centre = new THREE.Vector3(0, hauteurPanneau(1.7), -DISTANCE_M);
    const normale = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(inclinaisonPanneau(), 0, 0));
    expect(normale.dot(yeux.clone().sub(centre).normalize())).toBeCloseTo(1, 6);
  });

  it('juste sous les yeux, dans le repère du joueur (aucun plancher imposé)', () => {
    expect(hauteurPanneau(1.7)).toBeCloseTo(1.7 - SOUS_LES_YEUX_M);
    expect(hauteurPanneau(0.1)).toBeCloseTo(0.1 - SOUS_LES_YEUX_M); // espace « local » : yeux à l'origine
  });
});
