import { describe, expect, it } from 'vitest';
import { LecteurManette } from './manette';

const boutons = (...appuyes: number[]) => Array.from({ length: 17 }, (_, i) => appuyes.includes(i));

describe('LecteurManette', () => {
  it('ne signale une action qu’au moment de l’appui', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(0), axeX: 0, standard: true })).toEqual(['sauter']);
    expect(l.lire({ boutons: boutons(0), axeX: 0, standard: true })).toEqual([]);
    expect(l.lire({ boutons: boutons(), axeX: 0, standard: true })).toEqual([]);
    expect(l.lire({ boutons: boutons(0), axeX: 0, standard: true })).toEqual(['sauter']);
  });

  it('lit la croix, les tirs et le stick', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(14), axeX: 0, standard: true })).toEqual(['gauche']);
    expect(l.lire({ boutons: boutons(), axeX: 0.9, standard: true })).toEqual(['droite']);
    expect(l.lire({ boutons: boutons(2), axeX: 0, standard: true })).toEqual(['tirer']);
    expect(l.lire({ boutons: boutons(), axeX: -0.3, standard: true })).toEqual([]);
  });

  it('applique une hystérésis au stick', () => {
    const l = new LecteurManette();
    const stick = (axeX: number) => l.lire({ boutons: boutons(), axeX, standard: true });
    expect(stick(0.7)).toEqual(['droite']);
    expect(stick(0.5)).toEqual([]);
    expect(stick(0.2)).toEqual([]);
    expect(stick(0.7)).toEqual(['droite']);
  });

  it('manette non standard : seuls les boutons 0 et 1 et le stick comptent', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(14, 2, 5, 12), axeX: 0, standard: false })).toEqual([]);
    expect(l.lire({ boutons: boutons(0, 1), axeX: 0, standard: false })).toEqual(['sauter', 'tirer']);
  });

  it('reinitialiser() ne perd pas le premier appui après reconnexion', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(0), axeX: 0, standard: true })).toEqual(['sauter']);
    l.reinitialiser();
    expect(l.lire({ boutons: boutons(0), axeX: 0, standard: true })).toEqual(['sauter']);
  });
});
