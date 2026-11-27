import type { Ecouteur, SourceTapis } from './types';

/** Profil du coureur automatique : 8 à 12 km/h, cycle de 60 s. */
export function vitesseAuto(tS: number): number {
  return Math.round((10 + 2 * Math.sin((2 * Math.PI * tS) / 60)) * 10) / 10;
}

/**
 * Le mode simulé démarre en coureur automatique quand aucun tapis ne peut être branché :
 * navigateur sans Web Bluetooth, ou navigateur du Quest (pas de tapis dans le casque pour l'instant).
 */
export function autoParDefaut(bluetooth: boolean, userAgent: string): boolean {
  return !bluetooth || /OculusBrowser/.test(userAgent);
}

export class SourceSimulee implements SourceTapis {
  readonly nom = 'Simulé';
  private vitesse = 0;
  private auto = false;
  private debutAutoMs = 0;
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private readonly ecouteurs: Ecouteur[] = [];

  constructor(private readonly periodeMs = 100) {}

  get vitesseKmh(): number {
    return this.vitesse;
  }

  get estAuto(): boolean {
    return this.auto;
  }

  activerAuto(actif: boolean): void {
    this.auto = actif;
    this.debutAutoMs = Date.now();
  }

  regler(kmh: number): void {
    this.auto = false;
    this.vitesse = Math.min(25, Math.max(0, Math.round(kmh * 10) / 10));
  }

  async demarrer(): Promise<void> {
    this.arreter();
    this.minuterie = setInterval(() => {
      if (this.auto) this.vitesse = vitesseAuto((Date.now() - this.debutAutoMs) / 1000);
      const m = { t: Date.now(), vitesseKmh: this.vitesse, inclinaisonPct: null };
      this.ecouteurs.forEach((e) => e(m));
    }, this.periodeMs);
  }

  arreter(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
  }

  surMesure(e: Ecouteur): void {
    this.ecouteurs.push(e);
  }

  surDeconnexion(): void {
    // une source simulée ne se déconnecte jamais
  }
}
