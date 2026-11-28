import { SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import { ManettesXR } from '../commandes/xr';
import { chargerModeles, type Modeles } from '../monde/modeles';
import { Monde } from '../monde/monde';
import { obtenirMoteur } from '../monde/rendu';
import { afficherSecurite } from '../xr/securite';
import { modesXRDisponibles, SessionXR, type ModeXR } from '../xr/session';
import type { ModeJeu } from '../modes/types';
import { Seance } from '../seance/seance';
import type { EtatSeance, Sortie } from '../seance/types';
import { garderEcranAllume } from '../systeme/ecran';
import { formaterDistance, formaterDuree } from './format';

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ATTENTE_MODELES_MS = 8000;

/** Les modèles s'ils arrivent dans le délai, sinon null (formes simples pour cette course). */
function attendreModeles(delaiMs: number): Promise<Modeles | null> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    chargerModeles(),
    new Promise<null>((r) => {
      minuteur = setTimeout(() => r(null), delaiMs);
    }),
  ]).finally(() => clearTimeout(minuteur));
}

export async function afficherCourse(
  racine: HTMLElement,
  source: SourceTapis,
  mode: ModeJeu,
  surFin: (sortie: Sortie) => void,
): Promise<void> {
  racine.innerHTML = `
    <div class="course">
      <div id="scene"></div>
      <div class="hud">
        <div class="grand"><span id="vitesse" data-testid="vitesse">0.0</span> <small>km/h</small></div>
        <div id="distance" data-testid="distance">0 m</div>
        <div id="duree" data-testid="duree">0:00</div>
        <div class="pause" id="pause" hidden>PAUSE</div>
      </div>
      <div class="bandeau" id="bandeau" hidden></div>
      <div class="actions">
        <span id="boutons-xr"></span>
        <span id="commandes-simulees"></span>
        <button id="terminer" data-testid="terminer">Terminer</button>
      </div>
    </div>`;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => racine.querySelector<T>(`#${id}`)!;

  // Moteur 3D unique de l'appli (null sans WebGL, ou pour un mode 2D) : son canvas prend la place réservée.
  // Sans moteur, ni monde 3D ni boutons VR/Passthrough.
  const moteur = mode.sans3D ? null : obtenirMoteur();
  if (moteur) el('scene').replaceWith(moteur.domElement);
  const manettes = moteur ? new ManettesXR(() => moteur.xr.getSession()) : null;
  let sessionXR: SessionXR | null = null;
  /**
   * Menu système du casque ouvert : le jeu est figé et les mesures sont ignorées (ni distance ni durée),
   * comme pendant une déconnexion ; la séance repart sans compter le trou à la reprise.
   */
  let masqueParCasque = false;

  let monde: Monde | null = null;
  let monte = false; // le mode de jeu est installé (après le chargement des modèles)
  /**
   * Préparation du départ par le mode (Ville en 3D : tuiles préchargées) : séance figée comme en pause.
   * Les mesures sont ignorées et la séance « suspendue » à chacune, si bien que la première mesure
   * après la préparation repart sans compter le temps passé (même mécanisme qu'une reconnexion).
   * L'Auto simulé garde sa propre horloge ; seul ce que la séance compte est arrêté. Terminer reste actif.
   */
  const enPreparation = () => !!mode.enPreparation && (!monte || mode.enPreparation());

  const seance = new Seance();
  let etat: EtatSeance = seance.etat();
  let sourceActive = source;
  let actif = true;
  const nettoyages: Array<() => void> = [];

  /** Réglages de la vitesse simulée, aussi pilotés par les manettes XR (null avec un vrai tapis). */
  let reglagesSimules: { decaler(kmh: number): void; basculerAuto(): void } | null = null;

  const afficherCommandesSimulees = (sim: SourceSimulee) => {
    el('commandes-simulees').innerHTML =
      '<button id="moins" data-testid="moins">−</button>' +
      '<button id="plus" data-testid="plus">+</button>' +
      '<button id="auto" data-testid="auto">Auto</button>';
    const boutonAuto = el('auto');
    const majAuto = () => boutonAuto.classList.toggle('actif', sim.estAuto);
    const regler = (kmh: number) => {
      sim.regler(kmh);
      majAuto();
    };
    el('moins').onclick = () => regler(sim.vitesseKmh - 0.5);
    el('plus').onclick = () => regler(sim.vitesseKmh + 0.5);
    const basculerAuto = () => {
      sim.activerAuto(!sim.estAuto);
      majAuto();
    };
    boutonAuto.onclick = basculerAuto;
    majAuto(); // Auto peut être déjà actif (casque, navigateur sans Bluetooth)
    reglagesSimules = { decaler: (kmh) => regler(sim.vitesseKmh + kmh), basculerAuto };
    const clavier = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowUp') regler(sim.vitesseKmh + 0.5);
      if (ev.key === 'ArrowDown') regler(sim.vitesseKmh - 0.5);
    };
    window.addEventListener('keydown', clavier);
    nettoyages.push(() => window.removeEventListener('keydown', clavier));
  };

  let enReconnexion = false;

  const gererDeconnexion = async (src: SourceTapis) => {
    if (enReconnexion || !actif) return;
    enReconnexion = true;
    seance.suspendre();
    etat = { ...etat, vitesseKmh: 0, enPause: true };
    const bandeau = el('bandeau');
    bandeau.hidden = false;
    bandeau.innerHTML =
      '<span id="message-bandeau">Reconnexion au tapis…</span> <button id="vers-simule">Finir en mode simulé</button>';
    const versSimule = el<HTMLButtonElement>('vers-simule');
    versSimule.onclick = async () => {
      if (versSimule.disabled || !actif) return;
      versSimule.disabled = true;
      src.arreter();
      const sim = new SourceSimulee();
      brancher(sim);
      seance.suspendre();
      await sim.demarrer();
      if (actif) bandeau.hidden = true;
    };
    let reconnecte = false;
    try {
      for (let essai = 0; essai < 5 && sourceActive === src && actif; essai++) {
        if (!src.reconnecter) break;
        try {
          await src.reconnecter();
          reconnecte = true;
          break;
        } catch {
          await attendre(2000);
        }
      }
    } finally {
      enReconnexion = false;
    }
    if (sourceActive !== src || !actif) return;
    if (reconnecte) {
      bandeau.hidden = true;
      return;
    }
    el('message-bandeau').textContent = 'Tapis introuvable.';
    const reessayer = document.createElement('button');
    reessayer.id = 'reessayer';
    reessayer.textContent = 'Réessayer';
    reessayer.onclick = () => {
      if (actif) void gererDeconnexion(src);
    };
    bandeau.insertBefore(reessayer, versSimule);
  };

  function brancher(src: SourceTapis): void {
    sourceActive = src;
    reglagesSimules = null;
    src.surMesure((m) => {
      if (sourceActive !== src || masqueParCasque) return;
      if (enPreparation()) {
        seance.suspendre();
        return;
      }
      etat = seance.recevoir(m);
    });
    src.surDeconnexion(() => {
      if (sourceActive === src) void gererDeconnexion(src);
    });
    if (src instanceof SourceSimulee) afficherCommandesSimulees(src);
  }
  brancher(source);
  nettoyages.push(await garderEcranAllume());

  const elVitesse = el('vitesse');
  const elDistance = el('distance');
  const elDuree = el('duree');
  const elPause = el('pause');

  const afficherScene = () => {
    if (monde) monde.afficher();
    else if (moteur) mode.afficher?.();
  };

  let precedent = performance.now();
  const boucle = (maintenant: number) => {
    if (!actif) return;
    // Bornée : longue image (onglet caché) ou horloge du casque différente à l'entrée/sortie de session.
    const dt = Math.max(0, Math.min(0.1, (maintenant - precedent) / 1000));
    precedent = maintenant;
    if (masqueParCasque) {
      if (monte) afficherScene();
      return;
    }
    const xr = manettes?.sonder(dt);
    if (xr && reglagesSimules) {
      if (xr.vitesseDelta !== 0) reglagesSimules.decaler(xr.vitesseDelta);
      if (xr.basculerAuto) reglagesSimules.basculerAuto();
    }
    if (xr?.quitterXR) sessionXR?.quitter(); // sortie du casque seulement : la course continue à l'écran
    if (monte) {
      monde?.hud.seance(etat);
      monde?.mettreAJour(etat.enPause ? 0 : etat.vitesseKmh, dt);
      mode.image(dt, etat);
      afficherScene();
    }
    elVitesse.textContent = etat.vitesseKmh.toFixed(1);
    elDistance.textContent = formaterDistance(etat.distanceM);
    elDuree.textContent = formaterDuree(etat.dureeS);
    elPause.hidden = !etat.enPause;
    if (!moteur) requestAnimationFrame(boucle);
  };
  // `setAnimationLoop` est obligatoire en WebXR (images cadencées par le casque) ; sans WebGL, simple rAF.
  if (moteur) moteur.setAnimationLoop(boucle);
  else requestAnimationFrame(boucle);

  // Terminer fonctionne dès maintenant, même pendant le chargement des modèles.
  const terminer = el<HTMLButtonElement>('terminer');
  terminer.onclick = () => {
    if (!actif) return;
    terminer.disabled = true;
    actif = false;
    sourceActive.arreter();
    nettoyages.forEach((f) => f());
    sessionXR?.quitter(); // le retour à l'écran se fait à la fin de la session, course déjà terminée
    mode.detruire();
    monde?.detruire();
    moteur?.setAnimationLoop(null);
    moteur?.domElement.remove(); // le moteur unique resservira à la prochaine course
    const sortie = seance.terminer(new Date(), mode.id);
    const resultat = mode.resultat();
    if (resultat) sortie.resultat = resultat;
    surFin(sortie);
  };

  // Modèles 3D : seulement si WebGL est là, et sans faire attendre plus de quelques secondes
  // (au-delà, cette course garde les formes simples ; le chargement continue pour la suivante).
  let modeles: Modeles | null = null;
  if (moteur) {
    const chargement = document.createElement('div');
    chargement.className = 'chargement';
    chargement.dataset.testid = 'chargement';
    chargement.textContent = 'Chargement…';
    el('scene').after(chargement); // sous le HUD et les boutons, qui restent utilisables
    modeles = await attendreModeles(ATTENTE_MODELES_MS);
    chargement.remove();
  }
  if (!actif) return; // terminée pendant le chargement

  // Un mode à scène propre (Ville en 3D) dessine lui-même avec le moteur : pas de monde à couloirs.
  if (moteur && !mode.scenePropre) {
    try {
      monde = new Monde(moteur, modeles);
    } catch {
      monde = null; // WebGL refusé : la séance continue sans 3D
    }
  }
  const scenePropre = moteur && mode.scenePropre ? { moteur, modeles } : null;
  mode.monter(racine.querySelector<HTMLElement>('.course')!, monde, manettes, scenePropre);
  monte = true;

  const surRedim = () => {
    monde?.redimensionner();
    if (scenePropre) mode.redimensionner?.();
  };
  window.addEventListener('resize', surRedim);
  nettoyages.push(() => window.removeEventListener('resize', surRedim));

  if (moteur && monde) await proposerXR(moteur, monde);
  else if (scenePropre && mode.definirAffichage && mode.modesXR?.length) {
    const definir = mode.definirAffichage.bind(mode);
    await proposerXR(scenePropre.moteur, { definirAffichage: definir }, mode.modesXR);
  }

  /** Boutons « VR » / « Passthrough », seulement si le navigateur sait ouvrir ces sessions (Quest). */
  async function proposerXR(
    moteurXR: NonNullable<typeof moteur>,
    mondeXR: Pick<Monde, 'definirAffichage'>,
    permis?: readonly ModeXR[],
  ): Promise<void> {
    const modes = (await modesXRDisponibles()).filter((m) => !permis || permis.includes(m));
    if (!actif || modes.length === 0) return;
    const ecran = racine.querySelector<HTMLElement>('.course')!;
    const session = new SessionXR(
      moteurXR,
      (m, solConnu) => {
        ecran.dataset.xr = m ?? 'ecran';
        if (actif) mondeXR.definirAffichage(m ?? 'ecran', solConnu);
      },
      (visible) => {
        if (visible === !masqueParCasque) return;
        masqueParCasque = !visible;
        ecran.dataset.xrMasque = String(masqueParCasque);
        if (visible) seance.suspendre(); // la prochaine mesure repart sans compter le temps passé dans le menu
      },
    );
    sessionXR = session;
    const libelles: Record<ModeXR, string> = { vr: 'VR', passthrough: 'Passthrough' };
    for (const m of modes) {
      const bouton = document.createElement('button');
      bouton.dataset.testid = `entrer-${m}`;
      bouton.textContent = libelles[m];
      bouton.onclick = () =>
        afficherSecurite(ecran, m, () => {
          session.entrer(m).catch((e: Error) => {
            if (!actif) return;
            const bandeau = el('bandeau');
            const texte = `Impossible d’entrer dans le casque : ${e.message}`;
            bandeau.hidden = false;
            bandeau.textContent = texte;
            setTimeout(() => {
              if (bandeau.textContent === texte) bandeau.hidden = true; // sauf si un autre message l'a remplacé
            }, 5000);
          });
        });
      el('boutons-xr').append(bouton);
    }
  }
}
