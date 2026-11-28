import {
  ecrireCleApi,
  ecrireJetonMapillary,
  jetonMapillaryPlausible,
  lireJetonMapillary,
  ecrirePas,
  imagesDuJour,
  imagesDuMois,
  lirePlafondsGoogle,
  lireCleApi,
  lirePas,
  PAS_POSSIBLES,
  type PasM,
  type Stockage,
} from '../streetview/reglages';
import { monterChoixTrajet } from './choix-trajet';

type Fetch = (url: string) => Promise<Response>;

const QUOTA_GRATUIT = 10_000;

/**
 * Panneau « Réglages Street View » de l'accueil : jeton Mapillary et clé Google optionnels (gardés sur
 * l'appareil seulement), trajet, pas entre deux images, progression et compteur d'images Google du mois.
 * `verifier()` renvoie ce qui manque pour démarrer, ou null.
 */
export function monterReglagesStreetView(
  hote: HTMLElement,
  s: Stockage,
  f: Fetch = (url) => fetch(url),
): { verifier(): string | null; rafraichir(): void } {
  hote.innerHTML = `
    <section class="sv-reglages" data-testid="sv-reglages">
      <h2>Réglages Street View</h2>
      <ul class="sv-sources" data-testid="sv-sources">
        <li id="sv-etat-mapillary"></li>
        <li>Panoramax : toujours actif, sans clé.</li>
        <li id="sv-etat-cle"></li>
      </ul>
      <p class="sv-note sv-conseil" id="sv-conseil" data-testid="sv-conseil"></p>
      <label class="sv-ligne">Jeton Mapillary
        <input type="password" id="sv-mapillary" data-testid="sv-mapillary" autocomplete="off" spellcheck="false" placeholder="MLY|…" />
      </label>
      <details class="sv-aide">
        <summary>Obtenir un jeton Mapillary (gratuit)</summary>
        <ol>
          <li>Crée un compte gratuit sur <b>mapillary.com</b> (ou connecte-toi).</li>
          <li>Ouvre <code>https://www.mapillary.com/dashboard/developers</code> → <b>Register application</b>.</li>
          <li>Nom et description au choix (ex. « Running Ludique »), site <code>https://checkmydev.github.io/RunningLudique/</code>, autorisation « Read » suffit.</li>
          <li>Copie le <b>Client Token</b> (il commence par <code>MLY|</code>) et colle-le ci-dessus : il reste sur cet appareil.</li>
        </ol>
      </details>
      <details class="sv-aide">
        <summary>Google Street View (optionnel, compte de facturation requis)</summary>
        <label class="sv-ligne">Clé Google Maps
          <input type="password" id="sv-cle" data-testid="sv-cle" autocomplete="off" spellcheck="false" placeholder="AIza…" />
        </label>
        <p class="sv-note" data-testid="sv-compteur"></p>
        <ol>
          <li>Sur <b>console.cloud.google.com</b>, crée un projet et active la facturation (la tranche gratuite couvre l’usage normal).</li>
          <li>« API et services » → « Bibliothèque » : active <b>Street View Static API</b>.</li>
          <li>« Identifiants » → « Créer des identifiants » → « Clé API ».</li>
          <li>Restrictions de l’application : <b>Sites web (référents HTTP)</b> → <code>https://checkmydev.github.io/*</code> et <code>http://localhost:*</code>.</li>
          <li>Restrictions d’API : <b>Street View Static API</b> uniquement.</li>
          <li>« Quotas » de Street View Static API : plafonne les requêtes par jour (ex. 300).</li>
          <li>Colle la clé ci-dessus : elle reste sur cet appareil, jamais envoyée ailleurs qu’à Google.</li>
        </ol>
      </details>
      <div class="sv-trajet-choix" id="sv-trajet-hote"></div>
      <label class="sv-ligne">Une image tous les
        <select id="sv-pas" data-testid="sv-pas">${PAS_POSSIBLES.map((p) => `<option value="${p}">${p} m</option>`).join('')}</select>
      </label>
    </section>`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => hote.querySelector<T>(`#${id}`)!;
  const champCle = q<HTMLInputElement>('sv-cle');
  const pas = q<HTMLSelectElement>('sv-pas');

  const champMapillary = q<HTMLInputElement>('sv-mapillary');
  const majCle = () => {
    const jeton = lireJetonMapillary(s);
    q('sv-etat-mapillary').textContent = !jeton
      ? 'Mapillary : pas de jeton.'
      : jetonMapillaryPlausible(jeton)
        ? 'Mapillary : jeton présent, utilisé en premier.'
        : 'Mapillary : jeton présent mais inattendu (doit commencer par « MLY| »).';
    q('sv-etat-cle').textContent = lireCleApi(s)
      ? 'Google : clé présente, utilisée en dernier recours.'
      : 'Google : pas de clé (optionnel).';
    q('sv-conseil').textContent = jeton
      ? ''
      : 'Sans jeton, seules les images Panoramax sont utilisées : en Belgique, la couverture est bien meilleure avec Mapillary.';
  };
  champMapillary.value = lireJetonMapillary(s);
  champMapillary.oninput = () => {
    ecrireJetonMapillary(s, champMapillary.value);
    majCle();
  };
  champCle.value = lireCleApi(s);
  champCle.oninput = () => {
    ecrireCleApi(s, champCle.value);
    majCle();
  };
  majCle();

  const trajet = monterChoixTrajet(q('sv-trajet-hote'), s, f, 'sv');

  pas.value = String(lirePas(s));
  pas.onchange = () => ecrirePas(s, Number(pas.value) as PasM);

  const maintenant = new Date();
  const fr = (x: number) => x.toLocaleString('fr-BE');
  const plafonds = lirePlafondsGoogle(s);
  hote.querySelector('[data-testid="sv-compteur"]')!.textContent =
    `≈ ${fr(imagesDuMois(s, maintenant))} images Google ce mois-ci, ${fr(imagesDuJour(s, maintenant))} aujourd’hui. ` +
    `Plafonds : ${fr(plafonds.jour)} / jour et ${fr(plafonds.mois)} / mois (gratuit jusqu’à ${fr(QUOTA_GRATUIT)} / mois) ; ` +
    'au-delà, Google n’est plus utilisé.';

  return {
    verifier: () => trajet.verifier('Street View'),
    rafraichir: () => trajet.rafraichir(),
  };
}
