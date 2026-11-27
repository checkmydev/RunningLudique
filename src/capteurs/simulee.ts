import type { Ecouteur, SourceTapis } from './types';

export class SourceSimulee implements SourceTapis {
  readonly nom = 'Simulé';
  private vitesse = 0;
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private readonly ecouteurs: Ecouteur[] = [];

  constructor(private readonly periodeMs = 100) {}

  get vitesseKmh(): number {
    return this.vitesse;
  }

  regler(kmh: number): void {
    this.vitesse = Math.min(25, Math.max(0, Math.round(kmh * 10) / 10));
  }

  async demarrer(): Promise<void> {
    this.arreter();
    this.minuterie = setInterval(() => {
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
