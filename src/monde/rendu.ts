import * as THREE from 'three';

/**
 * Le moteur de rendu unique de l'appli : créé à la première course, jamais détruit.
 * Un seul contexte WebGL pour toutes les courses (pas de contexte perdu ni de rendus fantômes)
 * et un seul `renderer.xr` pour les sessions WebXR (Quest).
 */
let moteur: THREE.WebGLRenderer | null = null;

/** Vrai si le navigateur sait créer un contexte WebGL (le contexte d'essai est aussitôt rendu). */
function webglDisponible(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

/** Le moteur partagé, ou null si WebGL est indisponible ou refusé (la séance continue alors sans 3D). */
export function obtenirMoteur(): THREE.WebGLRenderer | null {
  if (moteur) return moteur;
  if (!webglDisponible()) return null;
  try {
    // `alpha` : fond transparent possible en passthrough ; l'affichage normal remplit le fond (ciel).
    const m = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    m.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    m.xr.enabled = true;
    m.domElement.id = 'scene';
    moteur = m;
  } catch {
    return null;
  }
  return moteur;
}
