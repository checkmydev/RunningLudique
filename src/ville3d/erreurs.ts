/** Messages d'erreur et attributions du mode « Ville en 3D » (fonctions pures). */

/** Code HTTP trouvé dans un message d'erreur de 3d-tiles-renderer (« …error code 401 », « Status 403 »…), sinon null. */
export function codeHttp(message: string): number | null {
  const m = /\b(?:code|status)\D{0,3}([45]\d\d)\b/i.exec(message) ?? /\b([45]\d\d)\b/.exec(message);
  return m ? Number(m[1]) : null;
}

/**
 * Message pour l'utilisateur quand le chargement échoue.
 * `racine` : l'échec porte sur le jeton / la ressource (premier appel à Cesium ion), sinon sur une tuile.
 */
export function messageErreurTuiles(erreur: unknown, racine: boolean, url = ''): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur ?? '');
  const code = codeHttp(texte);
  // racine Google (après Cesium ion) : la clé fournie par Cesium ion est refusée ou à court de quota
  // (l’erreur remonte par le greffon Cesium ion, avec « GoogleCloudAuth » dans son message)
  if (racine && /googleapis\.com|GoogleCloud/.test(`${url} ${texte}`)) racine = false;
  if (racine) {
    if (code === 401) return 'Ville 3D : jeton Cesium ion refusé (invalide ou expiré). Vérifie-le dans les réglages.';
    if (code === 403) return 'Ville 3D : accès refusé par Cesium ion (URL non autorisée pour ce jeton, ou portée insuffisante).';
    if (code === 404) return 'Ville 3D : ressource introuvable — ajoute « Google Photorealistic 3D Tiles » (2275207) à ton compte Cesium ion.';
    if (code === 429) return 'Ville 3D : quota Cesium ion atteint. Réessaie plus tard.';
    if (code !== null) return `Ville 3D : Cesium ion indisponible (erreur ${code}).`;
    return 'Ville 3D : impossible de joindre Cesium ion (réseau ?). La séance continue.';
  }
  if (code === 429 || code === 403) return 'Ville 3D : quota des tuiles Google atteint — la ville ne se charge plus. La séance continue.';
  if (code !== null) return `Ville 3D : des tuiles ne se chargent pas (erreur ${code}). La séance continue.`;
  return 'Ville 3D : des tuiles ne se chargent pas (réseau ?). La séance continue.';
}

export interface Attribution {
  type: string;
  value: unknown;
}

const ENTITES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Texte brut d'un fragment HTML (balises retirées, entités courantes décodées) : affiché via textContent. */
export function texteBrut(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITES[e])
    .replace(/\s+/g, ' ')
    .trim();
}

export const CREDIT_CESIUM = '© Cesium ion';
export const CREDIT_ITINERAIRE = 'Itinéraire © OpenStreetMap';

/**
 * Ligne d'attributions des données affichées (texte seulement, sans doublon) : ce que rapportent les tuiles
 * visibles (fournisseurs d'images…), puis Cesium ion et l'itinéraire. Le mot « Google » (logo exigé) est
 * toujours affiché à part, devant cette ligne.
 */
export function texteAttributions(liste: readonly Attribution[]): string {
  const morceaux: string[] = [];
  for (const a of liste) {
    if (a.type === 'image' || typeof a.value !== 'string') continue; // logos : remplacés par « Google » en texte
    const t = a.type === 'html' ? texteBrut(a.value) : a.value.trim();
    for (const partie of t.split(/\s*;\s*/)) {
      // « Google » est affiché à part, en tête (logo en texte) : pas de doublon
      if (partie && partie !== 'Google' && !morceaux.includes(partie)) morceaux.push(partie);
    }
  }
  return [...morceaux, CREDIT_CESIUM, CREDIT_ITINERAIRE].join(' · ');
}
