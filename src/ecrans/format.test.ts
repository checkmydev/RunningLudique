import { describe, expect, it } from 'vitest';
import { formaterAllure, formaterDistance, formaterDuree, formaterKm, libelleResultat } from './format';

describe('formats', () => {
  it('durée', () => {
    expect(formaterDuree(0)).toBe('0:00');
    expect(formaterDuree(65.4)).toBe('1:05');
    expect(formaterDuree(3725)).toBe('1:02:05');
    expect(formaterDuree(-5)).toBe('0:00');
    expect(formaterDuree(NaN)).toBe('0:00');
    expect(formaterDuree(59.6)).toBe('0:59');
  });

  it('distance', () => {
    expect(formaterDistance(850.4)).toBe('850 m');
    expect(formaterDistance(1250)).toBe('1,25 km');
    expect(formaterDistance(999.6)).toBe('1,00 km');
    expect(formaterDistance(NaN)).toBe('0 m');
    expect(formaterDistance(-3)).toBe('0 m');
  });

  it('allure', () => {
    expect(formaterAllure(1000, 330)).toBe('5:30 /km');
    expect(formaterAllure(0, 10)).toBe('—');
    expect(formaterAllure(5, 10)).toBe('—');
    expect(formaterAllure(10, 600)).toBe('—');
    expect(formaterAllure(1000, 359.6)).toBe('6:00 /km');
  });
});

describe('résultats de mode', () => {
  it('kilomètres courts', () => {
    expect(formaterKm(2100)).toBe('2,1');
    expect(formaterKm(12_430)).toBe('12,4');
    expect(formaterKm(304_200)).toBe('304');
    expect(formaterKm(-1)).toBe('0,0');
  });

  it('ligne Street View', () => {
    expect(
      libelleResultat({ type: 'streetview', trajet: 'Bruxelles → Paris', gainM: 2100, parcoursM: 12_400, totalM: 304_000 }),
    ).toBe('Street View — Bruxelles → Paris : +2,1 km (12,4 / 304 km)');
  });

  it('ligne Ville 3D', () => {
    expect(
      libelleResultat({ type: 'ville3d', trajet: 'Bruxelles → Paris', gainM: 3100, parcoursM: 15_400, totalM: 304_000 }),
    ).toBe('Ville 3D — Bruxelles → Paris : +3,1 km (15,4 / 304 km)');
  });

  it('ligne Arcade (anciens résultats sans type)', () => {
    expect(libelleResultat({ score: 120, pieces: 4, bossVaincus: 0 })).toBe('Arcade 120 pts');
    expect(libelleResultat(undefined)).toBe('');
  });
});
