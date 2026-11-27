import { estResultatStreetView, type Sortie } from '../seance/types';
import { formaterAllure, formaterDistance, formaterDuree, echapper, libelleResultat } from './format';

export function afficherFin(
  racine: HTMLElement,
  sortie: Sortie,
  surRetour: () => void,
  enregistree = true,
): void {
  racine.innerHTML = `
    <main class="fin">
      <h1>Bien couru !</h1>
      <dl>
        <dt>Distance</dt><dd data-testid="resume-distance">${formaterDistance(sortie.distanceM)}</dd>
        <dt>Durée</dt><dd>${formaterDuree(sortie.dureeS)}</dd>
        <dt>Allure moyenne</dt><dd>${formaterAllure(sortie.distanceM, sortie.dureeS)}</dd>
        ${estResultatStreetView(sortie.resultat) ? `<dt>Trajet</dt><dd data-testid="resume-streetview">${echapper(libelleResultat(sortie.resultat))}</dd>` : ''}
        ${sortie.resultat && !estResultatStreetView(sortie.resultat) ? `<dt>Score</dt><dd data-testid="resume-score">${sortie.resultat.score}</dd>
        <dt>Pièces</dt><dd>${sortie.resultat.pieces}</dd>
        <dt>Boss vaincus</dt><dd>${sortie.resultat.bossVaincus}</dd>` : ''}
      </dl>
      ${enregistree ? '' : '<p class="erreur" data-testid="non-enregistree">Sortie non enregistrée sur la tablette.</p>'}
      <button class="principal" id="retour" data-testid="retour">Retour</button>
    </main>`;
  racine.querySelector<HTMLButtonElement>('#retour')!.onclick = surRetour;
}
