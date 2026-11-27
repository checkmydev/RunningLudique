import { Commandes } from '../commandes/commandes';
import type { ManettesXR } from '../commandes/xr';
import { Arcade, REGLES } from '../jeu/arcade/arcade';
import type { EtatArcade, Evenement, ResultatArcade } from '../jeu/arcade/types';
import { LARGEUR_COULOIR, VueArcade } from '../monde/arcade3d';
import type { Monde } from '../monde/monde';
import type { EtatSeance } from '../seance/types';
import type { ModeJeu } from './types';

const MESSAGES: Partial<Record<Evenement['type'], string>> = {
  touche: 'Aïe !',
  'boss-arrive': 'Un boss approche !',
  'boss-vaincu': 'Boss vaincu ! +50 pièces',
  'boss-parti': 'Le boss s’est enfui…',
};
const DUREE_MESSAGE_S = 1.5;
const HAUTEUR_SAUT = 1.8;

interface ElementsHud {
  score: HTMLElement;
  pieces: HTMLElement;
  combo: HTMLElement;
  boss: HTMLElement;
  bossPv: HTMLElement;
  message: HTMLElement;
}

export class ModeArcade implements ModeJeu {
  readonly id = 'arcade' as const;
  private readonly arcade = new Arcade();
  private readonly commandes = new Commandes();
  private vue: VueArcade | null = null;
  private monde: Monde | null = null;
  private x = 0;
  private messageRestantS = 0;
  private el: ElementsHud | null = null;
  private course: HTMLElement | null = null;
  private couloirAffiche: number | null = null;
  private manettes: ManettesXR | null = null;

  monter(ecran: HTMLElement, monde: Monde | null, manettes: ManettesXR | null = null): void {
    this.monde = monde;
    this.manettes = manettes;
    if (manettes) this.commandes.brancherSource(manettes);
    if (monde) {
      this.vue = new VueArcade(monde.modeles);
      monde.ajouter(this.vue.groupe);
    }

    ecran.querySelector('.hud')!.insertAdjacentHTML(
      'beforeend',
      `<div class="arcade-stats"><span data-testid="score">0</span> pts · <span data-testid="pieces">0</span> pièces · <span data-testid="combo">×1</span></div>
       <div class="boss" data-testid="boss" hidden><div class="boss-barre"><div class="boss-pv"></div></div></div>`,
    );
    ecran.insertAdjacentHTML(
      'beforeend',
      `<div class="message-jeu" hidden></div>
       <div class="pave pave-gauche">
         <button data-testid="btn-gauche" aria-label="Couloir de gauche">◀</button>
         <button data-testid="btn-droite" aria-label="Couloir de droite">▶</button>
       </div>
       <div class="pave pave-droite">
         <button data-testid="btn-sauter">Sauter</button>
         <button data-testid="btn-tirer">Tirer</button>
       </div>`,
    );
    const q = (sel: string) => ecran.querySelector<HTMLElement>(sel)!;
    this.commandes.brancherBouton(q('[data-testid="btn-gauche"]'), 'gauche');
    this.commandes.brancherBouton(q('[data-testid="btn-droite"]'), 'droite');
    this.commandes.brancherBouton(q('[data-testid="btn-sauter"]'), 'sauter');
    this.commandes.brancherBouton(q('[data-testid="btn-tirer"]'), 'tirer');
    this.course = ecran;
    this.el = {
      score: q('[data-testid="score"]'),
      pieces: q('[data-testid="pieces"]'),
      combo: q('[data-testid="combo"]'),
      boss: q('[data-testid="boss"]'),
      bossPv: q('.boss-pv'),
      message: q('.message-jeu'),
    };
  }

  image(dt: number, etatSeance: EtatSeance): void {
    const vitesse = etatSeance.enPause ? 0 : etatSeance.vitesseKmh;
    const e: EtatArcade = this.arcade.tick(dt, vitesse, this.commandes.prendre());

    this.x += (e.couloir * LARGEUR_COULOIR - this.x) * Math.min(1, dt * 12);
    const phaseSaut = e.sautRestantS > 0 ? 1 - e.sautRestantS / REGLES.dureeSautS : null;
    const y = phaseSaut !== null ? Math.pow(Math.sin(Math.PI * phaseSaut), 0.5) * HAUTEUR_SAUT : 0;
    this.monde?.positionnerCoureur(this.x, y, phaseSaut, e.couloir * LARGEUR_COULOIR);
    for (const ev of e.evenements) {
      if (ev.type === 'touche' || ev.type === 'tir') this.monde?.signalerCoureur(ev.type);
      if (ev.type === 'touche') this.manettes?.vibrer();
    }
    this.vue?.definirJoueurXR(this.monde?.positionJoueurXR() ?? null);
    this.vue?.synchroniser(e, dt);
    this.monde?.hud.jeu({ score: e.score, pieces: e.pieces, multiplicateur: e.multiplicateur, boss: e.boss });
    for (const ev of e.evenements) {
      const texte = MESSAGES[ev.type];
      if (texte) this.monde?.hud.message(texte);
    }

    if (this.course && this.couloirAffiche !== e.couloir) {
      this.couloirAffiche = e.couloir;
      this.course.dataset.couloir = String(e.couloir);
    }
    if (!this.el) return;
    this.el.score.textContent = String(e.score);
    this.el.pieces.textContent = String(e.pieces);
    this.el.combo.textContent = `×${e.multiplicateur}`;
    this.el.boss.hidden = e.boss === null;
    if (e.boss) this.el.bossPv.style.width = `${(100 * e.boss.pv) / e.boss.pvMax}%`;
    for (const ev of e.evenements) {
      const texte = MESSAGES[ev.type];
      if (texte) {
        this.el.message.textContent = texte;
        this.el.message.hidden = false;
        this.messageRestantS = DUREE_MESSAGE_S;
      }
    }
    this.messageRestantS -= dt;
    if (this.messageRestantS <= 0) this.el.message.hidden = true;
  }

  resultat(): ResultatArcade {
    return this.arcade.resultat();
  }

  detruire(): void {
    this.commandes.detruire();
    this.vue?.detruire();
  }
}
