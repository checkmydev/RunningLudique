import type { Stockage } from '../streetview/reglages';
import {
  ecrireJetonCesium,
  ecrireVue,
  JETON_CESIUM_INTEGRE,
  jetonCesiumEffectif,
  jetonCesiumPlausible,
  lireJetonCesium,
  lireVue,
} from '../ville3d/reglages';
import { monterChoixTrajet } from './choix-trajet';

type Fetch = (url: string) => Promise<Response>;

export const SANS_JETON_CESIUM =
  'Ville en 3D : colle d’abord ton jeton Cesium ion (gratuit) dans les réglages ci-dessus.';

/**
 * Panneau « Réglages Ville en 3D » de l'accueil : jeton Cesium ion (gardé sur l'appareil seulement),
 * trajet (commun avec Street View) et vue (drone / coureur). `verifier()` renvoie ce qui manque, ou null.
 */
export function monterReglagesVille3D(
  hote: HTMLElement,
  s: Stockage,
  f: Fetch = (url) => fetch(url),
): { verifier(): string | null; rafraichir(): void } {
  hote.innerHTML = `
    <section class="sv-reglages" data-testid="v3d-reglages">
      <h2>Réglages Ville en 3D</h2>
      <p class="sv-note">La ville en 3D photoréaliste de Google, chargée via ton compte gratuit Cesium ion. Le coureur suit le même trajet qu’en Street View.</p>
      <div class="sv-ligne">
        <label for="v3d-jeton">Jeton Cesium ion</label>
        <input type="password" id="v3d-jeton" data-testid="v3d-jeton" autocomplete="off" spellcheck="false" placeholder="eyJ…" />
        <button type="button" id="v3d-effacer-jeton" data-testid="v3d-effacer-jeton">Effacer</button>
      </div>
      <p class="sv-note" id="v3d-etat-jeton" data-testid="v3d-etat-jeton"></p>
      <details class="sv-aide">
        <summary>Obtenir un jeton Cesium ion (gratuit)</summary>
        <ol>
          <li>Crée un compte gratuit : <code>https://ion.cesium.com/signup</code>.</li>
          <li>Ajoute la ressource « Google Photorealistic 3D Tiles » à ton compte : <code>https://ion.cesium.com/assetdepot/2275207</code> → <b>Add to my assets</b>.</li>
          <li>Crée un jeton sur <code>https://ion.cesium.com/tokens</code> : portée <b>assets:read</b> seulement, limité à la ressource <b>2275207</b>, URL autorisée <code>https://checkmydev.github.io</code>.</li>
          <li>Copie le jeton (il commence par <code>eyJ</code>) et colle-le ci-dessus : il reste sur cet appareil, envoyé seulement à Cesium ion.</li>
        </ol>
      </details>
      <div class="sv-trajet-choix" id="v3d-trajet-hote"></div>
      <fieldset class="v3d-vues">
        <legend>Caméra</legend>
        <label><input type="radio" name="v3d-vue" value="drone" data-testid="v3d-vue-drone" /> Vue drone <small>(derrière et au-dessus du coureur)</small></label>
        <label><input type="radio" name="v3d-vue" value="coureur" data-testid="v3d-vue-coureur" /> Vue coureur <small>(à hauteur des yeux)</small></label>
      </fieldset>
    </section>`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => hote.querySelector<T>(`#${id}`)!;
  const champ = q<HTMLInputElement>('v3d-jeton');
  const etat = q('v3d-etat-jeton');
  const effacer = q<HTMLButtonElement>('v3d-effacer-jeton');
  const majJeton = () => {
    const j = lireJetonCesium(s);
    effacer.disabled = !j;
    etat.textContent = !j
      ? JETON_CESIUM_INTEGRE
        ? 'Jeton intégré au site utilisé (champ facultatif, pour le remplacer).'
        : 'Pas de jeton : le mode ne peut pas démarrer.'
      : jetonCesiumPlausible(j)
        ? 'Jeton saisi sur cet appareil utilisé.'
        : 'Jeton présent mais inattendu (un jeton Cesium ion commence par « eyJ »).';
  };
  champ.oninput = () => {
    ecrireJetonCesium(s, champ.value);
    majJeton();
  };
  // efface le jeton gardé sur l'appareil : le jeton intégré au site (s'il existe) reprend la main
  effacer.onclick = () => {
    ecrireJetonCesium(s, '');
    champ.value = '';
    majJeton();
  };

  const trajet = monterChoixTrajet(q('v3d-trajet-hote'), s, f, 'v3d');
  const radios = hote.querySelectorAll<HTMLInputElement>('input[name="v3d-vue"]');
  radios.forEach((r) => {
    r.onchange = () => {
      if (r.checked) ecrireVue(s, r.value === 'coureur' ? 'coureur' : 'drone');
    };
  });

  const rafraichir = () => {
    champ.value = lireJetonCesium(s);
    majJeton();
    const vue = lireVue(s);
    radios.forEach((r) => (r.checked = r.value === vue));
    trajet.rafraichir();
  };
  rafraichir();

  return {
    verifier() {
      if (!jetonCesiumEffectif(s)) return SANS_JETON_CESIUM;
      return trajet.verifier('Ville en 3D');
    },
    rafraichir,
  };
}
