import type { Sortie } from '../seance/types';
import type { Base } from './base';

export async function enregistrerSortie(db: Base, sortie: Sortie): Promise<number> {
  const sansId: Sortie = { ...sortie };
  delete sansId.id; // laisser IndexedDB attribuer l'identifiant
  return db.add('sorties', sansId);
}

export async function listerSorties(db: Base): Promise<Sortie[]> {
  const toutes = await db.getAllFromIndex('sorties', 'parDate');
  return toutes.reverse();
}
