import { modeParDefaut } from './mode-defaut';
import { bluetoothDisponible, RunnSource } from '../capteurs/runn';
import { autoParDefaut, SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import type { IdMode } from '../seance/types';
import type { Base } from '../stockage/base';
import { listerSorties } from '../stockage/sorties';
import { formaterDistance, formaterDuree } from './format';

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
      </div>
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
            `<li>${new Date(s.date).toLocaleDateString('fr-BE')} — ${formaterDistance(s.distanceM)} en ${formaterDuree(s.dureeS)}${s.resultat ? ` — Arcade ${s.resultat.score} pts` : ''}</li>`,
        )
        .join('')}</ul>
      <p class="credits">Modèles 3D : Quaternius (CC0)</p>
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
  const marquerMode = () => boutonsMode.forEach((b) => b.classList.toggle('actif', b.dataset.mode === modeChoisi));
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
  const boutonRunn = racine.querySelector<HTMLButtonElement>('#runn')!;
  const texteRunn = boutonRunn.textContent;
  boutonRunn.onclick = async () => {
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
    const source = new SourceSimulee();
    if (autoParDefaut(bt, navigator.userAgent)) source.activerAuto(true);
    await source.demarrer();
    surDepart(source, modeChoisi);
  };
  racine.querySelector<HTMLButtonElement>('#plein-ecran')!.onclick = () => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
}
