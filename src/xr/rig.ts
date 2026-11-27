/**
 * Mouvements du joueur dans le casque (première personne). Confort avant tout : on ne déplace la tête
 * que latéralement (changement de couloir) et très peu en hauteur (saut), toujours sans à-coup.
 */

/** Hauteur maximale de la « levée » du point de vue pendant un saut (le coureur, lui, saute 1,8 m). */
export const LEVEE_MAX_M = 0.35;

/** Levée du point de vue selon l'avancement du saut (0 → 1), nulle au sol ; pentes nulles aux extrémités. */
export function leveeSaut(phase: number | null): number {
  if (phase === null) return 0;
  const s = Math.sin(Math.PI * Math.min(1, Math.max(0, phase)));
  return LEVEE_MAX_M * s * s;
}

/** État d'un ressort amorti (valeur et vitesse), modifié sur place. */
export interface Amorti {
  valeur: number;
  vitesse: number;
}

/** Temps de lissage : le couloir voisin est atteint en ~0,25 s, sans dépassement. */
const LISSAGE_S = 0.08;

/**
 * Ressort à amortissement critique (« SmoothDamp ») : démarre et s'arrête en douceur,
 * ne dépasse pas la cible, suit aussi une cible qui bouge.
 */
export function amortir(e: Amorti, cible: number, dt: number, lissageS = LISSAGE_S): Amorti {
  const omega = 2 / lissageS;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ecart = e.valeur - cible;
  const temp = (e.vitesse + omega * ecart) * dt;
  e.vitesse = (e.vitesse - omega * temp) * exp;
  let valeur = cible + (ecart + temp) * exp;
  // Pas de dépassement (possible avec de grandes images) : on s'arrête sur la cible.
  if (cible - e.valeur > 0 === valeur > cible) {
    valeur = cible;
    e.vitesse = 0;
  }
  e.valeur = valeur;
  return e;
}
