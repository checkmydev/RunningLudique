import {
  calculerTrajetPerso,
  idTrajetChoisi,
  lireTrajetCache,
  nomTrajet,
} from '../streetview/itineraire';
import {
  ecrireChoix,
  ecrireCleApi,
  ecrireJetonMapillary,
  jetonMapillaryPlausible,
  lireJetonMapillary,
  ecrirePas,
  ecrirePerso,
  imagesDuJour,
  imagesDuMois,
  lirePlafondsGoogle,
  lireChoix,
  lireCleApi,
  lirePas,
  lirePerso,
  lireProgression,
  PAS_POSSIBLES,
  recommencerTrajet,
  trajetTermine,
  type PasM,
  type Stockage,
} from '../streetview/reglages';
import { Polyligne } from '../streetview/geo';
import { echapper, formaterKm } from './format';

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
): { verifier(): string | null } {
  const perso = lirePerso(s);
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
      <label class="sv-ligne">Trajet
        <select id="sv-choix" data-testid="sv-choix">
          <option value="bxl-paris">Bruxelles (Grand-Place) → Paris (Notre-Dame)</option>
          <option value="perso">Trajet perso…</option>
        </select>
      </label>
      <div class="sv-perso" id="sv-perso">
        <input id="sv-depart" data-testid="sv-depart" placeholder="Départ (ex. Namur)" value="${echapper(perso.depart)}" />
        <input id="sv-arrivee" data-testid="sv-arrivee" placeholder="Arrivée (ex. Dinant)" value="${echapper(perso.arrivee)}" />
        <button id="sv-calculer" data-testid="sv-calculer">Calculer le trajet</button>
      </div>
      <ul class="sv-lieux" id="sv-lieux" data-testid="sv-lieux" hidden>
        <li>Départ : <span id="sv-lieu-depart"></span></li>
        <li>Arrivée : <span id="sv-lieu-arrivee"></span></li>
      </ul>
      <p class="sv-note" id="sv-info-trajet" data-testid="sv-info-trajet"></p>
      <button id="sv-recommencer" data-testid="sv-recommencer">Recommencer le trajet</button>
      <label class="sv-ligne">Une image tous les
        <select id="sv-pas" data-testid="sv-pas">${PAS_POSSIBLES.map((p) => `<option value="${p}">${p} m</option>`).join('')}</select>
      </label>
    </section>`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => hote.querySelector<T>(`#${id}`)!;
  const champCle = q<HTMLInputElement>('sv-cle');
  const choix = q<HTMLSelectElement>('sv-choix');
  const depart = q<HTMLInputElement>('sv-depart');
  const arrivee = q<HTMLInputElement>('sv-arrivee');
  const calculer = q<HTMLButtonElement>('sv-calculer');
  const info = q('sv-info-trajet');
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

  const persoSaisi = () => ({ depart: depart.value, arrivee: arrivee.value });
  const majTrajet = () => {
    const c = choix.value === 'perso' ? 'perso' : 'bxl-paris';
    q('sv-perso').hidden = c !== 'perso';
    const id = idTrajetChoisi(c, persoSaisi());
    const fait = lireProgression(s, id);
    const t = lireTrajetCache(s, id);
    // lieux réellement trouvés par le géocodage (texte brut, jamais interprété comme HTML)
    const lieux = c === 'perso' && t?.lieuDepart && t.lieuArrivee;
    q('sv-lieux').hidden = !lieux;
    q('sv-lieu-depart').textContent = lieux ? t.lieuDepart! : '';
    q('sv-lieu-arrivee').textContent = lieux ? t.lieuArrivee! : '';
    const boutonRecommencer = q<HTMLButtonElement>('sv-recommencer');
    boutonRecommencer.classList.remove('principal');
    if (t) {
      const total = new Polyligne(t.points).longueurM;
      if (trajetTermine(fait, total)) {
        info.textContent = `${nomTrajet(t)} : Trajet terminé — Recommencer ?`;
        boutonRecommencer.classList.add('principal');
      } else {
        info.textContent = `${nomTrajet(t)} : ${formaterKm(Math.min(fait, total))} / ${formaterKm(total)} km`;
      }
    } else if (c === 'perso') {
      info.textContent = 'Trajet à calculer (OpenStreetMap).';
    } else {
      info.textContent = fait ? `${formaterKm(fait)} km parcourus` : 'Trajet calculé au premier départ (OpenStreetMap).';
    }
    q<HTMLButtonElement>('sv-recommencer').disabled = fait === 0;
  };
  choix.value = lireChoix(s);
  choix.onchange = () => {
    ecrireChoix(s, choix.value === 'perso' ? 'perso' : 'bxl-paris');
    majTrajet();
  };
  const surSaisie = () => {
    ecrirePerso(s, persoSaisi());
    majTrajet();
  };
  depart.oninput = surSaisie;
  arrivee.oninput = surSaisie;
  calculer.onclick = async () => {
    if (calculer.disabled) return;
    calculer.disabled = true; // un seul calcul à la fois (règles d'usage de Nominatim)
    info.textContent = 'Recherche des lieux et de l’itinéraire…';
    try {
      await calculerTrajetPerso(s, persoSaisi(), f);
      majTrajet();
    } catch (e) {
      info.textContent = (e as Error).message;
    } finally {
      calculer.disabled = false;
    }
  };
  q('sv-recommencer').onclick = () => {
    if (!confirm('Recommencer ce trajet depuis le départ ?')) return;
    recommencerTrajet(s, idTrajetChoisi(choix.value === 'perso' ? 'perso' : 'bxl-paris', persoSaisi()));
    majTrajet();
  };
  majTrajet();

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
    verifier() {
      if (lireChoix(s) === 'perso' && !lireTrajetCache(s, idTrajetChoisi('perso', lirePerso(s)))) {
        return 'Street View : calcule d’abord ton trajet perso.';
      }
      return null;
    },
  };
}
