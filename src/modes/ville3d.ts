import { formaterKm } from '../ecrans/format';
import type { Affichage } from '../monde/monde';
import type { EtatSeance, ResultatVille3D } from '../seance/types';
import { Polyligne } from '../streetview/geo';
import { nomTrajet, obtenirTrajet, type Trajet } from '../streetview/itineraire';
import {
  avancerSurTrajet,
  ecrireProgression,
  lireChoix,
  lirePerso,
  lireProgression,
  type Stockage,
} from '../streetview/reglages';
import { texteAttributions } from '../ville3d/erreurs';
import { jetonCesiumEffectif, lireVue } from '../ville3d/reglages';
import type { SceneVille } from '../ville3d/scene';
import type { ContexteScene, ModeJeu } from './types';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Sauvegarde de la progression pendant la course (en cas de fermeture de l'onglet). */
const SAUVEGARDE_TOUS_LES_M = 50;
/** Fenêtre de calcul du cap (lisse les zigzags de la géométrie OSRM). */
const FENETRE_CAP_M = 15;

/**
 * Prototype « Ville en 3D » : le coureur animé suit le trajet (le même qu'en Street View, même progression)
 * dans les tuiles 3D photoréalistes de Google, chargées via le compte Cesium ion de l'utilisateur.
 */
export class ModeVille3D implements ModeJeu {
  readonly id = 'ville3d' as const;
  readonly scenePropre = true;
  /** VR en première personne seulement (le passthrough n'a pas de sens dans une ville). */
  readonly modesXR = ['vr'] as const;

  private scene: SceneVille | null = null;
  private contexte: ContexteScene | null = null;
  private trajet: Trajet | null = null;
  private poly: Polyligne | null = null;
  private departM = 0;
  private positionM = 0;
  private sauveeM = 0;
  private detruit = false;
  /** Erreur hors tuiles (trajet, WebGL). */
  private erreur: string | null = null;
  private affichage: Affichage = 'ecran';
  private textes = { progression: '', message: '', credits: '' };
  private el: { message: HTMLElement; progression: HTMLElement; avance: HTMLElement; credits: HTMLElement } | null = null;

  constructor(
    private readonly stockage: Stockage,
    private readonly f: Fetch = (url, init) => fetch(url, init),
    /** Fabrique de la scène (remplaçable pour les tests) ; chargée à la demande avec three.js et les tuiles. */
    private readonly creerScene: (ctx: ContexteScene, jeton: string, vue: ReturnType<typeof lireVue>) => Promise<SceneVille> = async (
      ctx,
      jeton,
      vue,
    ) => {
      const { SceneVille } = await import('../ville3d/scene');
      return new SceneVille(ctx.moteur, ctx.modeles, jeton, vue);
    },
  ) {}

  monter(ecran: HTMLElement, _monde: unknown, _manettes: unknown, scene: ContexteScene | null = null): void {
    ecran.classList.add('mode-ville3d');
    ecran.insertAdjacentHTML(
      'beforeend',
      `<div class="sv-message" data-testid="v3d-message" hidden></div>
       <div class="sv-trajet">
         <div data-testid="v3d-progression">Chargement du trajet…</div>
         <div class="sv-barre"><div class="sv-avance"></div></div>
         <div class="sv-credits v3d-credits" data-testid="v3d-credits"><span class="v3d-google">Google</span> <span></span></div>
       </div>`,
    );
    const q = (sel: string) => ecran.querySelector<HTMLElement>(sel)!;
    this.el = {
      message: q('[data-testid="v3d-message"]'),
      progression: q('[data-testid="v3d-progression"]'),
      avance: q('.sv-trajet .sv-avance'),
      credits: q('[data-testid="v3d-credits"] span:last-child'),
    };
    this.el.credits.textContent = texteAttributions([]);
    this.contexte = scene;
    if (!scene) this.erreur = 'Ville 3D : WebGL indisponible sur cet appareil, la ville ne peut pas s’afficher. La séance continue.';
    void this.demarrer();
  }

  private async demarrer(): Promise<void> {
    let trajet: Trajet;
    try {
      trajet = await obtenirTrajet(this.stockage, lireChoix(this.stockage), lirePerso(this.stockage), this.f);
    } catch (e) {
      if (!this.detruit) {
        this.erreur = `Trajet indisponible : ${(e as Error).message}`;
        this.el!.progression.textContent = 'Trajet indisponible';
      }
      return;
    }
    if (this.detruit) return;
    this.trajet = trajet;
    this.poly = new Polyligne(trajet.points);
    this.departM = Math.min(lireProgression(this.stockage, trajet.id), this.poly.longueurM);
    this.positionM = this.sauveeM = this.departM;

    const jeton = jetonCesiumEffectif(this.stockage);
    if (!this.contexte) return;
    if (!jeton) {
      this.erreur = 'Ville 3D : aucun jeton Cesium ion — ajoute-le dans les réglages de l’accueil. La séance continue.';
      return;
    }
    try {
      const scene = await this.creerScene(this.contexte, jeton, lireVue(this.stockage));
      if (this.detruit) {
        scene.detruire();
        return;
      }
      if (this.affichage !== 'ecran') scene.definirAffichage(this.affichage, true);
      this.scene = scene;
    } catch (e) {
      console.error('Ville 3D : échec du démarrage de la scène', e);
      const cause = e instanceof Error ? e.message : String(e);
      if (!this.detruit) this.erreur = `Ville 3D : la scène 3D n’a pas pu démarrer (${cause}). La séance continue.`;
    }
  }

  image(dt: number, etat: EtatSeance): void {
    if (!this.el) return;
    const { poly, trajet } = this;
    let msg = this.erreur ?? '';
    if (poly && trajet) {
      const d = avancerSurTrajet(this.departM, etat.distanceM, poly.longueurM);
      this.positionM = d;
      this.scene?.mettreAJour(poly.pointA(d, FENETRE_CAP_M), etat.enPause ? 0 : etat.vitesseKmh, dt, etat);
      const s = this.scene?.etat;
      if (!msg && s?.erreur) msg = s.erreur;
      if (!msg && d >= poly.longueurM) msg = `Arrivée à ${trajet.arrivee} !`;
      if (!msg && s?.chargement) msg = 'Chargement de la ville en 3D…';
      if (s) this.ecrire('credits', this.el.credits, s.attributions);
      const texte = `${trajet.depart} ▸ ${formaterKm(d)} km / ${formaterKm(poly.longueurM)} km`;
      if (this.ecrire('progression', this.el.progression, texte)) {
        this.el.avance.style.width = `${poly.longueurM > 0 ? (100 * d) / poly.longueurM : 0}%`;
      }
      if (d - this.sauveeM >= SAUVEGARDE_TOUS_LES_M) this.sauver();
    }
    if (this.ecrire('message', this.el.message, msg)) {
      this.el.message.hidden = !msg;
      // panneau du casque : le message n'est redessiné qu'à son changement
      if (msg) this.scene?.hud.message(msg.length > 60 ? `${msg.slice(0, 57)}…` : msg);
    }
  }

  /** Met à jour un texte seulement s'il change ; renvoie vrai si changé. */
  private ecrire(cle: 'progression' | 'message' | 'credits', el: HTMLElement, texte: string): boolean {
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

  definirAffichage(affichage: Affichage, solConnu: boolean): void {
    this.affichage = affichage;
    this.scene?.definirAffichage(affichage, solConnu);
  }

  private sauver(): void {
    if (!this.trajet) return;
    ecrireProgression(this.stockage, this.trajet.id, this.positionM);
    this.sauveeM = this.positionM;
  }

  resultat(): ResultatVille3D | undefined {
    if (!this.trajet || !this.poly) return undefined;
    return {
      type: 'ville3d',
      trajet: nomTrajet(this.trajet),
      gainM: Math.round(this.positionM - this.departM),
      parcoursM: Math.round(this.positionM),
      totalM: Math.round(this.poly.longueurM),
    };
  }

  detruire(): void {
    this.detruit = true;
    this.sauver();
    this.scene?.detruire();
    this.scene = null;
  }
}
