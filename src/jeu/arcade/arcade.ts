import type { Action } from '../../commandes/types';
import { creerAlea } from '../alea';
import type { Couloir, EtatArcade, ResultatArcade, TypeObjet } from './types';

export const REGLES = {
  dureeSautS: 1,
  dureeTrebucheS: 1,
  perteParTouche: 10,
  rechargeTirS: 0.4,
  porteeTirM: 30,
  premierObjetM: 30,
  intervalleMinM: 9,
  intervalleMaxM: 16,
  visibiliteM: 80,
  comboParPalier: 5,
  multiplicateurMax: 5,
  distanceBossM: 2000,
  pvBoss: 15,
  dureeBossS: 60,
  tirBossS: 3,
  volProjectileS: 1.5,
  deplacementBossS: 4,
  recompenseBossPieces: 50,
  recompenseBossScore: 500,
} as const;

export interface OptionsArcade {
  graine?: number;
  /** false : aucun objet généré (tests, scénarios). */
  generer?: boolean;
}

export class Arcade {
  private readonly e: EtatArcade = {
    distanceM: 0,
    couloir: 0,
    sautRestantS: 0,
    trebucheRestantS: 0,
    pieces: 0,
    score: 0,
    combo: 0,
    multiplicateur: 1,
    objets: [],
    boss: null,
    bossVaincus: 0,
    evenements: [],
  };
  private readonly alea: () => number;
  private readonly generationActive: boolean;
  private prochainId = 1;
  private prochainObjetM: number = REGLES.premierObjetM;
  private prochainBossM: number = REGLES.distanceBossM;
  private recharge = 0;

  constructor(options: OptionsArcade = {}) {
    this.alea = creerAlea(options.graine ?? Date.now());
    this.generationActive = options.generer ?? true;
    this.generer();
  }

  ajouter(type: TypeObjet, couloir: Couloir, d: number): void {
    this.e.objets.push({ id: this.prochainId++, type, couloir, d, actif: true });
  }

  /** Avance la partie de `dt` secondes à `vitesseKmh` ; renvoie une copie de l'état. */
  tick(dt: number, vitesseKmh: number, actions: Action[]): EtatArcade {
    const e = this.e;
    e.evenements = [];
    if (dt > 0 && vitesseKmh > 0) {
      for (const a of actions) this.agir(a);
      e.sautRestantS = Math.max(0, e.sautRestantS - dt);
      e.trebucheRestantS = Math.max(0, e.trebucheRestantS - dt);
      this.recharge = Math.max(0, this.recharge - dt);
      const avant = e.distanceM;
      e.distanceM += (vitesseKmh / 3.6) * dt;
      this.franchir(avant, e.distanceM);
      this.gererBoss(dt);
      this.generer();
      e.objets = e.objets.filter((o) => o.actif && o.d > e.distanceM - 5);
      e.multiplicateur = Math.min(REGLES.multiplicateurMax, 1 + Math.floor(e.combo / REGLES.comboParPalier));
    }
    return structuredClone(e);
  }

  resultat(): ResultatArcade {
    return { score: this.e.score, pieces: this.e.pieces, bossVaincus: this.e.bossVaincus };
  }

  private couloirAuHasard(): Couloir {
    return (Math.floor(this.alea() * 3) - 1) as Couloir;
  }

  private agir(a: Action): void {
    const e = this.e;
    if (a === 'gauche' && e.couloir > -1) e.couloir = (e.couloir - 1) as Couloir;
    if (a === 'droite' && e.couloir < 1) e.couloir = (e.couloir + 1) as Couloir;
    if (a === 'sauter' && e.sautRestantS === 0) e.sautRestantS = REGLES.dureeSautS;
    if (a === 'tirer' && this.recharge === 0) {
      this.recharge = REGLES.rechargeTirS;
      e.evenements.push({ type: 'tir' });
      this.tirer();
    }
  }

  private tirer(): void {
    const e = this.e;
    if (e.boss) {
      if (e.boss.couloir !== e.couloir) return;
      e.boss.pv -= 1;
      e.evenements.push({ type: 'boss-touche' });
      e.score += 20 * e.multiplicateur;
      if (e.boss.pv <= 0) this.finirBoss(true);
      return;
    }
    const cible = e.objets
      .filter(
        (o) =>
          o.actif &&
          o.couloir === e.couloir &&
          (o.type === 'caisse' || o.type === 'creature') &&
          o.d > e.distanceM &&
          o.d - e.distanceM <= REGLES.porteeTirM,
      )
      .sort((a, b) => a.d - b.d)[0];
    if (!cible) return;
    cible.actif = false;
    e.combo += 1;
    e.score += 10 * e.multiplicateur;
    if (cible.type === 'caisse') e.pieces += 5;
    e.evenements.push({ type: 'detruit', objet: cible.type, id: cible.id });
  }

  private franchir(avant: number, apres: number): void {
    const e = this.e;
    for (const o of e.objets) {
      if (!o.actif || o.d <= avant || o.d > apres) continue;
      const memeCouloir = o.couloir === e.couloir;
      if (o.type === 'piece') {
        if (memeCouloir) {
          o.actif = false;
          e.pieces += 1;
          e.score += e.multiplicateur;
          e.evenements.push({ type: 'piece' });
        }
        continue;
      }
      // En plein saut, on passe au-dessus de tout sauf des créatures (à éviter ou à abattre).
      if (!memeCouloir || (o.type !== 'creature' && e.sautRestantS > 0)) {
        this.reussir();
        continue;
      }
      o.actif = false;
      this.toucher(o.id);
    }
  }

  private reussir(): void {
    const e = this.e;
    e.combo += 1;
    e.score += 10 * e.multiplicateur;
    e.evenements.push({ type: 'esquive' });
  }

  private toucher(id: number): void {
    const e = this.e;
    if (e.trebucheRestantS > 0) return;
    e.pieces = Math.max(0, e.pieces - REGLES.perteParTouche);
    e.combo = 0;
    e.trebucheRestantS = REGLES.dureeTrebucheS;
    e.evenements.push({ type: 'touche', id });
  }

  private generer(): void {
    const e = this.e;
    if (!this.generationActive || e.boss) return;
    while (
      this.prochainObjetM < e.distanceM + REGLES.visibiliteM &&
      this.prochainObjetM < this.prochainBossM - 20
    ) {
      this.placer(this.prochainObjetM);
      this.prochainObjetM += REGLES.intervalleMinM + this.alea() * (REGLES.intervalleMaxM - REGLES.intervalleMinM);
    }
  }

  private placer(d: number): void {
    const r = this.alea();
    const couloir = this.couloirAuHasard();
    if (r < 0.35) {
      for (let i = 0; i < 5; i++) this.ajouter('piece', couloir, d + i * 2);
      return;
    }
    const type: TypeObjet = r < 0.55 ? 'rocher' : r < 0.75 ? 'barriere' : r < 0.88 ? 'caisse' : 'creature';
    this.ajouter(type, couloir, d);
  }

  private gererBoss(dt: number): void {
    const e = this.e;
    if (!e.boss) {
      if (e.distanceM >= this.prochainBossM) {
        e.boss = {
          pv: REGLES.pvBoss,
          pvMax: REGLES.pvBoss,
          couloir: 0,
          tempsRestantS: REGLES.dureeBossS,
          prochainTirS: REGLES.tirBossS,
          prochainDeplacementS: REGLES.deplacementBossS,
          projectiles: [],
        };
        e.evenements.push({ type: 'boss-arrive' });
      }
      return;
    }
    const b = e.boss;
    b.tempsRestantS -= dt;
    b.prochainTirS -= dt;
    b.prochainDeplacementS -= dt;
    for (const p of b.projectiles) p.impactDans -= dt;
    for (const p of b.projectiles.filter((p) => p.impactDans <= 0)) {
      if (p.couloir === e.couloir && e.sautRestantS === 0) this.toucher(p.id);
      else this.reussir();
    }
    b.projectiles = b.projectiles.filter((p) => p.impactDans > 0);
    if (b.prochainTirS <= 0) {
      b.projectiles.push({ id: this.prochainId++, couloir: this.couloirAuHasard(), impactDans: REGLES.volProjectileS });
      b.prochainTirS += REGLES.tirBossS;
    }
    if (b.prochainDeplacementS <= 0) {
      b.couloir = this.couloirAuHasard();
      b.prochainDeplacementS += REGLES.deplacementBossS;
    }
    if (b.tempsRestantS <= 0) this.finirBoss(false);
  }

  private finirBoss(vaincu: boolean): void {
    const e = this.e;
    if (vaincu) {
      e.bossVaincus += 1;
      e.pieces += REGLES.recompenseBossPieces;
      e.score += REGLES.recompenseBossScore;
      e.evenements.push({ type: 'boss-vaincu' });
    } else {
      e.evenements.push({ type: 'boss-parti' });
    }
    e.boss = null;
    while (this.prochainBossM <= e.distanceM) this.prochainBossM += REGLES.distanceBossM;
    this.prochainObjetM = Math.max(this.prochainObjetM, e.distanceM + REGLES.premierObjetM);
  }
}
