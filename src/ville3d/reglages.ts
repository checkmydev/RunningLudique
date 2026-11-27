/**
 * Réglages du mode « Ville en 3D », gardés dans le `localStorage` de l'appareil uniquement (jamais dans le dépôt).
 * Le trajet et la progression sont ceux du mode Street View (mêmes clés) : un trajet se court dans l'un ou l'autre mode.
 * Aucune tuile 3D n'est jamais stockée (conditions Google) : seulement le jeton et le choix de vue.
 */
import type { Stockage } from '../streetview/reglages';
import type { VueVille } from './suivi';

const P = 'running-ludique.v3d.';
export const CLES_VILLE = {
  jeton: `${P}jeton`,
  vue: `${P}vue`,
} as const;

/** Ressource « Google Photorealistic 3D Tiles » dans Cesium ion. */
export const ASSET_GOOGLE_3D = '2275207';

export function lireJetonCesium(s: Stockage): string {
  try {
    return (s.getItem(CLES_VILLE.jeton) ?? '').trim();
  } catch {
    return '';
  }
}

export function ecrireJetonCesium(s: Stockage, jeton: string): void {
  const propre = jeton.trim();
  try {
    if (propre) s.setItem(CLES_VILLE.jeton, propre);
    else s.removeItem(CLES_VILLE.jeton);
  } catch {
    // stockage indisponible : rien à faire
  }
}

/** Les jetons Cesium ion sont des JWT (« eyJ… », trois parties séparées par des points) : simple aide à la saisie. */
export function jetonCesiumPlausible(jeton: string): boolean {
  return /^eyJ[\w-]*\.[\w-]+\.[\w-]+$/.test(jeton.trim());
}

export function lireVue(s: Stockage): VueVille {
  try {
    return s.getItem(CLES_VILLE.vue) === 'coureur' ? 'coureur' : 'drone';
  } catch {
    return 'drone';
  }
}

export function ecrireVue(s: Stockage, vue: VueVille): void {
  try {
    s.setItem(CLES_VILLE.vue, vue);
  } catch {
    // ignoré
  }
}
