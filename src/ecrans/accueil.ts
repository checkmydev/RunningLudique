import { bluetoothDisponible, RunnSource } from '../capteurs/runn';
import { SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import type { Base } from '../stockage/base';
import { listerSorties } from '../stockage/sorties';
import { formaterDistance, formaterDuree } from './format';

export async function afficherAccueil(
  racine: HTMLElement,
  db: Base,
  surDepart: (source: SourceTapis) => void,
): Promise<void> {
  const sorties = (await listerSorties(db)).slice(0, 5);
  const bt = bluetoothDisponible();
  racine.innerHTML = `
    <main class="accueil">
      <h1>Running Ludique</h1>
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
            `<li>${new Date(s.date).toLocaleDateString('fr-BE')} — ${formaterDistance(s.distanceM)} en ${formaterDuree(s.dureeS)}</li>`,
        )
        .join('')}</ul>
    </main>`;

  const erreur = racine.querySelector<HTMLElement>('#erreur')!;
  const boutonRunn = racine.querySelector<HTMLButtonElement>('#runn')!;
  const texteRunn = boutonRunn.textContent;
  boutonRunn.onclick = async () => {
    boutonRunn.disabled = true;
    boutonRunn.textContent = 'Connexion…';
    try {
      const source = new RunnSource();
      await source.demarrer();
      surDepart(source);
    } catch (e) {
      erreur.hidden = false;
      erreur.textContent = `Connexion impossible : ${(e as Error).message}`;
      boutonRunn.textContent = texteRunn;
      boutonRunn.disabled = false;
    }
  };
  racine.querySelector<HTMLButtonElement>('#simule')!.onclick = async () => {
    const source = new SourceSimulee();
    await source.demarrer();
    surDepart(source);
  };
  racine.querySelector<HTMLButtonElement>('#plein-ecran')!.onclick = () => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
}
