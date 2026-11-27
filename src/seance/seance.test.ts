import { describe, expect, it } from 'vitest';
import { Seance } from './seance';

const envoyer = (s: Seance, deMs: number, aMs: number, vitesseKmh: number) => {
  for (let t = deMs; t < aMs; t += 100) s.recevoir({ t, vitesseKmh, inclinaisonPct: null });
};

describe('Seance', () => {
  it('intègre la distance et échantillonne chaque seconde', () => {
    const s = new Seance();
    envoyer(s, 0, 10_000, 10.8); // 3 m/s
    const e = s.etat();
    expect(e.dureeS).toBeCloseTo(9.9, 5);
    expect(e.distanceM).toBeCloseTo(29.7, 5);
    const sortie = s.terminer(new Date('2026-11-27T10:00:00Z'));
    expect(sortie.echantillons).toHaveLength(9);
    expect(sortie.echantillons[0]).toEqual({ s: 1, vitesseKmh: 10.8, distanceM: 3 });
    expect(sortie.date).toBe('2026-11-27T10:00:00.000Z');
    expect(sortie.mode).toBe('libre');
  });

  it('se met en pause après plus de 5 s à l’arrêt puis reprend', () => {
    const s = new Seance();
    envoyer(s, 0, 2_000, 10.8);
    envoyer(s, 2_000, 10_000, 0);
    const e = s.etat();
    expect(e.enPause).toBe(true);
    expect(e.distanceM).toBeCloseTo(5.7, 5);
    expect(e.dureeS).toBeGreaterThan(6.7);
    expect(e.dureeS).toBeLessThan(7.0);
    expect(s.recevoir({ t: 10_000, vitesseKmh: 9, inclinaisonPct: null }).enPause).toBe(false);
  });

  it('borne un trou de mesures à 2 s', () => {
    const s = new Seance();
    s.recevoir({ t: 0, vitesseKmh: 10.8, inclinaisonPct: null });
    s.recevoir({ t: 30_000, vitesseKmh: 10.8, inclinaisonPct: null });
    expect(s.etat().dureeS).toBe(2);
    expect(s.etat().distanceM).toBeCloseTo(6, 5);
  });

  it('interpole la distance des échantillons rattrapés', () => {
    const s = new Seance();
    s.recevoir({ t: 0, vitesseKmh: 10.8, inclinaisonPct: null });
    s.recevoir({ t: 2500, vitesseKmh: 10.8, inclinaisonPct: null });
    expect(s.terminer(new Date()).echantillons).toEqual([
      { s: 1, vitesseKmh: 10.8, distanceM: 3 },
      { s: 2, vitesseKmh: 10.8, distanceM: 6 },
    ]);
  });

  it('la première mesure n’ajoute rien', () => {
    const s = new Seance();
    const e = s.recevoir({ t: 5000, vitesseKmh: 10.8, inclinaisonPct: null });
    expect(e.dureeS).toBe(0);
    expect(e.distanceM).toBe(0);
  });

  it('suspendre : la mesure suivante n’ajoute rien', () => {
    const s = new Seance();
    envoyer(s, 0, 3_000, 10.8);
    const avant = s.etat();
    s.suspendre();
    const e = s.recevoir({ t: 60_000, vitesseKmh: 10.8, inclinaisonPct: null });
    expect(e.dureeS).toBe(avant.dureeS);
    expect(e.distanceM).toBe(avant.distanceM);
  });

  it('un arrêt de 5 s ou moins compte dans la durée sans pause', () => {
    const s = new Seance();
    envoyer(s, 0, 2_000, 10.8);
    const avant = s.etat().dureeS;
    s.recevoir({ t: 2_000, vitesseKmh: 0, inclinaisonPct: null });
    for (let t = 3_000; t <= 6_000; t += 1000) {
      expect(s.recevoir({ t, vitesseKmh: 0, inclinaisonPct: null }).enPause).toBe(false);
    }
    expect(s.etat().dureeS).toBeGreaterThan(avant + 3.9);
  });

  it('à la reprise, la durée avance du dt du tick seulement', () => {
    const s = new Seance();
    envoyer(s, 0, 2_000, 10.8);
    envoyer(s, 2_000, 10_000, 0);
    expect(s.etat().enPause).toBe(true);
    const avant = s.etat().dureeS;
    const e = s.recevoir({ t: 10_000, vitesseKmh: 9, inclinaisonPct: null });
    expect(e.dureeS - avant).toBeCloseTo(0.1, 5);
  });

  it('enregistre le mode de jeu', () => {
    const s = new Seance();
    expect(s.terminer(new Date(), 'arcade').mode).toBe('arcade');
    expect(new Seance().terminer(new Date()).mode).toBe('libre');
  });
});
