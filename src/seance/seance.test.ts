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
});
