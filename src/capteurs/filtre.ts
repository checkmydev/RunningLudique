export class FiltreVitesse {
  private lissee = 0;

  constructor(
    private readonly alpha = 0.3,
    private readonly maxKmh = 25,
  ) {}

  appliquer(brute: number): number {
    if (!Number.isFinite(brute) || brute < 0 || brute > this.maxKmh) return this.lissee;
    if (brute < 0.5) {
      this.lissee = 0;
      return 0;
    }
    this.lissee = this.lissee > 0 ? this.alpha * brute + (1 - this.alpha) * this.lissee : brute;
    return this.lissee;
  }
}
