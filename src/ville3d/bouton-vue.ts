import type { Stockage } from '../streetview/reglages';
import { ecrireVue, lireVue } from './reglages';
import { autreVue, type VueVille } from './suivi';

/**
 * Bouton « Vue » (et touche V) des modes en ville : bascule drone / première personne pendant la course,
 * choix mémorisé sur l'appareil. Rend la fonction qui retire le raccourci clavier.
 */
export function monterBoutonVue(ecran: HTMLElement, stockage: Stockage, surVue: (vue: VueVille) => void): () => void {
  const bouton = document.createElement('button');
  bouton.dataset.testid = 'v3d-basculer-vue';
  const libeller = () => {
    const vue = lireVue(stockage);
    bouton.textContent = vue === 'drone' ? 'Vue : drone' : 'Vue : 1re personne';
    bouton.setAttribute('aria-label', vue === 'drone' ? 'Passer en première personne' : 'Passer en vue drone');
  };
  const basculer = () => {
    const vue = autreVue(lireVue(stockage));
    ecrireVue(stockage, vue);
    surVue(vue);
    libeller();
  };
  bouton.onclick = () => {
    basculer();
    bouton.blur(); // les touches de jeu ne doivent pas « recliquer » le bouton
  };
  const surTouche = (ev: KeyboardEvent) => {
    if (ev.code === 'KeyV' && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey) basculer();
  };
  window.addEventListener('keydown', surTouche);
  libeller();
  (ecran.querySelector('.actions') ?? ecran).prepend(bouton);
  return () => window.removeEventListener('keydown', surTouche);
}
