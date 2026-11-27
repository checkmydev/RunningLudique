import { FiltreVitesse } from '../capteurs/filtre';
import type { MesureBrute } from '../capteurs/types';
import type { Echantillon, EtatSeance, Sortie } from './types';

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

  recevoir(m: MesureBrute): EtatSeance {
    const dt =
      this.dernierT === null ? 0 : Math.min(TROU_MAX_S, Math.max(0, (m.t - this.dernierT) / 1000));
    this.dernierT = m.t;
    this.vitesseKmh = this.filtre.appliquer(m.vitesseKmh);

    if (this.vitesseKmh === 0) {
      this.arretDepuisS += dt;
      this.enPause = this.arretDepuisS > PAUSE_APRES_S;
    } else {
      this.arretDepuisS = 0;
      this.enPause = false;
    }

    if (!this.enPause) {
      this.dureeS += dt;
      this.distanceM += (this.vitesseKmh / 3.6) * dt;
      const seconde = Math.floor(this.dureeS + 1e-6);
      while (this.echantillons.length < seconde) {
        this.echantillons.push({
          s: this.echantillons.length + 1,
          vitesseKmh: arrondi1(this.vitesseKmh),
          distanceM: arrondi1(this.distanceM),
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

  terminer(date: Date): Sortie {
    return {
      date: date.toISOString(),
      mode: 'libre',
      dureeS: arrondi1(this.dureeS),
      distanceM: arrondi1(this.distanceM),
      echantillons: [...this.echantillons],
    };
  }
}
