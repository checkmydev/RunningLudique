import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Sortie } from '../seance/types';
import { ouvrirBase } from './base';
import { enregistrerSortie, listerSorties } from './sorties';

const sortie = (date: string, distanceM: number): Sortie => ({
  date,
  mode: 'libre',
  dureeS: 600,
  distanceM,
  echantillons: [{ s: 1, vitesseKmh: 10, distanceM: 2.8 }],
});

describe('sorties', () => {
  it('enregistre et liste de la plus récente à la plus ancienne', async () => {
    const db = await ouvrirBase(`test-${crypto.randomUUID()}`);
    const id = await enregistrerSortie(db, sortie('2026-11-25T08:00:00.000Z', 3000));
    await enregistrerSortie(db, sortie('2026-11-27T08:00:00.000Z', 5000));
    expect(typeof id).toBe('number');
    const liste = await listerSorties(db);
    expect(liste.map((s) => s.distanceM)).toEqual([5000, 3000]);
    expect(liste[1].id).toBe(id);
    expect(liste[0].echantillons).toHaveLength(1);
  });
});
