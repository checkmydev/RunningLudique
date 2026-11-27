import { LecteurManette } from './manette';
import type { Action } from './types';

const TOUCHES: Record<string, Action> = {
  ArrowLeft: 'gauche',
  ArrowRight: 'droite',
  Space: 'sauter',
  KeyF: 'tirer',
  Enter: 'tirer',
};

/** Regroupe clavier, boutons à l'écran et manette Bluetooth en une file d'actions. */
export class Commandes {
  private file: Action[] = [];
  private readonly lecteur = new LecteurManette();
  private readonly nettoyages: Array<() => void> = [];

  constructor() {
    const surTouche = (ev: KeyboardEvent) => {
      const action = TOUCHES[ev.code];
      if (!action) return;
      ev.preventDefault(); // évite qu'Espace/Entrée « cliquent » le bouton qui a le focus
      if (ev.type === 'keydown' && !ev.repeat) this.file.push(action);
    };
    window.addEventListener('keydown', surTouche);
    window.addEventListener('keyup', surTouche);
    this.nettoyages.push(() => {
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

  /** Renvoie puis vide les actions en attente. */
  prendre(): Action[] {
    const manette = navigator.getGamepads?.().find((p): p is Gamepad => p !== null);
    if (manette) {
      this.file.push(
        ...this.lecteur.lire({ boutons: manette.buttons.map((b) => b.pressed), axeX: manette.axes[0] ?? 0 }),
      );
    }
    const actions = this.file;
    this.file = [];
    return actions;
  }

  detruire(): void {
    this.nettoyages.forEach((f) => f());
  }
}
