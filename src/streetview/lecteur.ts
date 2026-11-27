import type { PointOriente, Polyligne } from './geo';
import type { ContexteRecherche, VueRue } from './fournisseurs';

export interface ImageVue<T> {
  /** Distance sur le trajet (m) où cette vue commence. */
  d: number;
  /** Cap du trajet à cet endroit (sert à recadrer un panorama 360°). */
  cap: number;
  vue: VueRue;
  /** « attente » : chargement différé jusqu'à l'approche du pas (images payantes). */
  etat: 'attente' | 'chargement' | 'prete' | 'erreur';
  /** Objet image du navigateur (mémoire seulement, jamais stocké). */
  image?: T;
}

/** Image à montrer à la distance `d` : la dernière prête dont le début est atteint. */
export function choisirImage<T>(images: ReadonlyArray<ImageVue<T>>, d: number): ImageVue<T> | null {
  let choisie: ImageVue<T> | null = null;
  for (const im of images) {
    if (im.d > d) break;
    if (im.etat === 'prete') choisie = im;
  }
  return choisie;
}

/**
 * Garde une vue si elle diffère de la précédente retenue (sinon la même image se répète).
 * `null` = rien à cet endroit chez aucun fournisseur : le pas est sauté.
 */
export function retenirVue(vue: VueRue | null, idPrecedent: string | null): boolean {
  return !!vue && vue.id !== idPrecedent;
}

export type EtatLecteur = 'ok' | 'reseau' | 'images-refusees';

export interface OptionsLecteur<T> {
  trajet: Polyligne;
  pasM: number;
  /** Cherche une vue pour un point (fournisseurs avec repli). Rejette si le réseau est indisponible. */
  chercher: (p: PointOriente, ctx: ContexteRecherche) => Promise<VueRue | null>;
  /** Charge une image (le navigateur la garde en mémoire) ; rejette si elle est refusée. */
  charger: (url: string) => Promise<T>;
  /** Appelé à chaque image demandée (compteur pour Google). */
  surRequeteImage?: (vue: VueRue) => void;
  /**
   * Vues à ne pas précharger (Google, payant) : leur image n'est demandée qu'à un pas de l'endroit où
   * elle s'affiche, pour ne jamais payer une image que le coureur ne verra pas.
   */
  differer?: (vue: VueRue) => boolean;
  /** Vues retenues d'avance (préchargées). */
  avanceImages?: number;
  /** Distance maximale sondée en avant de la position. */
  avanceMaxM?: number;
  /** Recherches simultanées au plus. */
  enVolMax?: number;
  attendre?: (ms: number) => Promise<void>;
}

const ERREURS_IMAGE_MAX = 5;
const ERREURS_RESEAU_MAX = 3;
/** Nouvelles tentatives d'un pas en échec avant de l'abandonner (traité comme « rien ici »). */
export const RELANCES_MAX = 2;

/**
 * Fait avancer les vues avec la distance : cherche les pas à venir (quelques recherches en parallèle,
 * résultats appliqués dans l'ordre), saute les pas sans image et les doublons, précharge les images.
 * Rien n'est persisté.
 */
export class LecteurVues<T> {
  private readonly images: ImageVue<T>[] = [];
  private readonly resultats = new Map<number, VueRue | null>();
  /** Pas dont la recherche a échoué (réseau), relancés en priorité. */
  private readonly aRelancer = new Set<number>();
  /** Échecs par pas, pour ne pas bloquer la file sur un pas qui échoue toujours. */
  private readonly echecs = new Map<number, number>();
  /** Prochain pas à lancer / à appliquer. */
  private prochainPas: number;
  private pasAAppliquer: number;
  private idPrecedent: string | null = null;
  /** Séquence de la dernière vue retenue (continuité visuelle d'un pas à l'autre). */
  private derniereSequence: string | undefined;
  private dCourante: number;
  private enVol = 0;
  private enPause = false;
  private arrete = false;
  private erreursImage = 0;
  private erreursReseau = 0;
  /** Distance jusqu'où les pas ont été cherchés. */
  private chercheJusqua = -1;
  etat: EtatLecteur = 'ok';

  constructor(
    private readonly o: OptionsLecteur<T>,
    departM: number,
  ) {
    this.dCourante = departM;
    this.prochainPas = this.pasAAppliquer = Math.floor(departM / o.pasM);
  }

  /** À appeler à chaque image avec la distance courante sur le trajet. */
  avancer(d: number): void {
    this.dCourante = d;
    // le coureur a dépassé la recherche (très rapide, ou reprise) : on ne cherche plus derrière lui
    const pasCourant = Math.floor(d / this.o.pasM);
    if (this.pasAAppliquer < pasCourant) {
      for (const k of this.resultats.keys()) if (k < pasCourant) this.resultats.delete(k);
      for (const k of this.aRelancer) if (k < pasCourant) this.aRelancer.delete(k);
      for (const k of this.echecs.keys()) if (k < pasCourant) this.echecs.delete(k);
      this.pasAAppliquer = pasCourant;
      this.prochainPas = Math.max(this.prochainPas, pasCourant);
      this.appliquer();
    }
    // libère les vues dépassées (garde l'image affichée)
    const actuelle = choisirImage(this.images, d);
    while (this.images.length > 1 && this.images[0] !== actuelle && this.images[0].d < d) this.images.shift();
    this.chargerProches();
    this.lancer();
  }

  imageA(d: number): ImageVue<T> | null {
    return choisirImage(this.images, d);
  }

  /** Début de la première vue retenue après `d` (sert à doser le zoom), ou null si aucune encore. */
  vueSuivanteApres(d: number): number | null {
    return this.images.find((im) => im.d > d)?.d ?? null;
  }

  /** Vrai quand les pas autour de `d` ont été cherchés sans aucune image depuis `seuilM`. */
  sansImage(d: number, seuilM: number): boolean {
    if (this.chercheJusqua < d) return false; // pas encore cherché : on attend
    const im = choisirImage(this.images, d);
    return !im || d - im.d > seuilM;
  }

  arreter(): void {
    this.arrete = true;
  }

  private besoin(): boolean {
    const avanceImages = this.o.avanceImages ?? 5;
    const avanceMaxM = this.o.avanceMaxM ?? 400;
    const dPas = this.prochainPas * this.o.pasM;
    if (dPas > this.o.trajet.longueurM) return false;
    if (dPas <= this.dCourante) return true;
    const devant = this.images.filter((im) => im.d > this.dCourante).length;
    return devant < avanceImages && dPas - this.dCourante <= avanceMaxM;
  }

  private lancer(): void {
    const max = this.o.enVolMax ?? 4;
    while (!this.arrete && !this.enPause && this.enVol < max && (this.aRelancer.size > 0 || this.besoin())) {
      let pas: number;
      if (this.aRelancer.size > 0) {
        pas = Math.min(...this.aRelancer);
        this.aRelancer.delete(pas);
      } else {
        pas = this.prochainPas++;
      }
      const pt = this.o.trajet.pointA(pas * this.o.pasM);
      this.enVol++;
      this.o
        .chercher(pt, { sequence: this.derniereSequence })
        .then(
          (v) => {
            this.erreursReseau = 0;
            if (this.etat === 'reseau') this.etat = 'ok';
            return v;
          },
          () => {
            this.erreursReseau++;
            return 'erreur' as const;
          },
        )
        .then(async (r) => {
          this.enVol--;
          if (this.arrete) return;
          if (pas >= this.pasAAppliquer) {
            if (r === 'erreur') {
              const n = (this.echecs.get(pas) ?? 0) + 1;
              this.echecs.set(pas, n);
              // à refaire (un trou réseau n'efface pas les images), mais pas indéfiniment
              if (n > RELANCES_MAX) this.resultats.set(pas, null);
              else this.aRelancer.add(pas);
            } else {
              this.resultats.set(pas, r);
            }
          }
          this.appliquer();
          if (this.erreursReseau >= ERREURS_RESEAU_MAX && !this.enPause) {
            // réseau coupé : on patiente au lieu d'enchaîner les échecs
            this.etat = 'reseau';
            this.enPause = true;
            await (this.o.attendre ?? ((ms) => new Promise<void>((ok) => setTimeout(ok, ms))))(3000);
            this.enPause = false;
            this.erreursReseau = 0;
          }
          this.lancer();
        });
    }
  }

  /** Applique dans l'ordre les résultats arrivés (les recherches parallèles peuvent finir en désordre). */
  private appliquer(): void {
    while (this.resultats.has(this.pasAAppliquer)) {
      const pas = this.pasAAppliquer++;
      const r = this.resultats.get(pas)!;
      this.resultats.delete(pas);
      this.echecs.delete(pas);
      this.chercheJusqua = Math.max(this.chercheJusqua, pas * this.o.pasM);
      if (retenirVue(r, this.idPrecedent)) this.retenir(pas * this.o.pasM, r!);
    }
    this.chargerProches();
  }

  /** Lance le chargement des vues différées dont le pas est atteint ou est le suivant. */
  private chargerProches(): void {
    for (const im of this.images) {
      if (im.d > this.dCourante + this.o.pasM) break;
      if (im.etat === 'attente') this.charger(im);
    }
  }

  private retenir(d: number, vue: VueRue): void {
    this.idPrecedent = vue.id;
    this.derniereSequence = vue.sequence;
    const im: ImageVue<T> = { d, cap: this.o.trajet.pointA(d).cap, vue, etat: 'attente' };
    this.images.push(im);
    if (!this.o.differer?.(vue)) this.charger(im);
  }

  private charger(im: ImageVue<T>): void {
    im.etat = 'chargement';
    this.o.surRequeteImage?.(im.vue);
    this.o.charger(im.vue.url).then(
      (image) => {
        im.image = image;
        im.etat = 'prete';
        this.erreursImage = 0;
        if (this.etat === 'images-refusees') this.etat = 'ok';
      },
      () => {
        im.etat = 'erreur';
        this.erreursImage++;
        if (this.erreursImage >= ERREURS_IMAGE_MAX) this.etat = 'images-refusees';
      },
    );
  }
}

export function messageEtat(etat: EtatLecteur): string | null {
  switch (etat) {
    case 'reseau':
      return 'Réseau indisponible : nouvelles tentatives en cours…';
    case 'images-refusees':
      return 'Les images ne se chargent pas (réseau, jeton ou quota). La course continue.';
    default:
      return null;
  }
}
