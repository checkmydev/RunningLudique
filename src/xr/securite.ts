import type { ModeXR } from './session';

/**
 * Avertissement de sécurité affiché avant chaque entrée dans le casque.
 * `surConfirmer` est appelé pendant le clic lui-même : la demande de session doit suivre un geste.
 */
export function afficherSecurite(conteneur: HTMLElement, mode: ModeXR, surConfirmer: () => void): void {
  conteneur.querySelector('.securite-xr')?.remove();
  const boite = document.createElement('div');
  boite.className = 'securite-xr';
  boite.dataset.testid = 'securite-xr';
  boite.setAttribute('role', 'dialog');
  boite.setAttribute('aria-modal', 'true');
  boite.innerHTML = `
    <div class="securite-carte">
      <h2>Avant d’entrer ${mode === 'vr' ? 'en VR' : 'en passthrough'}</h2>
      <ul>
        <li>La <strong>clé de sécurité</strong> du tapis est attachée à tes vêtements.</li>
        <li>Le <strong>passthrough</strong> est recommandé : tu vois le tapis et la pièce.</li>
        <li>Commence <strong>lentement</strong>.</li>
        <li>Pour les premiers essais, garde une main sur les <strong>montants</strong> du tapis.</li>
        <li>Vertige ou malaise : arrête le tapis et <strong>enlève le casque</strong>.</li>
        <li>Pour revenir à l’écran : <strong>enfonce un stick 1 seconde</strong> (ou bouton Meta).</li>
      </ul>
      <div class="securite-boutons">
        <button class="principal" data-testid="securite-ok">J’ai compris, entrer</button>
        <button data-testid="securite-annuler">Annuler</button>
      </div>
    </div>`;
  conteneur.append(boite);
  const ok = boite.querySelector<HTMLButtonElement>('[data-testid="securite-ok"]')!;
  ok.onclick = () => {
    boite.remove();
    surConfirmer();
  };
  boite.querySelector<HTMLButtonElement>('[data-testid="securite-annuler"]')!.onclick = () => boite.remove();
  ok.focus();
}
