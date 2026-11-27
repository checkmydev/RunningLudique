import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoParDefaut, SourceSimulee, vitesseAuto } from './simulee';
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

describe('vitesseAuto', () => {
  it('oscille entre 8 et 12 km/h sur 60 s', () => {
    expect(vitesseAuto(0)).toBe(10);
    expect(vitesseAuto(15)).toBe(12);
    expect(vitesseAuto(45)).toBe(8);
  });
});

describe('SourceSimulee en automatique', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('suit le profil automatique puis repasse en manuel au premier réglage', async () => {
    const s = new SourceSimulee();
    const vitesses: number[] = [];
    s.surMesure((m) => vitesses.push(m.vitesseKmh));
    await s.demarrer();
    s.activerAuto(true);
    expect(s.estAuto).toBe(true);
    vi.advanceTimersByTime(15_000);
    expect(vitesses.at(-1)).toBe(12);
    s.regler(8);
    expect(s.estAuto).toBe(false);
    vi.advanceTimersByTime(100);
    expect(vitesses.at(-1)).toBe(8);
    s.arreter();
  });
});

describe('autoParDefaut', () => {
  const QUEST =
    'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/35.2 Chrome/126.0 VR Safari/537.36';
  const TABLETTE = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

  it('coureur automatique sans Web Bluetooth (pas de tapis possible)', () => {
    expect(autoParDefaut(false, TABLETTE)).toBe(true);
  });

  it('coureur automatique dans le navigateur du Quest, même s’il annonce le Bluetooth', () => {
    expect(autoParDefaut(true, QUEST)).toBe(true);
  });

  it('vitesse manuelle sur une tablette qui pourrait se connecter au tapis', () => {
    expect(autoParDefaut(true, TABLETTE)).toBe(false);
  });
});
