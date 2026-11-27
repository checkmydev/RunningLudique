import './styles.css';
import { lancerApp } from './app';
import { ouvrirBase } from './stockage/base';

const racine = document.querySelector<HTMLDivElement>('#app')!;
ouvrirBase()
  .then((db) => lancerApp(racine, db))
  .catch((e: Error) => {
    racine.textContent = `Impossible d’ouvrir le stockage local : ${e.message}`;
  });
