import type { Affichage } from '../monde/monde';
import { BoucleQuartier, lireDescription, texteAttributionsQuartier, type DescriptionQuartier } from '../quartier/description';
import type { SceneQuartier } from '../quartier/scene';
import type { EtatSeance } from '../seance/types';
import type { Stockage } from '../streetview/reglages';
import { monterBoutonVue } from '../ville3d/bouton-vue';
import { lireVue } from '../ville3d/reglages';
import type { VueVille } from '../ville3d/suivi';
import type { ContexteScene, ModeJeu } from './types';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Quartier pré-construit de la démo (fichiers de `public/quartiers`, produits par `npm run quartier`). */
export const QUARTIER_DEMO = 'grand-place';
const base = () => `${import.meta.env.BASE_URL}quartiers/`;

/**
 * Démo « Quartier HD » : deux îlots du centre de Bruxelles reconstruits à l'avance à partir de données ouvertes
 * (UrbIS 3D, orthophoto UrbIS, OpenStreetMap, photos Panoramax). Le coureur longe les îlots en boucle sur la
 * portion du trajet Bruxelles → Paris qui les borde. Aucun jeton ni service tiers pendant la course.
 */
export class ModeQuartierHD implements ModeJeu {
  readonly id = 'quartierhd' as const;
  readonly scenePropre = true;
  readonly modesXR = ['vr'] as const;

  private scene: SceneQuartier | null = null;
  private boucle: BoucleQuartier | null = null;
  private description: DescriptionQuartier | null = null;
  private erreur: string | null = null;
  private affichage: Affichage = 'ecran';
  private detruit = false;
  private tourPrecedent = 1;
  private textes = { progression: '', message: '' };
  private el: { message: HTMLElement; progression: HTMLElement; avance: HTMLElement; credits: HTMLElement; preparation: HTMLElement } | null = null;
  private nettoyerVue: () => void = () => undefined;

  constructor(
    private readonly stockage: Stockage,
    private readonly f: Fetch = (url, init) => fetch(url, init),
    private readonly creerScene: (ctx: ContexteScene, d: DescriptionQuartier, vue: VueVille) => Promise<SceneQuartier> = async (ctx, d, vue) => {
      const { SceneQuartier } = await import('../quartier/scene');
      return new SceneQuartier(ctx.moteur, ctx.modeles, d, vue, `${base()}${d.id}.glb`, (r) => `${base()}sol/${r}.webp`);
    },
  ) {}

  monter(ecran: HTMLElement, _monde: unknown, _manettes: unknown, contexte: ContexteScene | null = null): void {
    ecran.classList.add('mode-ville3d', 'mode-quartierhd');
    ecran.insertAdjacentHTML(
      'beforeend',
      `<div class="sv-message" data-testid="qhd-message" hidden></div>
       <div class="sv-trajet">
         <div data-testid="qhd-progression">Chargement du quartier…</div>
         <div class="sv-barre"><div class="sv-avance"></div></div>
         <div class="sv-credits v3d-credits" data-testid="qhd-credits"></div>
       </div>
       <div class="v3d-preparation" data-testid="qhd-preparation">Chargement du quartier…</div>`,
    );
    const q = (sel: string) => ecran.querySelector<HTMLElement>(sel)!;
    this.el = {
      message: q('[data-testid="qhd-message"]'),
      progression: q('[data-testid="qhd-progression"]'),
      avance: q('.sv-trajet .sv-avance'),
      credits: q('[data-testid="qhd-credits"]'),
      preparation: q('[data-testid="qhd-preparation"]'),
    };
    this.nettoyerVue = monterBoutonVue(ecran, this.stockage, (vue) => this.scene?.definirVue(vue));
    if (!contexte) this.erreur = 'Quartier HD : WebGL indisponible sur cet appareil. La séance continue.';
    void this.demarrer(contexte);
  }

  private async demarrer(contexte: ContexteScene | null): Promise<void> {
    try {
      const rep = await this.f(`${base()}${QUARTIER_DEMO}.json`);
      if (!rep.ok) throw new Error(`HTTP ${rep.status}`);
      this.description = lireDescription(await rep.json());
    } catch (e) {
      if (!this.detruit) this.erreur = `Quartier HD : description du quartier indisponible (${(e as Error).message}). La séance continue.`;
      return;
    }
    if (this.detruit) return;
    this.boucle = new BoucleQuartier(this.description);
    this.el!.credits.textContent = texteAttributionsQuartier(this.description);
    if (!contexte) return;
    try {
      const scene = await this.creerScene(contexte, this.description, lireVue(this.stockage));
      if (this.detruit) {
        scene.detruire();
        return;
      }
      if (this.affichage !== 'ecran') scene.definirAffichage(this.affichage);
      this.scene = scene;
    } catch (e) {
      if (!this.detruit) this.erreur = `Quartier HD : la scène 3D n’a pas pu démarrer (${(e as Error).message}). La séance continue.`;
    }
  }

  /** Tant que le quartier se charge, la séance est figée (mesures ignorées par l'écran de course). */
  enPreparation(): boolean {
    return !this.erreur && !this.scene?.erreur && !this.scene?.pret;
  }

  image(dt: number, etat: EtatSeance): void {
    if (!this.el) return;
    const prete = !this.enPreparation();
    this.el.preparation.hidden = prete;
    // repère pour les tests de bout en bout : maillages du quartier affichés
    if (prete && this.scene) this.el.preparation.dataset.maillages = String(this.scene.maillages);
    let msg = this.erreur ?? this.scene?.erreur ?? '';
    const boucle = this.boucle;
    if (boucle) {
      const pos = boucle.position(etat.distanceM);
      const teleporte = pos.tour !== this.tourPrecedent;
      this.tourPrecedent = pos.tour;
      this.scene?.mettreAJour(pos, etat.enPause ? 0 : etat.vitesseKmh, dt, etat, teleporte);
      const texte = `Quartier HD · tour ${pos.tour} · ${Math.round(pos.dansTour)} / ${Math.round(boucle.longueurM)} m`;
      if (this.ecrire('progression', this.el.progression, texte)) {
        this.el.avance.style.width = `${boucle.longueurM > 0 ? (100 * pos.dansTour) / boucle.longueurM : 0}%`;
      }
    }
    if (this.ecrire('message', this.el.message, msg)) {
      this.el.message.hidden = !msg;
      if (msg) this.scene?.hud.message(msg.length > 60 ? `${msg.slice(0, 57)}…` : msg);
    }
  }

  private ecrire(cle: 'progression' | 'message', el: HTMLElement, texte: string): boolean {
    if (this.textes[cle] === texte) return false;
    this.textes[cle] = texte;
    el.textContent = texte;
    return true;
  }

  afficher(): void {
    this.scene?.afficher();
  }

  redimensionner(): void {
    this.scene?.redimensionner();
  }

  definirAffichage(affichage: Affichage): void {
    this.affichage = affichage;
    this.scene?.definirAffichage(affichage);
  }

  /** Pas de progression à garder : la démo boucle sur la même portion. */
  resultat(): undefined {
    return undefined;
  }

  detruire(): void {
    this.nettoyerVue();
    this.detruit = true;
    this.scene?.detruire();
    this.scene = null;
  }
}
