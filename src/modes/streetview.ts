import { formaterKm } from '../ecrans/format';
import type { EtatSeance, ResultatStreetView } from '../seance/types';
import { dureeFondu, facteurZoom } from '../streetview/animation';
import { fournisseursDisponibles, Repli, type VueRue } from '../streetview/fournisseurs';
import { Polyligne } from '../streetview/geo';
import { nomTrajet, obtenirTrajet, type Trajet } from '../streetview/itineraire';
import { LecteurVues, messageEtat, type ImageVue } from '../streetview/lecteur';
import {
  avancerSurTrajet,
  compterImages,
  googleSousPlafond,
  ecrireProgression,
  lireChoix,
  lireCleApi,
  lireJetonMapillary,
  lirePas,
  lirePerso,
  lireProgression,
  type Stockage,
} from '../streetview/reglages';
import type { ModeJeu } from './types';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Distance sans image au-delà de laquelle on l'annonce. */
const SEUIL_SANS_IMAGE_M = 150;
/** Sauvegarde de la progression pendant la course (en cas de fermeture de l'onglet). */
const SAUVEGARDE_TOUS_LES_M = 50;
const DUREE_ALERTE_S = 8;
/** Champ horizontal montré d'un panorama 360° (le reste est hors écran). */
const CHAMP_PANO_DEG = 90;
const CREDIT_ITINERAIRE = 'Itinéraire © OpenStreetMap';

/**
 * Charge et décode une image dans la mémoire du navigateur uniquement (aucun stockage persistant) :
 * prête à s'afficher sans délai au moment du fondu.
 */
function chargerImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      // decode() peut échouer sur une image pourtant affichable : on l'affiche quand même
      im.decode().then(
        () => ok(im),
        () => ok(im),
      );
    };
    im.onerror = () => ko(new Error('Image refusée'));
    im.src = url;
  });
}

const moinsDAnimations = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * Décalage horizontal (en largeurs d'écran) d'un panorama équirectangulaire pour regarder vers `cap`,
 * l'image faisant 360/CHAMP_PANO_DEG largeurs d'écran et son milieu regardant vers `angle`.
 */
export function decalagePano(cap: number, angle = 0): number {
  const largeur = 360 / CHAMP_PANO_DEG;
  const frac = ((((0.5 + (cap - angle) / 360) % 1) + 1) % 1);
  return 0.5 - frac * largeur;
}

/**
 * Course dans les rues : les vues du trajet (Mapillary, Panoramax, Google) défilent avec la distance courue
 * en fondu enchaîné ; la progression sur le trajet est gardée d'une séance à l'autre.
 */
export class ModeStreetView implements ModeJeu {
  readonly id = 'streetview' as const;
  readonly sans3D = true;

  private trajet: Trajet | null = null;
  private poly: Polyligne | null = null;
  private lecteur: LecteurVues<HTMLImageElement> | null = null;
  private repli: Repli | null = null;
  private alertesVues = 0;
  private alerte = '';
  private alerteRestanteS = 0;
  private departM = 0;
  private positionM = 0;
  private sauveeM = 0;
  private detruit = false;
  private affichee: ImageVue<HTMLImageElement> | null = null;
  /** Élément zoomé de la vue affichée (l'image, ou le recadrage d'un panorama). */
  private zoome: HTMLElement | null = null;
  private zoomCourant = 1;
  private pasM = 10;
  private readonly reduit = moinsDAnimations();
  private texteProgression = '';
  private texteMessage = '';
  private el: {
    couche: HTMLElement;
    message: HTMLElement;
    progression: HTMLElement;
    avance: HTMLElement;
    credits: HTMLElement;
  } | null = null;

  constructor(
    private readonly stockage: Stockage,
    private readonly f: Fetch = (url, init) => fetch(url, init),
  ) {}

  monter(ecran: HTMLElement): void {
    ecran.classList.add('mode-streetview');
    ecran.insertAdjacentHTML('afterbegin', '<div class="sv-couche" data-testid="sv-couche"></div>');
    ecran.insertAdjacentHTML(
      'beforeend',
      `<div class="sv-message" data-testid="sv-message" hidden></div>
       <div class="sv-trajet">
         <div data-testid="sv-progression">Chargement du trajet…</div>
         <div class="sv-barre"><div class="sv-avance"></div></div>
         <div class="sv-credits" data-testid="sv-credits">${CREDIT_ITINERAIRE}</div>
       </div>`,
    );
    const q = (sel: string) => ecran.querySelector<HTMLElement>(sel)!;
    this.el = {
      couche: q('.sv-couche'),
      message: q('[data-testid="sv-message"]'),
      progression: q('[data-testid="sv-progression"]'),
      avance: q('.sv-avance'),
      credits: q('[data-testid="sv-credits"]'),
    };
    if (!lireJetonMapillary(this.stockage)) {
      this.alerter('Images Panoramax seulement : la couverture belge est meilleure avec un jeton Mapillary (réglages).');
    }
    void this.demarrer();
  }

  private async demarrer(): Promise<void> {
    let trajet: Trajet;
    try {
      trajet = await obtenirTrajet(this.stockage, lireChoix(this.stockage), lirePerso(this.stockage), this.f);
    } catch (e) {
      if (!this.detruit) {
        this.alerter(`Trajet indisponible : ${(e as Error).message}`, Infinity);
        this.el!.progression.textContent = 'Trajet indisponible';
      }
      return;
    }
    if (this.detruit) return;
    const poly = new Polyligne(trajet.points);
    this.trajet = trajet;
    this.poly = poly;
    this.departM = Math.min(lireProgression(this.stockage, trajet.id), poly.longueurM);
    this.positionM = this.sauveeM = this.departM;
    const repli = new Repli(
      fournisseursDisponibles(lireJetonMapillary(this.stockage), lireCleApi(this.stockage), this.f, () =>
        googleSousPlafond(this.stockage, new Date()),
      ),
    );
    this.repli = repli;
    this.pasM = lirePas(this.stockage);
    this.lecteur = new LecteurVues<HTMLImageElement>(
      {
        trajet: poly,
        pasM: this.pasM,
        chercher: (p, ctx) => repli.chercher(p, ctx),
        charger: chargerImage,
        differer: (vue) => vue.source === 'google',
        surRequeteImage: (vue) => {
          if (vue.source === 'google') compterImages(this.stockage, 1, new Date());
        },
      },
      this.departM,
    );
  }

  image(dt: number, etat: EtatSeance): void {
    if (!this.el) return;
    this.alerteRestanteS = Math.max(0, this.alerteRestanteS - dt);
    const { poly, lecteur, trajet, repli } = this;
    if (!poly || !lecteur || !trajet || !repli) {
      this.message(this.alerteRestanteS > 0 ? this.alerte : '');
      return;
    }
    if (repli.alertes.length > this.alertesVues) {
      this.alertesVues = repli.alertes.length;
      this.alerter(repli.alertes[repli.alertes.length - 1]);
    }
    const d = avancerSurTrajet(this.departM, etat.distanceM, poly.longueurM);
    this.positionM = d;
    lecteur.avancer(d);

    const im = lecteur.imageA(d);
    if (im && im !== this.affichee) this.montrer(im, etat.vitesseKmh);
    this.zoomer(d, lecteur);

    let msg = messageEtat(lecteur.etat);
    if (!msg && this.alerteRestanteS > 0) msg = this.alerte;
    if (!msg && d >= poly.longueurM) msg = `Arrivée à ${trajet.arrivee} !`;
    if (!msg && lecteur.sansImage(d, SEUIL_SANS_IMAGE_M)) {
      const p = poly.position(d);
      msg = `Pas d’image ici (${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}) — on continue`;
    }
    this.message(msg ?? '');

    const texte = `${trajet.depart} ▸ ${formaterKm(d)} km / ${formaterKm(poly.longueurM)} km`;
    if (texte !== this.texteProgression) {
      this.texteProgression = texte;
      this.el.progression.textContent = texte;
      this.el.avance.style.width = `${poly.longueurM > 0 ? (100 * d) / poly.longueurM : 0}%`;
    }
    if (d - this.sauveeM >= SAUVEGARDE_TOUS_LES_M) this.sauver();
  }

  /**
   * Fondu enchaîné : la nouvelle vue (déjà chargée et décodée) apparaît par-dessus l'ancienne, qui est
   * retirée ensuite. Durée du fondu adaptée à l'allure.
   */
  private montrer(im: ImageVue<HTMLImageElement>, vitesseKmh: number): void {
    const { couche } = this.el!;
    const vue: VueRue = im.vue;
    const calque = document.createElement('div');
    calque.className = 'sv-vue';
    calque.dataset.testid = 'sv-image';
    calque.dataset.vue = vue.id;
    calque.dataset.source = vue.source;
    calque.setAttribute('role', 'img');
    calque.setAttribute('aria-label', vue.attribution);
    let contenu: HTMLElement;
    if (vue.pano) {
      // recadrage d'un panorama 360° : fond répété horizontalement ; l'image est déjà décodée en mémoire
      contenu = document.createElement('div');
      contenu.className = 'sv-image sv-pano';
      contenu.style.backgroundImage = `url("${vue.url.replace(/"/g, '%22')}")`;
      contenu.style.backgroundPositionX = `${(decalagePano(im.cap, vue.angle) * 100).toFixed(2)}vw`;
    } else {
      // photo plate : on réutilise l'élément préchargé et décodé (aucune nouvelle requête)
      contenu = im.image!;
      contenu.className = 'sv-image';
      (contenu as HTMLImageElement).alt = '';
    }
    calque.append(contenu);

    const duree = dureeFondu(this.pasM, vitesseKmh);
    calque.style.transitionDuration = `${duree}s`;
    const anciens = Array.from(couche.children) as HTMLElement[];
    anciens.forEach((a) => delete a.dataset.testid);
    couche.append(calque);
    // Force le calcul du style de départ (opacité 0) avant de passer à 1 : sinon le navigateur peut
    // fusionner les deux états et la transition n'a pas lieu (image qui « saute »).
    void calque.offsetWidth;
    calque.classList.add('visible');
    setTimeout(() => anciens.forEach((a) => a.remove()), duree * 1000 + 200);

    this.zoome = contenu;
    this.zoomCourant = 1;
    contenu.style.transform = 'scale(1)';
    this.crediter(vue);
    this.affichee = im;
  }

  /** Zoom lent de la vue affichée selon la distance parcourue depuis son début (impression d'avancer). */
  private zoomer(d: number, lecteur: LecteurVues<HTMLImageElement>): void {
    const im = this.affichee;
    if (!im || !this.zoome) return;
    const suivante = lecteur.vueSuivanteApres(im.d);
    const longueur = Math.max(this.pasM, (suivante ?? im.d + this.pasM) - im.d);
    const z = facteurZoom(d - im.d, longueur, this.reduit);
    if (Math.abs(z - this.zoomCourant) < 0.0005) return;
    this.zoomCourant = z;
    this.zoome.style.transform = `scale(${z.toFixed(4)})`;
  }

  /** Attribution de la vue (avec lien vers le fournisseur s'il en a un) et de l'itinéraire. */
  private crediter(vue: VueRue): void {
    const credits = this.el!.credits;
    credits.replaceChildren();
    if (vue.lien) {
      const a = document.createElement('a');
      a.href = vue.lien;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = vue.attribution;
      credits.append(a);
    } else {
      credits.append(vue.attribution);
    }
    credits.append(` · ${CREDIT_ITINERAIRE}`);
  }

  private alerter(texte: string, dureeS = DUREE_ALERTE_S): void {
    this.alerte = texte;
    this.alerteRestanteS = dureeS;
    this.message(texte);
  }

  private message(texte: string): void {
    if (!this.el || texte === this.texteMessage) return;
    this.texteMessage = texte;
    this.el.message.textContent = texte;
    this.el.message.hidden = !texte;
  }

  private sauver(): void {
    if (!this.trajet) return;
    ecrireProgression(this.stockage, this.trajet.id, this.positionM);
    this.sauveeM = this.positionM;
  }

  resultat(): ResultatStreetView | undefined {
    if (!this.trajet || !this.poly) return undefined;
    return {
      type: 'streetview',
      trajet: nomTrajet(this.trajet),
      gainM: Math.round(this.positionM - this.departM),
      parcoursM: Math.round(this.positionM),
      totalM: Math.round(this.poly.longueurM),
    };
  }

  detruire(): void {
    this.detruit = true;
    this.lecteur?.arreter();
    this.sauver();
    this.el?.couche.replaceChildren(); // libère les images de la mémoire
  }
}
