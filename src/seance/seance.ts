import { FiltreVitesse } from '../capteurs/filtre';
import type { MesureBrute } from '../capteurs/types';
import type { Echantillon, EtatSeance, IdMode, Sortie } from './types';

const PAUSE_APRES_S = 5;
const TROU_MAX_S = 2;
const arrondi1 = (x: number) => Math.round(x * 10) / 10;

export class Seance {
  private readonly filtre = new FiltreVitesse();
  private dernierT: number | null = null;
  private dureeS = 0;
  private distanceM = 0;
  private vitesseKmh = 0;
  private arretDepuisS = 0;
  private enPause = false;
  private readonly echantillons: Echantillon[] = [];

  /** À appeler lors d'une déconnexion : la prochaine mesure se comporte comme une première mesure. */
  suspendre(): void {
    this.dernierT = null;
  }

  recevoir(m: MesureBrute): EtatSeance {
    const dt =
      this.dernierT === null ? 0 : Math.min(TROU_MAX_S, Math.max(0, (m.t - this.dernierT) / 1000));
    this.dernierT = m.t;
    this.vitesseKmh = this.filtre.appliquer(m.vitesseKmh);

    if (this.vitesseKmh === 0) {
      this.arretDepuisS += dt;
      // Les 5 premières secondes d'un arrêt comptent dans la durée (avant que la pause ne s'enclenche).
      this.enPause = this.arretDepuisS > PAUSE_APRES_S + 1e-6;
    } else {
      this.arretDepuisS = 0;
      this.enPause = false;
    }

    if (!this.enPause) {
      const t0 = this.dureeS;
      const d0 = this.distanceM;
      this.dureeS += dt;
      this.distanceM += (this.vitesseKmh / 3.6) * dt;
      const seconde = Math.floor(this.dureeS + 1e-6);
      while (this.echantillons.length < seconde) {
        this.echantillons.push({
          s: this.echantillons.length + 1,
          vitesseKmh: arrondi1(this.vitesseKmh),
          distanceM: arrondi1(d0 + (this.echantillons.length + 1 - t0) * (this.vitesseKmh / 3.6)),
        });
      }
    }
    return this.etat();
  }

  etat(): EtatSeance {
    return {
      dureeS: this.dureeS,
      distanceM: this.distanceM,
      vitesseKmh: this.vitesseKmh,
      enPause: this.enPause,
    };
  }

  terminer(date: Date, mode: IdMode = 'libre'): Sortie {
    return {
      date: date.toISOString(),
      mode,
      dureeS: arrondi1(this.dureeS),
      distanceM: arrondi1(this.distanceM),
      echantillons: [...this.echantillons],
    };
  }
}
