import { describe, expect, it } from 'vitest';
import {
  avancerSurTrajet,
  cleMois,
  compterImages,
  ecrireCleApi,
  ecrireJetonMapillary,
  jetonMapillaryPlausible,
  lireJetonMapillary,
  ecrireProgression,
  idTrajetPerso,
  imagesDuMois,
  imagesDuJour,
  googleSousPlafond,
  lirePlafondsGoogle,
  lireCleApi,
  lireChoix,
  lirePas,
  lirePerso,
  lireProgression,
  recommencerTrajet,
  trajetTermine,
  type Stockage,
} from './reglages';

function stockageMemoire(initial: Record<string, string> = {}): Stockage & { donnees: Map<string, string> } {
  const donnees = new Map(Object.entries(initial));
  return {
    donnees,
    getItem: (k) => donnees.get(k) ?? null,
    setItem: (k, v) => void donnees.set(k, v),
    removeItem: (k) => void donnees.delete(k),
  };
}

describe('clé et réglages', () => {
  it('garde la clé sans espaces et l’efface si vide', () => {
    const s = stockageMemoire();
    expect(lireCleApi(s)).toBe('');
    ecrireCleApi(s, '  AIza-test  ');
    expect(lireCleApi(s)).toBe('AIza-test');
    ecrireCleApi(s, '   ');
    expect(s.donnees.size).toBe(0);
  });

  it('garde le jeton Mapillary à part de la clé Google', () => {
    const s = stockageMemoire();
    ecrireJetonMapillary(s, ' MLY|123|abcDEF ');
    expect(lireJetonMapillary(s)).toBe('MLY|123|abcDEF');
    expect(lireCleApi(s)).toBe('');
    ecrireJetonMapillary(s, '');
    expect(lireJetonMapillary(s)).toBe('');
  });

  it('reconnaît la forme d’un Client Token Mapillary', () => {
    expect(jetonMapillaryPlausible('MLY|0000000000000000|00000000000000000000000000000000')).toBe(true);
    expect(jetonMapillaryPlausible('MLY|abc')).toBe(false);
    expect(jetonMapillaryPlausible('AIzaSy...')).toBe(false);
  });

  it('pas par défaut 10 m, seulement 5/10/20', () => {
    expect(lirePas(stockageMemoire())).toBe(10);
    expect(lirePas(stockageMemoire({ 'running-ludique.sv.pas': '20' }))).toBe(20);
    expect(lirePas(stockageMemoire({ 'running-ludique.sv.pas': '7' }))).toBe(10);
  });

  it('trajet par défaut Bruxelles → Paris, perso illisible → vide', () => {
    expect(lireChoix(stockageMemoire())).toBe('bxl-paris');
    expect(lirePerso(stockageMemoire({ 'running-ludique.sv.perso': '{oups' }))).toEqual({ depart: '', arrivee: '' });
  });

  it('identifiant de trajet perso insensible à la casse et aux espaces', () => {
    expect(idTrajetPerso({ depart: ' Namur ', arrivee: 'DINANT' })).toBe(idTrajetPerso({ depart: 'namur', arrivee: 'dinant' }));
  });
});

describe('progression', () => {
  it('reprend la distance enregistrée par trajet', () => {
    const s = stockageMemoire();
    expect(lireProgression(s, 'bxl-paris')).toBe(0);
    ecrireProgression(s, 'bxl-paris', 12_400.4);
    ecrireProgression(s, 'perso:a|b', 300);
    expect(lireProgression(s, 'bxl-paris')).toBe(12_400);
    expect(lireProgression(s, 'perso:a|b')).toBe(300);
  });

  it('recommence un trajet sans toucher aux autres', () => {
    const s = stockageMemoire();
    ecrireProgression(s, 'bxl-paris', 5000);
    ecrireProgression(s, 'perso:a|b', 300);
    recommencerTrajet(s, 'bxl-paris');
    expect(lireProgression(s, 'bxl-paris')).toBe(0);
    expect(lireProgression(s, 'perso:a|b')).toBe(300);
  });

  it('ignore une progression corrompue', () => {
    expect(lireProgression(stockageMemoire({ 'running-ludique.sv.progression': 'xx' }), 'bxl-paris')).toBe(0);
    expect(lireProgression(stockageMemoire({ 'running-ludique.sv.progression': '{"bxl-paris":"12"}' }), 'bxl-paris')).toBe(0);
  });

  it('trajet terminé quand la progression atteint la longueur', () => {
    expect(trajetTermine(304_000, 304_000.4)).toBe(true);
    expect(trajetTermine(303_990, 304_000)).toBe(false);
    expect(trajetTermine(0, 0)).toBe(false);
  });

  it('avance sur le trajet sans dépasser l’arrivée', () => {
    expect(avancerSurTrajet(12_400, 2_100, 304_000)).toBe(14_500);
    expect(avancerSurTrajet(303_000, 2_100, 304_000)).toBe(304_000);
    expect(avancerSurTrajet(-5, -3, 1000)).toBe(0);
  });
});

describe('compteur mensuel d’images', () => {
  it('formate le mois calendaire', () => {
    expect(cleMois(new Date(2026, 0, 31))).toBe('2026-01');
    expect(cleMois(new Date(2026, 10, 27))).toBe('2026-11');
  });

  it('cumule dans le mois et repart de zéro le mois suivant', () => {
    const s = stockageMemoire();
    const nov = new Date(2026, 10, 27);
    expect(imagesDuMois(s, nov)).toBe(0);
    compterImages(s, 3, nov);
    expect(compterImages(s, 2, new Date(2026, 10, 30))).toBe(5);
    const dec = new Date(2026, 11, 1);
    expect(imagesDuMois(s, dec)).toBe(0);
    expect(compterImages(s, 1, dec)).toBe(1);
  });

  it('compte aussi par jour, remis à zéro le lendemain', () => {
    const s = stockageMemoire();
    compterImages(s, 4, new Date(2026, 10, 27, 9));
    compterImages(s, 1, new Date(2026, 10, 27, 20));
    expect(imagesDuJour(s, new Date(2026, 10, 27, 23))).toBe(5);
    expect(imagesDuJour(s, new Date(2026, 10, 28, 1))).toBe(0);
    expect(imagesDuMois(s, new Date(2026, 10, 28, 1))).toBe(5);
  });

  it('plafonds Google : 300 par jour et 9 000 par mois par défaut', () => {
    const s = stockageMemoire();
    expect(lirePlafondsGoogle(s)).toEqual({ jour: 300, mois: 9000 });
    const jour = new Date(2026, 10, 27, 10);
    compterImages(s, 299, jour);
    expect(googleSousPlafond(s, jour)).toBe(true);
    compterImages(s, 1, jour);
    expect(googleSousPlafond(s, jour)).toBe(false); // plafond du jour atteint
    expect(googleSousPlafond(s, new Date(2026, 10, 28))).toBe(true); // le lendemain
  });

  it('plafond mensuel atteint : plus de Google jusqu’au mois suivant', () => {
    const s = stockageMemoire({ 'running-ludique.sv.plafond-mois': '500' });
    for (let j = 1; j <= 2; j++) compterImages(s, 250, new Date(2026, 10, j));
    expect(googleSousPlafond(s, new Date(2026, 10, 3))).toBe(false);
    expect(googleSousPlafond(s, new Date(2026, 11, 1))).toBe(true);
    expect(lirePlafondsGoogle(stockageMemoire({ 'running-ludique.sv.plafond-jour': 'x' })).jour).toBe(300);
  });
});
