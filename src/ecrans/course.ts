import { SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import { Monde } from '../monde/monde';
import { Seance } from '../seance/seance';
import type { EtatSeance, Sortie } from '../seance/types';
import { garderEcranAllume } from '../systeme/ecran';
import { formaterDistance, formaterDuree } from './format';

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function afficherCourse(
  racine: HTMLElement,
  source: SourceTapis,
  surFin: (sortie: Sortie) => void,
): Promise<void> {
  racine.innerHTML = `
    <div class="course">
      <canvas id="scene"></canvas>
      <div class="hud">
        <div class="grand"><span id="vitesse" data-testid="vitesse">0.0</span> <small>km/h</small></div>
        <div id="distance" data-testid="distance">0 m</div>
        <div id="duree" data-testid="duree">0:00</div>
        <div class="pause" id="pause" hidden>PAUSE</div>
      </div>
      <div class="bandeau" id="bandeau" hidden></div>
      <div class="actions">
        <span id="commandes-simulees"></span>
        <button id="terminer" data-testid="terminer">Terminer</button>
      </div>
    </div>`;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => racine.querySelector<T>(`#${id}`)!;

  let monde: Monde | null = null;
  try {
    monde = new Monde(el<HTMLCanvasElement>('scene'));
  } catch {
    monde = null; // pas de WebGL : la séance continue sans 3D
  }

  const seance = new Seance();
  let etat: EtatSeance = seance.etat();
  let sourceActive = source;
  let actif = true;
  const nettoyages: Array<() => void> = [];
  nettoyages.push(await garderEcranAllume());

  const afficherCommandesSimulees = (sim: SourceSimulee) => {
    el('commandes-simulees').innerHTML =
      '<button id="moins" data-testid="moins">−</button><button id="plus" data-testid="plus">+</button>';
    el('moins').onclick = () => sim.regler(sim.vitesseKmh - 0.5);
    el('plus').onclick = () => sim.regler(sim.vitesseKmh + 0.5);
    const clavier = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowUp') sim.regler(sim.vitesseKmh + 0.5);
      if (ev.key === 'ArrowDown') sim.regler(sim.vitesseKmh - 0.5);
    };
    window.addEventListener('keydown', clavier);
    nettoyages.push(() => window.removeEventListener('keydown', clavier));
  };

  const gererDeconnexion = async (src: SourceTapis) => {
    seance.suspendre();
    const bandeau = el('bandeau');
    bandeau.hidden = false;
    bandeau.innerHTML =
      '<span id="message-bandeau">Reconnexion au tapis…</span> <button id="vers-simule">Finir en mode simulé</button>';
    el('vers-simule').onclick = async () => {
      src.arreter();
      const sim = new SourceSimulee();
      brancher(sim);
      seance.suspendre();
      await sim.demarrer();
      bandeau.hidden = true;
    };
    for (let essai = 0; essai < 5 && sourceActive === src && actif; essai++) {
      if (!src.reconnecter) break;
      try {
        await src.reconnecter();
        if (sourceActive === src) bandeau.hidden = true;
        return;
      } catch {
        await attendre(2000);
      }
    }
    if (sourceActive === src) el('message-bandeau').textContent = 'Tapis introuvable.';
  };

  function brancher(src: SourceTapis): void {
    sourceActive = src;
    src.surMesure((m) => {
      if (sourceActive === src) etat = seance.recevoir(m);
    });
    src.surDeconnexion(() => {
      if (sourceActive === src) void gererDeconnexion(src);
    });
    if (src instanceof SourceSimulee) afficherCommandesSimulees(src);
  }
  brancher(source);

  const surRedim = () => monde?.redimensionner();
  window.addEventListener('resize', surRedim);
  nettoyages.push(() => window.removeEventListener('resize', surRedim));

  let precedent = performance.now();
  const boucle = (maintenant: number) => {
    if (!actif) return;
    const dt = Math.min(0.1, (maintenant - precedent) / 1000);
    precedent = maintenant;
    monde?.mettreAJour(etat.enPause ? 0 : etat.vitesseKmh, dt);
    monde?.afficher();
    el('vitesse').textContent = etat.vitesseKmh.toFixed(1);
    el('distance').textContent = formaterDistance(etat.distanceM);
    el('duree').textContent = formaterDuree(etat.dureeS);
    el('pause').hidden = !etat.enPause;
    requestAnimationFrame(boucle);
  };
  requestAnimationFrame(boucle);

  el('terminer').onclick = () => {
    actif = false;
    sourceActive.arreter();
    nettoyages.forEach((f) => f());
    monde?.detruire();
    surFin(seance.terminer(new Date()));
  };
}
