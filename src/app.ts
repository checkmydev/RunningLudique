import { afficherAccueil } from './ecrans/accueil';
import { afficherCourse } from './ecrans/course';
import { afficherFin } from './ecrans/fin';
import type { Base } from './stockage/base';
import { ModeArcade } from './modes/arcade';
import { ModeLibre } from './modes/libre';
import { ModeStreetView } from './modes/streetview';
import { ModeQuartierHD } from './modes/quartierhd';
import { ModeVille3D } from './modes/ville3d';
import type { ModeJeu } from './modes/types';
import type { IdMode } from './seance/types';
import { enregistrerSortie } from './stockage/sorties';
import { stockageStreetView } from './streetview/reglages';

const creerMode = (id: IdMode): ModeJeu => {
  if (id === 'arcade') return new ModeArcade();
  if (id === 'streetview') return new ModeStreetView(stockageStreetView());
  if (id === 'ville3d') return new ModeVille3D(stockageStreetView());
  if (id === 'quartierhd') return new ModeQuartierHD(stockageStreetView());
  return new ModeLibre();
};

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
