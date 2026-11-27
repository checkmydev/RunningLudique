import { describe, expect, it } from 'vitest';
import { LecteurManette } from './manette';

const boutons = (...appuyes: number[]) => Array.from({ length: 17 }, (_, i) => appuyes.includes(i));

describe('LecteurManette', () => {
  it('ne signale une action qu’au moment de l’appui', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual(['sauter']);
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual([]);
    expect(l.lire({ boutons: boutons(), axeX: 0 })).toEqual([]);
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual(['sauter']);
  });

  it('lit la croix, les tirs et le stick', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(14), axeX: 0 })).toEqual(['gauche']);
    expect(l.lire({ boutons: boutons(), axeX: 0.9 })).toEqual(['droite']);
    expect(l.lire({ boutons: boutons(2), axeX: 0 })).toEqual(['tirer']);
    expect(l.lire({ boutons: boutons(), axeX: -0.3 })).toEqual([]);
  });
});
