import './styles.css';
import { lancerApp } from './app';
import { chargerModeles } from './monde/modeles';
import { ouvrirBase } from './stockage/base';

const racine = document.querySelector<HTMLDivElement>('#app')!;
void chargerModeles(); // préchargement pendant que l’accueil s’affiche
ouvrirBase()
  .then((db) => lancerApp(racine, db))
  .catch((e: Error) => {
    racine.textContent = `Impossible d’ouvrir le stockage local : ${e.message}`;
  });
