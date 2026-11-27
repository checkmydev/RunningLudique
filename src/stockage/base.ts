import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sortie } from '../seance/types';

export interface SchemaRL extends DBSchema {
  sorties: { key: number; value: Sortie; indexes: { parDate: string } };
}

export type Base = IDBPDatabase<SchemaRL>;

export function ouvrirBase(nom = 'running-ludique'): Promise<Base> {
  return openDB<SchemaRL>(nom, 1, {
    upgrade(db) {
      const sorties = db.createObjectStore('sorties', { keyPath: 'id', autoIncrement: true });
      sorties.createIndex('parDate', 'date');
    },
  });
}
