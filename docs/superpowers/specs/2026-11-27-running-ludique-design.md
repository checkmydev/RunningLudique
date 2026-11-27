# Running Ludique — Design

Date : 27/11/2026
Statut : design validé en brainstorming, à relire avant le plan de développement.

## 1. Objectif

Une appli web pour tablette Android qui rend la course sur tapis **ludique et addictive**, sans viser la performance.
Elle lit le tapis (BH ClubRun G6300) via le capteur **Zwift Runn** et transforme chaque séance en jeu :
fuir un monstre, battre son fantôme, jouer à un runner arcade 3D, tout en avançant sur un vrai trajet
(Bruxelles → Paris, etc.) qui débloque des cartes postales Street View.

### Utilisateur et périmètre

- Un seul coureur (pas de profils multiples pour l'instant). Le modèle de données garde une notion de `profilId`
  pour permettre plusieurs profils plus tard, sans l'exposer dans l'interface.
- Première version complète : Voyage + Traque + Fantôme + Arcade + couche méta. Le plan de développement
  découpera en étapes livrables, chacune jouable sur le tapis.
- Hors périmètre de cette version : gestes à la caméra (MediaPipe), multijoueur, synchronisation en ligne,
  pilotage du tapis (le Runn ne commande pas la vitesse ni l'inclinaison).

### Contraintes

- Tablette Android, navigateur Chrome, appli web installable (PWA), hébergée sur GitHub Pages (HTTPS requis par Web Bluetooth).
- Le jeu **ne change jamais la vitesse du tapis** : il incite le coureur à le faire sur la console.
- **Sécurité** : aucune action ne passe par les pieds ou le corps (pas de saut réel, pas d'inclinaison du buste).
  Les actions sont faites avec les mains (boutons à l'écran ou manette Bluetooth).
- Fonctionne entièrement hors ligne, sauf l'affichage des cartes postales Street View.

## 2. Technique

- **Vite + TypeScript + Three.js**, compilé en fichiers statiques, déployé sur GitHub Pages.
- **Vitest** pour la logique, **Playwright** pour les parcours de bout en bout.
- Modèles 3D : packs **CC0** low-poly (Kenney, Quaternius) — personnages animés, monstres, arbres, bâtiments, obstacles.
- Style visuel : **low-poly coloré et stylisé**, ambiance jeu (le monstre est impressionnant, pas horrifique).
- Carte du Voyage : **OpenStreetMap** (Leaflet), sans clé.
- Cartes postales : **Google Street View** (Static API pour la vignette, panorama interactif Maps JS au toucher).
  Clé d'API restreinte au domaine GitHub Pages (référent HTTP) et aux seules API Street View.

## 3. Architecture

| Module | Rôle |
|---|---|
| `capteurs/` | Interface `SourceTapis` : flux de mesures `{ t, vitesseKmh, distanceM, inclinaisonPct }`. Implémentations : `RunnSource` (Web Bluetooth, service FTMS `0x1826` / caractéristique Treadmill Data `0x2ACD`, repli RSC `0x1814` / `0x2A53`) et `SourceSimulee` (clavier / curseur). |
| `commandes/` | Traduit les entrées en actions `gauche`, `droite`, `sauter`, `tirer`. Sources : boutons à l'écran, clavier, manette Bluetooth (API Gamepad). |
| `jeu/` | Règles des modes (Traque, Fantôme, Arcade), en logique pure sans dépendance au rendu. Chaque mode expose `demarrer(config)`, `tick(mesure, actions, dt) → etat`, `terminer() → resultat`. |
| `monde/` | Rendu Three.js : piste, personnage, monstre, fantôme, obstacles, décor par biome, qualité graphique adaptative. Lit l'état du mode, n'a aucune règle de jeu. |
| `voyage/` | Trajets précalculés, position sur la ligne à partir de la distance cumulée, étapes, biome courant, cartes postales. |
| `meta/` | XP et niveaux, série de jours et jetons de repos, quêtes, coffres, pièces, boutique, collection, trophées. |
| `stockage/` | IndexedDB : sorties, voyage, profil, quêtes, collection, objets. Export/import JSON. |
| `ecrans/` | Accueil, carte du Voyage, choix du mode, course, fin de séance, collection, boutique, réglages. |

### Flux d'une séance

1. Le coureur choisit un mode, puis appuie sur « Connecter » (geste utilisateur requis par Web Bluetooth).
2. La source émet environ 10 mesures par seconde. Filtre : rejet au-delà de 25 km/h, lissage de la vitesse.
3. Chaque tick : le mode met à jour son état → `monde/` affiche → `voyage/` avance la distance cumulée.
4. Wake Lock actif pendant toute la course. État de séance sauvegardé toutes les 10 s.
5. Fin : le mode rend un `resultat` → `meta/` calcule XP, quêtes, coffre, série → `stockage/` enregistre →
   écran de fin.

Pause automatique si la vitesse reste à 0 pendant plus de 5 s ; reprise automatique quand elle remonte.

## 4. Modes de jeu

Règles communes : la distance de tout mode fait avancer le Voyage ; on ne « perd » jamais la séance —
les échecs coûtent des pièces ou le combo, la course continue.

### 4.1 Voyage (fond permanent)

- Trajets enchaînés : Bruxelles → Paris (≈ 300 km), puis Paris → Barcelone, etc.
- Étape tous les 15 à 25 km sur une vraie localité ; l'atteindre déclenche une animation et débloque une carte postale.
- Chaque segment du trajet porte un biome (champs flamands, Hainaut et terrils, forêt de Compiègne, approche de Paris…)
  qui pilote le décor 3D, quel que soit le mode.

### 4.2 Traque (monstre)

- **Vitesse confort** : réglée à la main au départ, puis moyenne des 5 dernières sorties.
- Le monstre démarre 100 m derrière. Il alterne des phases calmes (vitesse confort − 1 km/h) et des poussées
  (vitesse confort + 1 à + 2 km/h selon la difficulté, pendant 30 à 90 s).
- Chaque poussée est annoncée 5 s à l'avance (rugissement + indicateur).
- Écart affiché (barre + monstre visible derrière) et sonore (souffle, pas qui accélèrent quand il se rapproche).
- Rattrapé : il vole 20 % des pièces de la séance et repart 50 m derrière.
- Trois difficultés : intensité et durée des poussées.

### 4.3 Fantôme

- Adversaire au choix : dernière sortie, record sur la distance choisie, ou sortie de l'historique.
- Le fantôme rejoue la vitesse enregistrée seconde par seconde ; affiché translucide sur la même piste.
- Écart en mètres ; le fantôme nargue quand il mène, grimace quand il est dépassé.
- Victoire : être devant lui à la distance cible.

### 4.4 Arcade

- 3 couloirs ; le décor défile à la vitesse réelle du tapis.
- Actions : gauche/droite (rochers, trous), sauter (barrières), tirer (créatures, caisses à pièces).
- Obstacles générés par distance (tous les X m), donc jouables à toute allure.
- Combo : multiplicateur de score croissant tant qu'il n'y a pas d'erreur.
- Boss tous les 2 km : N touches en 60 s en esquivant ses projectiles.
- Obstacle heurté : le personnage trébuche, perte de pièces, combo remis à zéro, la course continue.

## 5. Couche méta

- **XP** : 100 XP/km + bonus (quêtes, victoire contre le fantôme, boss, poussées survécues). Courbe de niveau
  progressive ; chaque niveau débloque une récompense (personnage, tenue, traînée, musique).
- **Série de jours** : une séance ≥ 1 km valide la journée. La flamme évolue à 3, 7, 14, 30 jours.
  Un jeton de repos gagné toutes les 7 journées validées ; un jeton protège la série pour un jour sans course.
- **Quêtes** : 3 quotidiennes + 1 hebdomadaire, tirées d'un catalogue et calibrées sur l'historique du coureur.
- **Coffres** : un par séance, qualité bois / argent / or selon la séance ; contenu pièces, cosmétiques,
  objet rare occasionnel ; ouverture animée.
- **Pièces et boutique** : cosmétiques uniquement (personnages, tenues, traînées, skins de monstre, thèmes).
  Aucun achat réel.
- **Collection** : album des cartes postales (avec date d'arrivée), album des personnages et tenues, trophées.
- **Écran de fin** : distance/temps → XP et barre de niveau → quêtes accomplies → coffre → progression sur la carte.

## 6. Données

- **Trajets** : script de développement (lancé une fois) qui interroge OSRM et produit
  `public/trajets/<id>.json` : ligne simplifiée, étapes (nom, distance cumulée, position et orientation
  Street View retenue), segments de biome. Aucun appel réseau à l'exécution pour suivre le trajet.
- **Cartes postales** : seuls la position et l'orientation sont stockées ; l'image est rechargée depuis Google
  à chaque affichage (conditions Google : pas de mise en cache des images). Sans réseau : carte marquée « à découvrir ».
- **IndexedDB** :
  - `sorties` : date, mode, durée, distance, échantillons vitesse/distance à 1 Hz (sert aussi au fantôme), résultat.
  - `voyage` : trajet courant, distance cumulée, étapes atteintes avec date.
  - `profil` : niveau, XP, pièces, série, jetons, vitesse confort, réglages.
  - `quetes`, `collection`, `objets`.
  - `seanceEnCours` : instantané toutes les 10 s pour reprise après interruption.
- **Sauvegarde** : export/import JSON ; rappel si dernière sauvegarde > 30 jours.

## 7. Imprévus

| Situation | Comportement |
|---|---|
| Runn déconnecté en course | Pause, « Reconnexion… » avec reconnexion automatique ; bouton « Finir en mode simulé » ; distance conservée. |
| Mesure aberrante | Rejet > 25 km/h, lissage. |
| Pas de réseau | Jeu complet hors ligne ; cartes postales en attente. |
| Pas de manette | Boutons à l'écran toujours présents. |
| Rendu lent | Qualité graphique réduite automatiquement sous 30 images/s. |
| Appli fermée en course | Séance récupérée au lancement suivant. |
| Navigateur sans Web Bluetooth | Message explicite + mode simulé proposé. |

## 8. Tests

- **Vitest** : décodage des trames FTMS/RSC (trames d'exemple réelles), filtre de vitesse, comportement du monstre,
  rejeu du fantôme, collisions et combos de l'Arcade, boss, position sur le trajet et étapes, XP/niveaux,
  série et jetons (y compris changements de jour), tirage des quêtes, contenu des coffres, export/import.
- **Playwright** : une séance complète par mode avec la source simulée, de l'accueil à l'écran de fin ;
  reprise après interruption.
- **Test réel** : liste de vérifications à exécuter par l'utilisateur sur le tapis avec le Runn
  (connexion, cohérence vitesse console / appli, distance sur 1 km, déconnexion/reconnexion, manette).

## 9. Matériel à prévoir

- Zwift Runn fixé sur le tapis.
- Manette Bluetooth compacte (type 8BitDo Micro ou Zero 2), fixée au guidon — préférée aux télécommandes
  multimédia, dont Android intercepte les touches.
- Support de tablette face au coureur.
- Clé d'API Google Maps Platform (compte de facturation requis, usage attendu dans la tranche gratuite).
