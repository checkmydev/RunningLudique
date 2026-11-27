import { describe, expect, it } from 'vitest';
import { choisirAnimation, reactionChoc, type EntreeAnimation } from './choix-animation';

const base: EntreeAnimation = { vitesseKmh: 0, phaseSaut: null, depuisAtterrissageS: Infinity, depuisToucheS: Infinity };
const choix = (e: Partial<EntreeAnimation>) => choisirAnimation({ ...base, ...e });

describe('choisirAnimation', () => {
  it('reste au repos à l’arrêt', () => {
    expect(choix({ vitesseKmh: 0 }).nom).toBe('repos');
    expect(choix({ vitesseKmh: NaN }).nom).toBe('repos');
  });

  it('marche, trotte puis sprinte selon la vitesse', () => {
    expect(choix({ vitesseKmh: 4 }).nom).toBe('marche');
    expect(choix({ vitesseKmh: 8 }).nom).toBe('trot');
    expect(choix({ vitesseKmh: 10.9 }).nom).toBe('trot');
    expect(choix({ vitesseKmh: 14 }).nom).toBe('sprint');
  });

  it('accélère la lecture avec la vitesse, dans des bornes raisonnables', () => {
    const lente = choix({ vitesseKmh: 7 }).vitesseLecture;
    const rapide = choix({ vitesseKmh: 10 }).vitesseLecture;
    expect(rapide).toBeGreaterThan(lente);
    for (let v = 0.5; v <= 25; v += 0.5) {
      const l = choix({ vitesseKmh: v }).vitesseLecture;
      expect(l).toBeGreaterThan(0.4);
      expect(l).toBeLessThan(2);
    }
  });

  it('cale la marche sur le sol (Walk_Loop avance à ~3,5 km/h)', () => {
    expect(choix({ vitesseKmh: 3.5 }).vitesseLecture).toBeCloseTo(1);
    expect(choix({ vitesseKmh: 5 }).vitesseLecture).toBeCloseTo(5 / 3.5);
  });

  it('ne clignote pas autour d’un seuil', () => {
    expect(choix({ vitesseKmh: 11.2, precedente: 'trot' }).nom).toBe('trot');
    expect(choix({ vitesseKmh: 10.8, precedente: 'sprint' }).nom).toBe('sprint');
    expect(choix({ vitesseKmh: 11.5, precedente: 'trot' }).nom).toBe('sprint');
    expect(choix({ vitesseKmh: 6.2, precedente: 'marche' }).nom).toBe('marche');
  });

  it('enchaîne impulsion, vol puis réception', () => {
    expect(choix({ vitesseKmh: 9, phaseSaut: 0 }).nom).toBe('saut-debut');
    expect(choix({ vitesseKmh: 9, phaseSaut: 0.7 }).nom).toBe('saut-boucle');
    expect(choix({ vitesseKmh: 9, depuisAtterrissageS: 0.1 }).nom).toBe('saut-fin');
    expect(choix({ vitesseKmh: 9, depuisAtterrissageS: 1 }).nom).toBe('trot');
  });

  it('montre un choc en l’air sur le haut du corps, au sol sur tout le corps', () => {
    expect(reactionChoc(null)).toBe('corps-entier');
    expect(reactionChoc(0)).toBe('haut-du-corps');
    expect(reactionChoc(0.8)).toBe('haut-du-corps');
  });

  it('au sol, réagit au choc ; en plein saut, la séquence de saut garde les jambes', () => {
    expect(choix({ vitesseKmh: 9, depuisToucheS: 0.1 }).nom).toBe('touche');
    expect(choix({ vitesseKmh: 9, depuisToucheS: 0.1, phaseSaut: 0.3 }).nom).toBe('saut-debut');
    expect(choix({ vitesseKmh: 9, depuisToucheS: 2 }).nom).toBe('trot');
  });
});
