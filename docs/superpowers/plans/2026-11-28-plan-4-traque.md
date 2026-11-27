# Running Ludique — Plan 4 : la Traque (le monstre)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal :** un troisième mode de jeu, « Traque » : un monstre poursuit le coureur ; il alterne phases calmes et poussées annoncées ; le joueur doit accélérer sur le tapis (ou « + » / stick haut en mode simulé) pour garder ses distances. Jouable sur tablette et dans le Quest 3 (VR et passthrough). Design : §4.2 de `docs/superpowers/specs/2026-11-27-running-ludique-design.md`.

**Ordre des plans (révisé le 28/11) :** 1 Fondations ✅ → 2 Arcade ✅ (+ modèles 3D ✅) → 3 Quest 3 ✅ → **4 Traque** → 5 Fantôme → 6 Voyage (+ simulateur ×10) → 7 Méta → 8 Street View et finitions → relais tablette→casque quand l'utilisateur aura le tapis.

## Règles (source de vérité)

- **Vitesse confort** `vConfort` : réglage dans l'accueil quand le mode Traque est choisi (curseur 6 à 16 km/h, défaut 10, mémorisé en `localStorage`) ; si au moins 3 sorties de plus de 1 km existent, proposer par défaut la moyenne des vitesses moyennes des 5 dernières (arrondie à 0,5) — le joueur peut toujours la changer.
- **Difficulté** : douce / normale / intense (choix à l'accueil, mémorisé).

| | douce | normale | intense |
|---|---|---|---|
| vitesse en phase calme | vConfort − 1,5 | vConfort − 1 | vConfort − 0,5 |
| surplus en poussée | +1 | +1,5 | +2 |
| durée d'une poussée | 30 s | 30–60 s | 45–90 s |
| durée d'une phase calme | 90–120 s | 60–90 s | 45–75 s |

- Départ : monstre **100 m** derrière ; première phase calme puis poussées en alternance (durées tirées avec le générateur à graine `src/jeu/alea.ts`).
- **Annonce** : 5 s avant chaque poussée, évènement `poussee-annoncee` (rugissement + compte à rebours) ; `poussee-debut`, `poussee-fin`.
- **Écart** = distance coureur − distance monstre (m). Le monstre n'est jamais plus loin que 150 m derrière (il « rattrape » sans dépasser cet écart : vitesse = max(vitesse de phase, vitesse qui ramène l'écart à 150 m)).
- **Rattrapé** (écart ≤ 0) : évènement `rattrape`, perte de 20 % des pièces de la séance (arrondi à l'entier inférieur), le monstre repart **50 m** derrière ; la course continue.
- **Pièces** : +1 par 100 m courus ; +10 par poussée survécue (finie sans être rattrapé pendant la poussée) ; évènement `poussee-survecue`.
- **Pause** (vitesse 0) : le monstre s'arrête aussi (jeu figé), comme l'Arcade.
- **Résultat** : `{ pieces, pousseesSurvecues, rattrapages, ecartMinM }`, affiché en fin de séance et dans l'historique (« Traque — 3 poussées, 1 fois rattrapé »).

## Architecture

- **Logique pure** `src/jeu/traque/{types.ts,traque.ts,traque.test.ts}` : `tick(dt, vitesseKmh) → EtatTraque` (copie), `resultat()` ; options `{ graine, vConfort, difficulte }` ; pas d'actions joueur (on ne joue qu'avec la vitesse). Tests : phases et durées par difficulté, annonce 5 s avant, écart qui se creuse/réduit selon les vitesses, plafond 150 m, rattrapage (−20 %, repart à 50 m, évènement unique), pièces (100 m, poussée survécue ou non), pause, reproductibilité par graine.
- **Vitesse confort** `src/jeu/traque/confort.ts` (+ test) : moyenne des 5 dernières sorties > 1 km, arrondie à 0,5, ou `null` si moins de 3.
- **Sons** `src/sons/sons.ts` : Web Audio synthétisé, aucun fichier — rugissement (bruit filtré + glissando grave), pas (impulsions dont la cadence et le volume croissent quand l'écart diminue sous 40 m), battement de cœur sous 20 m. Démarré sur le geste qui lance la course (contrainte d'autoplay). Bouton son on/off dans l'écran de course (mémorisé). La logique décide *quand*, le module son ne fait que jouer.
- **Vue** `src/monde/traque3d.ts` : le monstre (modèle `monstre` des modèles 3D, à l'échelle ~2,5 m, animation de marche/course accélérée selon sa vitesse ; repli primitive si pas de modèles) placé à `z = +écart` (derrière le coureur). Sur tablette, la caméra est derrière le coureur : le monstre est visible entre caméra et coureur quand il est à moins de ~6 m — sinon ajouter un petit « rétroviseur » ? → **non** : à la place, une **jauge d'écart** dans le HUD (barre 0–150 m, rouge sous 20 m) + la silhouette du monstre visible quand il est proche (caméra légèrement relevée si besoin). En XR (première personne) : le monstre est derrière le joueur ; le panneau HUD 3D affiche l'écart, une flèche « ↓ derrière toi » et le compte à rebours des poussées ; vibration des manettes à l'annonce et au rattrapage.
- **Mode** `src/modes/traque.ts` implémentant `ModeJeu` (comme `src/modes/arcade.ts`) ; `IdMode` devient `'libre' | 'arcade' | 'traque'` ; résultat stocké dans `Sortie.resultat` (union discriminée par mode — adapter les types et l'affichage de l'historique et de l'écran de fin sans casser les sorties Arcade existantes en base).
- **Accueil** : troisième bouton de mode « Traque » ; quand il est choisi, afficher vitesse confort (curseur) et difficulté.

## Tâches

- [ ] T1 — Types et logique pure de la Traque (TDD).
- [ ] T2 — Vitesse confort (TDD) et réglages à l'accueil (mode, curseur, difficulté, mémorisation).
- [ ] T3 — Types de sortie/résultat généralisés + écran de fin + historique (sorties Arcade existantes toujours lisibles ; test).
- [ ] T4 — Sons synthétisés + bouton son.
- [ ] T5 — Vue 3D du monstre + jauge d'écart HUD tablette + HUD 3D XR (écart, flèche, compte à rebours) + vibrations.
- [ ] T6 — Mode `traque` branché sur l'écran de course ; e2e `e2e/traque.spec.ts` (`/?modeles=0`, mode simulé, Auto coupé, vitesse basse → le monstre rattrape : évènement visible (message « Il t'a rattrapé ! ») et résultat en fin de séance) ; e2e XR existant toujours vert.
- [ ] T7 — Captures tablette (portrait/paysage, monstre proche visible) et XR émulé ; vérifications `tsc`, `vitest`, `e2e` ×2.
- [ ] T8 — Mise en ligne (contrôleur) et essai par l'utilisateur : Traque en mode simulé, accélérer avec « + » pendant les poussées, entendre les sons, se faire rattraper une fois, fin de séance ; puis dans le casque.
