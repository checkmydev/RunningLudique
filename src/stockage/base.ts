import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sortie } from '../seance/types';

export interface SchemaRL extends DBSchema {
  sorties: { key: number; value: Sortie; indexes: { parDate: string } };
}

export type Base = IDBPDatabase<SchemaRL>;

export async function ouvrirBase(nom = 'running-ludique'): Promise<Base> {
  let base: Base | undefined;
  const ouverture = openDB<SchemaRL>(nom, 1, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const sorties = db.createObjectStore('sorties', { keyPath: 'id', autoIncrement: true });
        sorties.createIndex('parDate', 'date');
      }
    },
    blocking() {
      // ferme la connexion pour qu'un onglet plus récent puisse mettre le schéma à niveau
      base?.close();
    },
  });
  base = await ouverture;
  return base;
}
