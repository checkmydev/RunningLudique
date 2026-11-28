import { calculerTrajetPerso, idTrajetChoisi, lireTrajetCache, nomTrajet } from '../streetview/itineraire';
import {
  ecrireChoix,
  ecrirePerso,
  lireChoix,
  lirePerso,
  lireProgression,
  recommencerTrajet,
  trajetTermine,
  type Stockage,
} from '../streetview/reglages';
import { Polyligne } from '../streetview/geo';
import { echapper, formaterKm } from './format';

type Fetch = (url: string) => Promise<Response>;

export interface ChoixTrajet {
  /** Ce qui manque pour démarrer (trajet perso pas calculé), ou null. */
  verifier(nomMode: string): string | null;
  /** Relit le stockage (le même trajet a pu être choisi ou couru dans l'autre mode). */
  rafraichir(): void;
}

/**
 * Choix du trajet (Bruxelles → Paris ou trajet perso), progression et « Recommencer » : commun aux modes
 * Street View et Ville en 3D (mêmes clés de stockage, donc même trajet et même avancée dans les deux modes).
 * `p` préfixe les identifiants (« sv », « v3d ») : les deux panneaux coexistent sur l'accueil.
 */
export function monterChoixTrajet(hote: HTMLElement, s: Stockage, f: Fetch, p: string): ChoixTrajet {
  const perso = lirePerso(s);
  hote.innerHTML = `
      <label class="sv-ligne">Trajet
        <select id="${p}-choix" data-testid="${p}-choix">
          <option value="bxl-paris">Bruxelles (Grand-Place) → Paris (Notre-Dame)</option>
          <option value="perso">Trajet perso…</option>
        </select>
      </label>
      <div class="sv-perso" id="${p}-perso">
        <input id="${p}-depart" data-testid="${p}-depart" placeholder="Départ (ex. Namur)" value="${echapper(perso.depart)}" />
        <input id="${p}-arrivee" data-testid="${p}-arrivee" placeholder="Arrivée (ex. Dinant)" value="${echapper(perso.arrivee)}" />
        <button id="${p}-calculer" data-testid="${p}-calculer">Calculer le trajet</button>
      </div>
      <ul class="sv-lieux" id="${p}-lieux" data-testid="${p}-lieux" hidden>
        <li>Départ : <span id="${p}-lieu-depart"></span></li>
        <li>Arrivée : <span id="${p}-lieu-arrivee"></span></li>
      </ul>
      <p class="sv-note" id="${p}-info-trajet" data-testid="${p}-info-trajet"></p>
      <button id="${p}-recommencer" data-testid="${p}-recommencer">Recommencer le trajet</button>`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => hote.querySelector<T>(`#${p}-${id}`)!;
  const choix = q<HTMLSelectElement>('choix');
  const depart = q<HTMLInputElement>('depart');
  const arrivee = q<HTMLInputElement>('arrivee');
  const calculer = q<HTMLButtonElement>('calculer');
  const info = q('info-trajet');
  const boutonRecommencer = q<HTMLButtonElement>('recommencer');

  const choixSaisi = () => (choix.value === 'perso' ? 'perso' : 'bxl-paris');
  const persoSaisi = () => ({ depart: depart.value, arrivee: arrivee.value });
  const majTrajet = () => {
    const c = choixSaisi();
    q('perso').hidden = c !== 'perso';
    const id = idTrajetChoisi(c, persoSaisi());
    const fait = lireProgression(s, id);
    const t = lireTrajetCache(s, id);
    // lieux réellement trouvés par le géocodage (texte brut, jamais interprété comme HTML)
    const lieux = c === 'perso' && t?.lieuDepart && t.lieuArrivee;
    q('lieux').hidden = !lieux;
    q('lieu-depart').textContent = lieux ? t.lieuDepart! : '';
    q('lieu-arrivee').textContent = lieux ? t.lieuArrivee! : '';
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
    boutonRecommencer.disabled = fait === 0;
  };
  choix.onchange = () => {
    ecrireChoix(s, choixSaisi());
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
  boutonRecommencer.onclick = () => {
    if (!confirm('Recommencer ce trajet depuis le départ ?')) return;
    recommencerTrajet(s, idTrajetChoisi(choixSaisi(), persoSaisi()));
    majTrajet();
  };
  const rafraichir = () => {
    choix.value = lireChoix(s);
    const enregistre = lirePerso(s);
    if (depart.value !== enregistre.depart) depart.value = enregistre.depart;
    if (arrivee.value !== enregistre.arrivee) arrivee.value = enregistre.arrivee;
    majTrajet();
  };
  rafraichir();

  return {
    verifier(nomMode) {
      if (lireChoix(s) === 'perso' && !lireTrajetCache(s, idTrajetChoisi('perso', lirePerso(s)))) {
        return `${nomMode} : calcule d’abord ton trajet perso.`;
      }
      return null;
    },
    rafraichir,
  };
}
