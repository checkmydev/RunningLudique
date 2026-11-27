/**
 * Réglages et progression du mode Street View, gardés dans le `localStorage` de l'appareil uniquement.
 * On n'y stocke JAMAIS d'image Google (conditions d'utilisation) : seulement la clé de l'utilisateur,
 * des réglages, la géométrie du trajet (données OpenStreetMap) et des distances.
 */

/** Sous-ensemble de `Storage`, injectable dans les tests. */
export interface Stockage {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
  removeItem(cle: string): void;
}

/** `localStorage` protégé : en navigation privée ou stockage bloqué, repli en mémoire pour la session. */
export function stockageLocal(): Stockage {
  const memoire = new Map<string, string>();
  const ls = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  return {
    getItem(cle) {
      try {
        const v = ls()?.getItem(cle);
        if (v !== null && v !== undefined) return v;
      } catch {
        // ignoré : repli mémoire
      }
      return memoire.get(cle) ?? null;
    },
    setItem(cle, valeur) {
      memoire.set(cle, valeur);
      try {
        ls()?.setItem(cle, valeur);
      } catch {
        // quota dépassé ou stockage bloqué : la valeur reste en mémoire
      }
    },
    removeItem(cle) {
      memoire.delete(cle);
      try {
        ls()?.removeItem(cle);
      } catch {
        // ignoré
      }
    },
  };
}

let partage: Stockage | null = null;
/** Stockage commun à l'accueil et au mode (le repli mémoire doit être le même pour les deux). */
export function stockageStreetView(): Stockage {
  partage ??= stockageLocal();
  return partage;
}

const P = 'running-ludique.sv.';
export const CLES = {
  cleApi: `${P}cle`,
  jetonMapillary: `${P}mapillary`,
  pas: `${P}pas`,
  choix: `${P}trajet`,
  perso: `${P}perso`,
  progression: `${P}progression`,
  compteur: `${P}compteur`,
  compteurJour: `${P}compteur-jour`,
  plafondJour: `${P}plafond-jour`,
  plafondMois: `${P}plafond-mois`,
  cacheTrajet: (id: string) => `${P}cache.${id}`,
} as const;

export const PAS_POSSIBLES = [5, 10, 20] as const;
export type PasM = (typeof PAS_POSSIBLES)[number];

export type ChoixTrajet = 'bxl-paris' | 'perso';

export interface TrajetPerso {
  depart: string;
  arrivee: string;
}

function lireJson<T>(s: Stockage, cle: string): T | null {
  const brut = s.getItem(cle);
  if (!brut) return null;
  try {
    return JSON.parse(brut) as T;
  } catch {
    return null;
  }
}

export function lireCleApi(s: Stockage): string {
  return (s.getItem(CLES.cleApi) ?? '').trim();
}

export function ecrireCleApi(s: Stockage, cle: string): void {
  const propre = cle.trim();
  if (propre) s.setItem(CLES.cleApi, propre);
  else s.removeItem(CLES.cleApi);
}

/** Jeton client Mapillary (« MLY|… »), gardé sur l'appareil uniquement. */
export function lireJetonMapillary(s: Stockage): string {
  return (s.getItem(CLES.jetonMapillary) ?? '').trim();
}

export function ecrireJetonMapillary(s: Stockage, jeton: string): void {
  const propre = jeton.trim();
  if (propre) s.setItem(CLES.jetonMapillary, propre);
  else s.removeItem(CLES.jetonMapillary);
}

/** Le jeton ressemble-t-il à un « Client Token » Mapillary ? (simple aide à la saisie) */
export function jetonMapillaryPlausible(jeton: string): boolean {
  return /^MLY\|\d+\|[A-Za-z0-9]+$/.test(jeton.trim());
}

export function lirePas(s: Stockage): PasM {
  const n = Number(s.getItem(CLES.pas));
  return (PAS_POSSIBLES as readonly number[]).includes(n) ? (n as PasM) : 10;
}

export function ecrirePas(s: Stockage, pas: PasM): void {
  s.setItem(CLES.pas, String(pas));
}

export function lireChoix(s: Stockage): ChoixTrajet {
  return s.getItem(CLES.choix) === 'perso' ? 'perso' : 'bxl-paris';
}

export function ecrireChoix(s: Stockage, choix: ChoixTrajet): void {
  s.setItem(CLES.choix, choix);
}

export function lirePerso(s: Stockage): TrajetPerso {
  const v = lireJson<Partial<TrajetPerso>>(s, CLES.perso);
  return { depart: typeof v?.depart === 'string' ? v.depart : '', arrivee: typeof v?.arrivee === 'string' ? v.arrivee : '' };
}

export function ecrirePerso(s: Stockage, perso: TrajetPerso): void {
  s.setItem(CLES.perso, JSON.stringify(perso));
}

/** Identifiant stable d'un trajet perso, d'après les textes saisis (casse et espaces ignorés). */
export function idTrajetPerso(perso: TrajetPerso): string {
  const norme = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
  return `perso:${norme(perso.depart)}|${norme(perso.arrivee)}`;
}

// --- Progression le long des trajets -------------------------------------------------------------

/** Distance déjà parcourue sur un trajet (m), 0 si inconnue. */
export function lireProgression(s: Stockage, idTrajet: string): number {
  const toutes = lireJson<Record<string, unknown>>(s, CLES.progression) ?? {};
  const d = toutes[idTrajet];
  return typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : 0;
}

export function ecrireProgression(s: Stockage, idTrajet: string, distanceM: number): void {
  const toutes = lireJson<Record<string, number>>(s, CLES.progression) ?? {};
  toutes[idTrajet] = Math.max(0, Math.round(distanceM));
  s.setItem(CLES.progression, JSON.stringify(toutes));
}

/** Le trajet est-il fini ? (progression arrondie au mètre : tolérance de 1 m) */
export function trajetTermine(faitM: number, longueurM: number): boolean {
  return longueurM > 0 && faitM >= longueurM - 1;
}

export function recommencerTrajet(s: Stockage, idTrajet: string): void {
  ecrireProgression(s, idTrajet, 0);
}

/**
 * Nouvelle position sur le trajet après une séance : départ + distance courue, bornée à la longueur du trajet.
 */
export function avancerSurTrajet(departM: number, couruM: number, longueurM: number): number {
  return Math.min(longueurM, Math.max(0, departM) + Math.max(0, couruM));
}

// --- Compteur mensuel d'images Google Static (les autres fournisseurs n'ont pas de quota payant) -----------------------------------------------------------

/** Mois calendaire local, « AAAA-MM ». */
export function cleMois(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

interface Compteur {
  mois: string;
  n: number;
}

/** Images demandées à Google pendant le mois de `date` (0 au changement de mois). */
export function imagesDuMois(s: Stockage, date: Date): number {
  const c = lireJson<Compteur>(s, CLES.compteur);
  return c && c.mois === cleMois(date) && Number.isFinite(c.n) ? c.n : 0;
}

/** Jour calendaire local, « AAAA-MM-JJ ». */
export function cleJour(date: Date): string {
  return `${cleMois(date)}-${String(date.getDate()).padStart(2, '0')}`;
}

interface CompteurJour {
  jour: string;
  n: number;
}

/** Images demandées à Google pendant le jour de `date` (0 au changement de jour). */
export function imagesDuJour(s: Stockage, date: Date): number {
  const c = lireJson<CompteurJour>(s, CLES.compteurJour);
  return c && c.jour === cleJour(date) && Number.isFinite(c.n) ? c.n : 0;
}

/** Compte `n` images Google (jour et mois) ; renvoie le total du mois. */
export function compterImages(s: Stockage, n: number, date: Date): number {
  const total = imagesDuMois(s, date) + n;
  s.setItem(CLES.compteur, JSON.stringify({ mois: cleMois(date), n: total } satisfies Compteur));
  const jour = imagesDuJour(s, date) + n;
  s.setItem(CLES.compteurJour, JSON.stringify({ jour: cleJour(date), n: jour } satisfies CompteurJour));
  return total;
}

/** Plafonds d'images Google par défaut : sous la tranche gratuite (10 000 / mois). */
export const PLAFONDS_GOOGLE = { jour: 300, mois: 9000 } as const;

/** Plafonds en vigueur (surchargeables dans le stockage local, sinon valeurs par défaut). */
export function lirePlafondsGoogle(s: Stockage): { jour: number; mois: number } {
  const lire = (cle: string, defaut: number) => {
    const v = Number(s.getItem(cle));
    return Number.isInteger(v) && v > 0 ? v : defaut;
  };
  return { jour: lire(CLES.plafondJour, PLAFONDS_GOOGLE.jour), mois: lire(CLES.plafondMois, PLAFONDS_GOOGLE.mois) };
}

/** Peut-on encore demander une image Google aujourd'hui et ce mois-ci ? */
export function googleSousPlafond(s: Stockage, date: Date): boolean {
  const p = lirePlafondsGoogle(s);
  return imagesDuJour(s, date) < p.jour && imagesDuMois(s, date) < p.mois;
}
