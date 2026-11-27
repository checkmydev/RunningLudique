import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourceSimulee } from './simulee';
import type { MesureBrute } from './types';

describe('SourceSimulee', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('émet 10 mesures par seconde à la vitesse réglée', async () => {
    const s = new SourceSimulee();
    const recues: MesureBrute[] = [];
    s.surMesure((m) => recues.push(m));
    await s.demarrer();
    s.regler(8);
    vi.advanceTimersByTime(1000);
    expect(recues).toHaveLength(10);
    expect(recues.every((m) => m.vitesseKmh === 8)).toBe(true);
    s.arreter();
    vi.advanceTimersByTime(1000);
    expect(recues).toHaveLength(10);
  });

  it('borne la vitesse entre 0 et 25 et arrondit au dixième', () => {
    const s = new SourceSimulee();
    s.regler(30);
    expect(s.vitesseKmh).toBe(25);
    s.regler(-2);
    expect(s.vitesseKmh).toBe(0);
    s.regler(7.26);
    expect(s.vitesseKmh).toBe(7.3);
  });
});
