import { afficherAccueil } from './ecrans/accueil';
import { afficherCourse } from './ecrans/course';
import { afficherFin } from './ecrans/fin';
import type { Base } from './stockage/base';
import { enregistrerSortie } from './stockage/sorties';

export function lancerApp(racine: HTMLElement, db: Base): void {
  const accueil = (): void => {
    void afficherAccueil(racine, db, (source) => {
      void afficherCourse(racine, source, async (sortie) => {
        let enregistree = true;
        try {
          if (sortie.distanceM > 0) await enregistrerSortie(db, sortie);
        } catch {
          enregistree = false;
        }
        afficherFin(racine, sortie, accueil, enregistree);
      });
    });
  };
  accueil();
}
