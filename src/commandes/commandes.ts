import { LecteurManette } from './manette';
import type { Action } from './types';

const TOUCHES: Record<string, Action> = {
  ArrowLeft: 'gauche',
  ArrowRight: 'droite',
  Space: 'sauter',
  KeyF: 'tirer',
  Enter: 'tirer',
};

/** Autre source d'actions (manettes du casque XR). */
export interface SourceActions {
  prendre(): Action[];
  /** Vrai quand cette source lit déjà les manettes (session XR) : l'API Gamepad n'est alors pas relue. */
  manettesOccupees?(): boolean;
}

/** Regroupe clavier, boutons à l'écran, manette Bluetooth et manettes XR en une file d'actions. */
export class Commandes {
  private file: Action[] = [];
  private readonly sources: SourceActions[] = [];
  private readonly lecteur = new LecteurManette();
  private readonly nettoyages: Array<() => void> = [];

  constructor() {
    const surTouche = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // raccourcis du navigateur
      const action = TOUCHES[ev.code];
      if (!action) return;
      // Entrée/Espace sur un bouton de l'interface (hors pavé de jeu) : le bouton garde son comportement.
      if (ev.target instanceof HTMLButtonElement && !ev.target.closest('.pave')) return;
      ev.preventDefault(); // évite qu'Espace/Entrée « cliquent » le bouton qui a le focus
      if (ev.type === 'keydown' && !ev.repeat) this.file.push(action);
    };
    // Un clic souris ne doit pas laisser le focus sur un bouton : les touches de jeu resteraient piégées.
    const surRelache = () => {
      const actif = document.activeElement;
      if (actif instanceof HTMLButtonElement && !actif.closest('.pave')) actif.blur();
    };
    (document.activeElement as HTMLElement | null)?.blur();
    window.addEventListener('keydown', surTouche);
    window.addEventListener('keyup', surTouche);
    window.addEventListener('pointerup', surRelache);
    this.nettoyages.push(() => {
      window.removeEventListener('pointerup', surRelache);
      window.removeEventListener('keydown', surTouche);
      window.removeEventListener('keyup', surTouche);
    });
  }

  brancherBouton(bouton: HTMLElement, action: Action): void {
    const surAppui = (ev: Event) => {
      ev.preventDefault();
      this.file.push(action);
    };
    bouton.addEventListener('pointerdown', surAppui);
    this.nettoyages.push(() => bouton.removeEventListener('pointerdown', surAppui));
  }

  brancherSource(source: SourceActions): void {
    this.sources.push(source);
  }

  /** Renvoie puis vide les actions en attente. */
  prendre(): Action[] {
    for (const s of this.sources) this.file.push(...s.prendre());
    // Les manettes du casque (xr-standard) passent par leur propre source, jamais deux fois.
    const xr = this.sources.some((s) => s.manettesOccupees?.());
    const pads = xr ? [] : Array.from(navigator.getGamepads?.() ?? []).filter((p) => (p?.mapping as string) !== 'xr-standard');
    const manette = pads.find((p) => p?.mapping === 'standard') ?? pads.find((p) => p);
    if (manette) {
      this.file.push(
        ...this.lecteur.lire({
          boutons: manette.buttons.map((b) => b.pressed),
          axeX: manette.axes[0] ?? 0,
          standard: manette.mapping === 'standard',
        }),
      );
    } else {
      this.lecteur.reinitialiser();
    }
    const actions = this.file;
    this.file = [];
    return actions;
  }

  detruire(): void {
    this.nettoyages.forEach((f) => f());
  }
}
