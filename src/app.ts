import { afficherAccueil } from './ecrans/accueil';
import { afficherCourse } from './ecrans/course';
import { afficherFin } from './ecrans/fin';
import type { Base } from './stockage/base';
import { ModeArcade } from './modes/arcade';
import { ModeLibre } from './modes/libre';
import type { ModeJeu } from './modes/types';
import type { IdMode } from './seance/types';
import { enregistrerSortie } from './stockage/sorties';

const creerMode = (id: IdMode): ModeJeu => (id === 'arcade' ? new ModeArcade() : new ModeLibre());

export function lancerApp(racine: HTMLElement, db: Base): void {
  const accueil = (): void => {
    void afficherAccueil(racine, db, (source, idMode) => {
      void afficherCourse(racine, source, creerMode(idMode), async (sortie) => {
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
