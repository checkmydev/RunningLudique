import { modeParDefaut } from './mode-defaut';
import { monterReglagesStreetView } from './reglages-streetview';
import { monterReglagesVille3D } from './reglages-ville3d';
import { stockageStreetView } from '../streetview/reglages';
import { bluetoothDisponible, RunnSource } from '../capteurs/runn';
import { autoParDefaut, SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import type { IdMode } from '../seance/types';
import type { Base } from '../stockage/base';
import { listerSorties } from '../stockage/sorties';
import { echapper, formaterDistance, formaterDuree, libelleResultat } from './format';

export async function afficherAccueil(
  racine: HTMLElement,
  db: Base,
  surDepart: (source: SourceTapis, mode: IdMode) => void,
): Promise<void> {
  const sorties = (await listerSorties(db)).slice(0, 5);
  const bt = bluetoothDisponible();
  racine.innerHTML = `
    <main class="accueil">
      <h1>Running Ludique</h1>
      <div class="modes">
        <button class="mode" data-mode="libre" data-testid="mode-libre">Course libre</button>
        <button class="mode" data-mode="arcade" data-testid="mode-arcade">Arcade<br /><small>couloirs, sauts, tirs, boss</small></button>
        <button class="mode" data-mode="streetview" data-testid="mode-streetview">Street View<br /><small>courir dans les vraies rues</small></button>
        <button class="mode" data-mode="ville3d" data-testid="mode-ville3d">Ville en 3D<br /><small>prototype · Google 3D via Cesium ion</small></button>
        <button class="mode" data-mode="quartierhd" data-testid="mode-quartierhd">Quartier HD (démo)<br /><small>2 îlots près de la Grand-Place · données ouvertes</small></button>
      </div>
      <div id="sv-reglages-hote" hidden></div>
      <div id="v3d-reglages-hote" hidden></div>
      <div class="boutons">
        <button class="principal" id="runn" data-testid="demarrer-runn" ${bt ? '' : 'disabled'}>Connecter le Runn et courir</button>
        <button id="simule" data-testid="demarrer-simule">Mode simulé</button>
        <button id="plein-ecran">Plein écran</button>
      </div>
      <p class="erreur" id="erreur" ${bt ? 'hidden' : ''}>Bluetooth indisponible : ouvre l’appli dans Chrome sur Android.</p>
      <h2>Dernières sorties</h2>
      ${sorties.length ? '' : '<p class="vide">Aucune sortie pour l’instant.</p>'}
      <ul data-testid="historique">${sorties
        .map(
          (s) =>
            `<li>${new Date(s.date).toLocaleDateString('fr-BE')} — ${formaterDistance(s.distanceM)} en ${formaterDuree(s.dureeS)}${s.resultat ? ` — ${echapper(libelleResultat(s.resultat))}` : ''}</li>`,
        )
        .join('')}</ul>
      <p class="credits">Modèles 3D : Quaternius (CC0) · Ville en 3D : Google, © Cesium ion · Quartier HD : UrbIS © Paradigm (CC0), © contributeurs OpenStreetMap, photos Panoramax (CC BY-SA)</p>
    </main>`;

  const CLE_MODE = 'running-ludique.mode';
  let stocke: string | null = null;
  try {
    stocke = localStorage.getItem(CLE_MODE);
  } catch {
    // stockage indisponible : mode par défaut de l'appareil
  }
  let modeChoisi: IdMode = modeParDefaut(stocke, navigator.userAgent);
  const boutonsMode = racine.querySelectorAll<HTMLButtonElement>('.mode');
  const hoteSV = racine.querySelector<HTMLElement>('#sv-reglages-hote')!;
  const reglagesSV = monterReglagesStreetView(hoteSV, stockageStreetView());
  const hoteV3D = racine.querySelector<HTMLElement>('#v3d-reglages-hote')!;
  const reglagesV3D = monterReglagesVille3D(hoteV3D, stockageStreetView());
  const marquerMode = () => {
    boutonsMode.forEach((b) => b.classList.toggle('actif', b.dataset.mode === modeChoisi));
    hoteSV.hidden = modeChoisi !== 'streetview';
    hoteV3D.hidden = modeChoisi !== 'ville3d';
    // trajet et progression communs aux deux modes : le panneau affiché relit le stockage
    if (modeChoisi === 'streetview') reglagesSV.rafraichir();
    if (modeChoisi === 'ville3d') reglagesV3D.rafraichir();
  };
  marquerMode();
  boutonsMode.forEach((b) => {
    b.onclick = () => {
      modeChoisi = b.dataset.mode as IdMode;
      marquerMode();
      try {
        localStorage.setItem(CLE_MODE, modeChoisi);
      } catch {
        // ignoré
      }
    };
  });

  const erreur = racine.querySelector<HTMLElement>('#erreur')!;
  /** Le mode choisi peut-il démarrer ? Sinon, explique ce qui manque. */
  const pret = (): boolean => {
    const manque =
      modeChoisi === 'streetview' ? reglagesSV.verifier() : modeChoisi === 'ville3d' ? reglagesV3D.verifier() : null;
    if (manque) {
      erreur.hidden = false;
      erreur.textContent = manque;
    }
    return !manque;
  };
  const boutonRunn = racine.querySelector<HTMLButtonElement>('#runn')!;
  const texteRunn = boutonRunn.textContent;
  boutonRunn.onclick = async () => {
    if (!pret()) return;
    boutonRunn.disabled = true;
    boutonRunn.textContent = 'Connexion…';
    try {
      const source = new RunnSource();
      await source.demarrer();
      surDepart(source, modeChoisi);
    } catch (e) {
      erreur.hidden = false;
      erreur.textContent = `Connexion impossible : ${(e as Error).message}`;
      boutonRunn.textContent = texteRunn;
      boutonRunn.disabled = false;
    }
  };
  racine.querySelector<HTMLButtonElement>('#simule')!.onclick = async () => {
    if (!pret()) return;
    const source = new SourceSimulee();
    if (autoParDefaut(bt, navigator.userAgent)) source.activerAuto(true);
    await source.demarrer();
    surDepart(source, modeChoisi);
  };
  racine.querySelector<HTMLButtonElement>('#plein-ecran')!.onclick = () => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
}
