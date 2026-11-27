import { describe, expect, it } from 'vitest';
import { amortir, LEVEE_MAX_M, leveeSaut, type Amorti } from './rig';

describe('leveeSaut', () => {
  it('nulle au sol, au décollage et à la réception', () => {
    expect(leveeSaut(null)).toBe(0);
    expect(leveeSaut(0)).toBeCloseTo(0);
    expect(leveeSaut(1)).toBeCloseTo(0);
  });

  it('passe au-dessus des obstacles (1 m au plus) pendant presque tout le saut', () => {
    expect(LEVEE_MAX_M).toBeGreaterThan(1);
    expect(LEVEE_MAX_M).toBeLessThanOrEqual(1.2);
    for (let p = 0.25; p <= 0.75; p += 0.05) expect(leveeSaut(p)).toBeCloseTo(LEVEE_MAX_M);
    for (let p = 0; p <= 1; p += 0.01) expect(leveeSaut(p)).toBeLessThanOrEqual(LEVEE_MAX_M + 1e-9);
  });

  it('monte et redescend sans à-coup (courbe continue, pas de saut de plus de 15 cm par centième)', () => {
    for (let p = 0; p < 1; p += 0.01) expect(Math.abs(leveeSaut(p + 0.01) - leveeSaut(p))).toBeLessThan(0.15);
  });

  it('démarre en douceur (pente nulle au décollage)', () => {
    expect(leveeSaut(0.02)).toBeLessThan(0.01);
  });
});

describe('amortir (glissement latéral du joueur)', () => {
  const glisser = (cible: number, dureeS: number, pas = 1 / 72) => {
    const e: Amorti = { valeur: 0, vitesse: 0 };
    const trace: number[] = [];
    for (let t = 0; t < dureeS - 1e-9; t += pas) trace.push(amortir(e, cible, pas).valeur);
    return trace;
  };

  it('arrive au couloir voisin en ~0,25 s', () => {
    const trace = glisser(1.5, 0.25);
    expect(trace[trace.length - 1]).toBeGreaterThan(1.5 * 0.95);
  });

  it('démarre doucement (pas de saut de vitesse) et ne dépasse jamais la cible', () => {
    const trace = glisser(1.5, 1);
    expect(trace[0]).toBeLessThan(1.5 * 0.05);
    for (const v of trace) expect(v).toBeLessThanOrEqual(1.5 + 1e-9);
    for (let i = 1; i < trace.length; i++) expect(trace[i]).toBeGreaterThanOrEqual(trace[i - 1]);
  });

  it('reste stable avec une image très longue', () => {
    const e: Amorti = { valeur: 0, vitesse: 0 };
    amortir(e, 1.5, 0.5);
    expect(e.valeur).toBeGreaterThan(0);
    expect(e.valeur).toBeLessThanOrEqual(1.5);
  });
});
