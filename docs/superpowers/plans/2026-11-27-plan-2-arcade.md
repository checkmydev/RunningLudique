# Running Ludique — Plan 2 : Coureur automatique + mode Arcade

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pouvoir tester le jeu sans tapis (coureur automatique dans le mode simulé) et jouer au mode Arcade : 3 couloirs, rochers, barrières à sauter, caisses et créatures à tirer, pièces, combo, boss tous les 2 km — commandé par boutons à l'écran, clavier ou manette Bluetooth.

**Architecture:** La logique de l'Arcade est pure (`src/jeu/arcade/`), avancée à chaque image par le mode (`tick(dt, vitesse, actions)`), avec un générateur pseudo-aléatoire à graine pour des tests déterministes. Les commandes (`src/commandes/`) agrègent clavier, boutons et manette en `Action`. Un « mode de jeu » (`src/modes/`) branche logique, rendu 3D (`src/monde/arcade3d.ts`) et HUD sur l'écran de course existant, qui reste générique.

**Tech Stack:** inchangée (Vite, TypeScript, Three.js, Vitest, Playwright). API Gamepad du navigateur.

**Ordre des plans (révisé le 27/11, l'utilisateur n'a pas encore de tapis) :** 1 Fondations ✅ → **2 Arcade** → 3 Traque → 4 Fantôme → 5 Voyage (+ simulateur accéléré ×10) → 6 Méta → 7 Street View + finitions.

**Choix de règles (design §4.4, précisés ici) :**
- Couloirs −1/0/+1, 1,5 m de large. Gauche/droite = un couloir par appui.
- Un objet tous les 9 à 16 m (graine aléatoire) : 35 % rangée de 5 pièces, 20 % rocher, 20 % barrière, 13 % caisse, 12 % créature.
- Obstacle dans son couloir = touché, sauf en plein saut (1 s) : le saut passe au-dessus de tout (rochers, barrières, caisses, créatures). Les caisses et créatures peuvent aussi être abattues. Obstacle franchi sans être touché (ou dans un autre couloir) = esquive. (Révisé le 27/11 puis le 28/11 après les essais : le saut ne franchissait d’abord que les barrières, puis pas les créatures.)
- Tir (recharge 0,4 s) : détruit la caisse/créature la plus proche dans son couloir à 30 m maximum. Caisse = +5 pièces.
- Esquive / destruction = combo +1, +10 × multiplicateur. Multiplicateur = 1 + combo/5 (entier), maximum 5. Pièce = +1 pièce, +1 × multiplicateur.
- Touché : −10 pièces (pas en dessous de 0), combo à 0, 1 s d'invulnérabilité (trébuche).
- Boss à distances fixes, à 2, 4, 6 km… (même si le précédent est parti) : plus d'objets 20 m avant ; 15 points de vie ; change de couloir toutes les 4 s ; tire toutes les 3 s un projectile qui tombe 1,5 s plus tard dans un couloir (sauter ou changer de couloir pour l'éviter). Tir dans le couloir du boss = −1 PV, +20 × multiplicateur. Vaincu en moins de 60 s : +50 pièces, +500 points ; sinon il s'enfuit.
- Vitesse nulle (pause) : le jeu est figé.

## Structure des fichiers

```
src/
  capteurs/simulee.ts (+ .test)     MODIFIÉ : coureur automatique
  commandes/
    types.ts                        Action
    manette.ts (+ .test)            lecture manette (fronts montants)
    commandes.ts                    clavier + boutons + manette → file d'actions
  jeu/
    alea.ts (+ .test)               générateur à graine (mulberry32)
    arcade/
      types.ts                      états, objets, évènements, résultat
      arcade.ts (+ .test)           règles de l'Arcade
  monde/
    monde.ts                        MODIFIÉ : ajouter(), positionnerCoureur()
    decor.ts                        MODIFIÉ : chemin 5 m, lignes de couloirs
    arcade3d.ts                     objets, boss, projectiles en 3D
  modes/
    types.ts                        interface ModeJeu
    libre.ts                        mode sans jeu (comportement actuel)
    arcade.ts                       mode Arcade (logique + vue + HUD + commandes)
  seance/types.ts, seance.ts        MODIFIÉS : IdMode, resultat, terminer(date, mode)
  ecrans/accueil.ts, course.ts, fin.ts, app.ts, styles.css   MODIFIÉS
e2e/arcade.spec.ts
```

---

### Task 1 : Coureur automatique (simulateur)

**Files:**
- Modify: `src/capteurs/simulee.ts`, `src/capteurs/simulee.test.ts`, `src/ecrans/course.ts`, `src/styles.css`

- [ ] **Step 1 : Tests qui échouent** — ajouter à `src/capteurs/simulee.test.ts` :

```ts
import { vitesseAuto } from './simulee';

describe('vitesseAuto', () => {
  it('oscille entre 8 et 12 km/h sur 60 s', () => {
    expect(vitesseAuto(0)).toBe(10);
    expect(vitesseAuto(15)).toBe(12);
    expect(vitesseAuto(45)).toBe(8);
  });
});

describe('SourceSimulee en automatique', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('suit le profil automatique puis repasse en manuel au premier réglage', async () => {
    const s = new SourceSimulee();
    const vitesses: number[] = [];
    s.surMesure((m) => vitesses.push(m.vitesseKmh));
    await s.demarrer();
    s.activerAuto(true);
    expect(s.estAuto).toBe(true);
    vi.advanceTimersByTime(15_000);
    expect(vitesses.at(-1)).toBe(12);
    s.regler(8);
    expect(s.estAuto).toBe(false);
    vi.advanceTimersByTime(100);
    expect(vitesses.at(-1)).toBe(8);
    s.arreter();
  });
});
```

(Fusionner les imports `vi`, `beforeEach`, `afterEach` avec ceux déjà présents en tête de fichier.)

- [ ] **Step 2 : Vérifier l'échec** — Run: `npx vitest run src/capteurs/simulee.test.ts` → FAIL (`vitesseAuto` / `activerAuto` inexistants).

- [ ] **Step 3 : Implémenter dans `src/capteurs/simulee.ts`**

Ajouter la fonction exportée :

```ts
/** Profil du coureur automatique : 8 à 12 km/h, cycle de 60 s. */
export function vitesseAuto(tS: number): number {
  return Math.round((10 + 2 * Math.sin((2 * Math.PI * tS) / 60)) * 10) / 10;
}
```

Dans la classe `SourceSimulee` : champs `private auto = false;` et `private debutAutoMs = 0;`, puis :

```ts
  get estAuto(): boolean {
    return this.auto;
  }

  activerAuto(actif: boolean): void {
    this.auto = actif;
    this.debutAutoMs = Date.now();
  }
```

`regler(kmh)` commence par `this.auto = false;`. Dans le callback de `setInterval`, avant de construire la mesure :
`if (this.auto) this.vitesse = vitesseAuto((Date.now() - this.debutAutoMs) / 1000);`

- [ ] **Step 4 : Vérifier le succès** — Run: `npx vitest run src/capteurs/simulee.test.ts` → PASS.

- [ ] **Step 5 : Bouton « Auto » dans l'écran de course** — dans `src/ecrans/course.ts`, fonction `afficherCommandesSimulees(sim)`, remplacer le HTML des commandes par :

```ts
    el('commandes-simulees').innerHTML =
      '<button id="moins" data-testid="moins">−</button>' +
      '<button id="plus" data-testid="plus">+</button>' +
      '<button id="auto" data-testid="auto">Auto</button>';
```

et ajouter après les gestionnaires `moins`/`plus` existants :

```ts
    const boutonAuto = el('auto');
    const majAuto = () => boutonAuto.classList.toggle('actif', sim.estAuto);
    boutonAuto.onclick = () => {
      sim.activerAuto(!sim.estAuto);
      majAuto();
    };
```

Les gestionnaires `moins`, `plus` et les flèches haut/bas appellent `majAuto()` après `sim.regler(...)`.
Ajouter à `src/styles.css` : `button.actif { border-color: #ffd166; background: rgba(255, 209, 102, 0.25); }`

- [ ] **Step 6 : Vérifier** — `npx tsc --noEmit`, `npx vitest run`, `npm run e2e` → tout vert.

- [ ] **Step 7 : Commit** — `feat(simulateur): coureur automatique (8 à 12 km/h)`

---

### Task 2 : Commandes (clavier, boutons, manette)

**Files:**
- Create: `src/commandes/types.ts`, `src/commandes/manette.ts`, `src/commandes/manette.test.ts`, `src/commandes/commandes.ts`

- [ ] **Step 1 : `src/commandes/types.ts`**

```ts
export type Action = 'gauche' | 'droite' | 'sauter' | 'tirer';
```

- [ ] **Step 2 : Test qui échoue `src/commandes/manette.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { LecteurManette } from './manette';

const boutons = (...appuyes: number[]) => Array.from({ length: 17 }, (_, i) => appuyes.includes(i));

describe('LecteurManette', () => {
  it('ne signale une action qu’au moment de l’appui', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual(['sauter']);
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual([]);
    expect(l.lire({ boutons: boutons(), axeX: 0 })).toEqual([]);
    expect(l.lire({ boutons: boutons(0), axeX: 0 })).toEqual(['sauter']);
  });

  it('lit la croix, les tirs et le stick', () => {
    const l = new LecteurManette();
    expect(l.lire({ boutons: boutons(14), axeX: 0 })).toEqual(['gauche']);
    expect(l.lire({ boutons: boutons(), axeX: 0.9 })).toEqual(['droite']);
    expect(l.lire({ boutons: boutons(2), axeX: 0 })).toEqual(['tirer']);
    expect(l.lire({ boutons: boutons(), axeX: -0.3 })).toEqual([]);
  });
});
```

- [ ] **Step 3 : Vérifier l'échec** — `npx vitest run src/commandes` → FAIL.

- [ ] **Step 4 : `src/commandes/manette.ts`**

```ts
import type { Action } from './types';

/** Disposition standard de l'API Gamepad : 0=A, 1=B, 2=X, 5=R1, 12=haut, 14=gauche, 15=droite. */
const BOUTONS: ReadonlyArray<readonly [number, Action]> = [
  [14, 'gauche'],
  [15, 'droite'],
  [0, 'sauter'],
  [12, 'sauter'],
  [1, 'tirer'],
  [2, 'tirer'],
  [5, 'tirer'],
];
const SEUIL_STICK = 0.6;

export interface EtatManette {
  boutons: boolean[];
  axeX: number;
}

/** Transforme l'état brut d'une manette en actions, une seule fois par appui. */
export class LecteurManette {
  private precedent = new Set<Action>();

  lire(etat: EtatManette): Action[] {
    const actuel = new Set<Action>();
    for (const [i, action] of BOUTONS) if (etat.boutons[i]) actuel.add(action);
    if (etat.axeX < -SEUIL_STICK) actuel.add('gauche');
    if (etat.axeX > SEUIL_STICK) actuel.add('droite');
    const nouvelles = [...actuel].filter((a) => !this.precedent.has(a));
    this.precedent = actuel;
    return nouvelles;
  }
}
```

- [ ] **Step 5 : Vérifier le succès** — `npx vitest run src/commandes` → PASS.

- [ ] **Step 6 : `src/commandes/commandes.ts`** (DOM ; couvert par le test e2e de la Task 7)

```ts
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
```

- [ ] **Step 7 : Vérifier** — `npx tsc --noEmit`, `npx vitest run` → vert.

- [ ] **Step 8 : Commit** — `feat(commandes): clavier, boutons à l'écran et manette Bluetooth`

---

### Task 3 : Logique de l'Arcade

**Files:**
- Create: `src/jeu/alea.ts`, `src/jeu/alea.test.ts`, `src/jeu/arcade/types.ts`, `src/jeu/arcade/arcade.ts`, `src/jeu/arcade/arcade.test.ts`

- [ ] **Step 1 : Test du générateur `src/jeu/alea.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { creerAlea } from './alea';

describe('creerAlea', () => {
  it('est déterministe et reste dans [0, 1[', () => {
    const a = creerAlea(42);
    const b = creerAlea(42);
    const suite = Array.from({ length: 100 }, () => a());
    expect(Array.from({ length: 100 }, () => b())).toEqual(suite);
    expect(suite.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(suite).size).toBeGreaterThan(90);
  });
});
```

- [ ] **Step 2 : `src/jeu/alea.ts`** (après avoir vu le test échouer)

```ts
/** Générateur pseudo-aléatoire à graine (mulberry32). */
export function creerAlea(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- [ ] **Step 3 : `src/jeu/arcade/types.ts`**

```ts
export type Couloir = -1 | 0 | 1;
export type TypeObjet = 'rocher' | 'barriere' | 'piece' | 'caisse' | 'creature';

export interface Objet {
  id: number;
  type: TypeObjet;
  couloir: Couloir;
  /** Distance (m) depuis le départ de la partie. */
  d: number;
  actif: boolean;
}

export interface Projectile {
  id: number;
  couloir: Couloir;
  /** Secondes avant de toucher le sol au niveau du coureur. */
  impactDans: number;
}

export interface Boss {
  pv: number;
  pvMax: number;
  couloir: Couloir;
  tempsRestantS: number;
  prochainTirS: number;
  prochainDeplacementS: number;
  projectiles: Projectile[];
}

export type Evenement =
  | { type: 'piece' }
  | { type: 'touche' }
  | { type: 'esquive' }
  | { type: 'detruit'; objet: TypeObjet }
  | { type: 'boss-arrive' }
  | { type: 'boss-vaincu' }
  | { type: 'boss-parti' };

export interface EtatArcade {
  distanceM: number;
  couloir: Couloir;
  sautRestantS: number;
  trebucheRestantS: number;
  pieces: number;
  score: number;
  combo: number;
  multiplicateur: number;
  objets: Objet[];
  boss: Boss | null;
  bossVaincus: number;
  /** Évènements survenus pendant le dernier tick. */
  evenements: Evenement[];
}

export interface ResultatArcade {
  score: number;
  pieces: number;
  bossVaincus: number;
}
```

- [ ] **Step 4 : Tests de l'Arcade `src/jeu/arcade/arcade.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import type { Action } from '../../commandes/types';
import { Arcade } from './arcade';
import type { EtatArcade, Evenement } from './types';

/** Avance de `n` ticks de 0,1 s ; les actions ne sont envoyées qu'au premier tick. */
function avancer(a: Arcade, n: number, kmh: number, actions: Action[] = []) {
  const evenements: Evenement[] = [];
  let etat!: EtatArcade;
  for (let i = 0; i < n; i++) {
    etat = a.tick(0.1, kmh, i === 0 ? actions : []);
    evenements.push(...etat.evenements);
  }
  return { etat, evenements };
}

const sansGeneration = () => new Arcade({ graine: 1, generer: false });

describe('Arcade', () => {
  it('borne les couloirs', () => {
    const a = sansGeneration();
    expect(a.tick(0.1, 10, ['gauche', 'gauche']).couloir).toBe(-1);
    expect(a.tick(0.1, 10, ['droite', 'droite', 'droite']).couloir).toBe(1);
  });

  it('ramasse les pièces de son couloir seulement', () => {
    const a = sansGeneration();
    a.ajouter('piece', 0, 3);
    a.ajouter('piece', 1, 4);
    const { etat } = avancer(a, 20, 10.8);
    expect(etat.pieces).toBe(1);
    expect(etat.score).toBe(1);
  });

  it('touché par un rocher : pièces perdues, combo à zéro, trébuche', () => {
    const a = sansGeneration();
    for (let d = 1; d <= 12; d++) a.ajouter('piece', 0, d * 0.5);
    a.ajouter('rocher', 1, 7);
    a.ajouter('rocher', 0, 8);
    const { etat, evenements } = avancer(a, 30, 10.8);
    expect(evenements.filter((e) => e.type === 'touche')).toHaveLength(1);
    expect(etat.pieces).toBe(2); // 12 ramassées − 10
    expect(etat.combo).toBe(0);
    expect(etat.trebucheRestantS).toBeGreaterThan(0);
  });

  it('esquive un rocher dans un autre couloir', () => {
    const a = sansGeneration();
    a.ajouter('rocher', 1, 2);
    const { etat } = avancer(a, 10, 10.8);
    expect(etat.combo).toBe(1);
    expect(etat.score).toBe(10);
  });

  it('saute une barrière, sinon elle fait tomber', () => {
    const avecSaut = sansGeneration();
    avecSaut.ajouter('barriere', 0, 2);
    expect(avancer(avecSaut, 10, 10.8, ['sauter']).evenements.some((e) => e.type === 'esquive')).toBe(true);

    const sansSaut = sansGeneration();
    sansSaut.ajouter('barriere', 0, 2);
    expect(avancer(sansSaut, 10, 10.8).evenements.some((e) => e.type === 'touche')).toBe(true);
  });

  it('reste invulnérable une seconde après un choc', () => {
    const a = sansGeneration();
    a.ajouter('rocher', 0, 2);
    a.ajouter('rocher', 0, 3);
    const { evenements } = avancer(a, 20, 10.8);
    expect(evenements.filter((e) => e.type === 'touche')).toHaveLength(1);
  });

  it('tire sur la caisse la plus proche, avec une recharge', () => {
    const a = sansGeneration();
    a.ajouter('caisse', 0, 10);
    a.ajouter('creature', 0, 15);
    const etat = a.tick(0.1, 10, ['tirer', 'tirer']);
    expect(etat.evenements).toContainEqual({ type: 'detruit', objet: 'caisse' });
    expect(etat.evenements.filter((e) => e.type === 'detruit')).toHaveLength(1);
    expect(etat.pieces).toBe(5);
    expect(etat.objets.some((o) => o.type === 'creature')).toBe(true);
  });

  it('ne touche rien hors de portée', () => {
    const a = sansGeneration();
    a.ajouter('creature', 0, 40);
    expect(a.tick(0.1, 10, ['tirer']).evenements).toEqual([]);
  });

  it('est figé à l’arrêt', () => {
    const a = sansGeneration();
    const etat = a.tick(0.1, 0, ['gauche']);
    expect(etat.distanceM).toBe(0);
    expect(etat.couloir).toBe(0);
  });

  it('monte le multiplicateur toutes les 5 esquives', () => {
    const a = sansGeneration();
    for (let i = 1; i <= 5; i++) a.ajouter('rocher', 1, i * 2);
    const { etat } = avancer(a, 40, 10.8);
    expect(etat.combo).toBe(5);
    expect(etat.score).toBe(50);
    expect(etat.multiplicateur).toBe(2);
  });

  it('fait apparaître un boss à 2 km et le bat en le visant', () => {
    const a = sansGeneration();
    const { etat: arrivee, evenements } = avancer(a, 2005, 36); // marge pour les arrondis flottants
    expect(arrivee.boss).not.toBeNull();
    expect(evenements.some((e) => e.type === 'boss-arrive')).toBe(true);

    let etat = arrivee;
    for (let i = 0; i < 600 && etat.bossVaincus === 0; i++) {
      const actions: Action[] = ['tirer'];
      if (etat.boss && etat.boss.couloir < etat.couloir) actions.unshift('gauche');
      if (etat.boss && etat.boss.couloir > etat.couloir) actions.unshift('droite');
      etat = a.tick(0.1, 36, actions);
    }
    expect(etat.bossVaincus).toBe(1);
    expect(etat.boss).toBeNull();
    expect(etat.pieces).toBe(50); // les projectiles reçus avant (à 0 pièce) ne coûtent rien
  });

  it('laisse partir le boss au bout de 60 s', () => {
    const a = sansGeneration();
    avancer(a, 2005, 36);
    const { etat, evenements } = avancer(a, 610, 36);
    expect(etat.boss).toBeNull();
    expect(etat.bossVaincus).toBe(0);
    expect(evenements.some((e) => e.type === 'boss-parti')).toBe(true);
  });

  it('génère des objets devant le coureur, de façon reproductible', () => {
    const a = new Arcade({ graine: 42 });
    const b = new Arcade({ graine: 42 });
    const ea = avancer(a, 300, 36).etat;
    const eb = avancer(b, 300, 36).etat;
    expect(ea.objets.length).toBeGreaterThan(0);
    expect(ea.objets).toEqual(eb.objets);
    expect(ea.objets.every((o) => o.d > ea.distanceM - 5 && o.d <= ea.distanceM + 90)).toBe(true);
  });

  it('donne le résultat de la partie', () => {
    const a = sansGeneration();
    a.ajouter('piece', 0, 1);
    avancer(a, 5, 10.8);
    expect(a.resultat()).toEqual({ score: 1, pieces: 1, bossVaincus: 0 });
  });
});
```

- [ ] **Step 5 : Vérifier l'échec** — `npx vitest run src/jeu` → FAIL (module `./arcade` introuvable).

- [ ] **Step 6 : `src/jeu/arcade/arcade.ts`**

```ts
import type { Action } from '../../commandes/types';
import { creerAlea } from '../alea';
import type { Couloir, EtatArcade, ResultatArcade, TypeObjet } from './types';

export const REGLES = {
  dureeSautS: 0.8,
  dureeTrebucheS: 1,
  perteParTouche: 10,
  rechargeTirS: 0.4,
  porteeTirM: 30,
  premierObjetM: 30,
  intervalleMinM: 12,
  intervalleMaxM: 20,
  visibiliteM: 80,
  comboParPalier: 5,
  multiplicateurMax: 5,
  distanceBossM: 2000,
  pvBoss: 10,
  dureeBossS: 60,
  tirBossS: 3,
  volProjectileS: 1.5,
  deplacementBossS: 4,
  recompenseBossPieces: 50,
  recompenseBossScore: 500,
} as const;

export interface OptionsArcade {
  graine?: number;
  /** false : aucun objet généré (tests, scénarios). */
  generer?: boolean;
}

export class Arcade {
  private readonly e: EtatArcade = {
    distanceM: 0,
    couloir: 0,
    sautRestantS: 0,
    trebucheRestantS: 0,
    pieces: 0,
    score: 0,
    combo: 0,
    multiplicateur: 1,
    objets: [],
    boss: null,
    bossVaincus: 0,
    evenements: [],
  };
  private readonly alea: () => number;
  private readonly generationActive: boolean;
  private prochainId = 1;
  private prochainObjetM: number = REGLES.premierObjetM;
  private prochainBossM: number = REGLES.distanceBossM;
  private recharge = 0;

  constructor(options: OptionsArcade = {}) {
    this.alea = creerAlea(options.graine ?? Date.now());
    this.generationActive = options.generer ?? true;
    this.generer();
  }

  ajouter(type: TypeObjet, couloir: Couloir, d: number): void {
    this.e.objets.push({ id: this.prochainId++, type, couloir, d, actif: true });
  }

  /** Avance la partie de `dt` secondes à `vitesseKmh` ; renvoie une copie de l'état. */
  tick(dt: number, vitesseKmh: number, actions: Action[]): EtatArcade {
    const e = this.e;
    e.evenements = [];
    if (dt > 0 && vitesseKmh > 0) {
      for (const a of actions) this.agir(a);
      e.sautRestantS = Math.max(0, e.sautRestantS - dt);
      e.trebucheRestantS = Math.max(0, e.trebucheRestantS - dt);
      this.recharge = Math.max(0, this.recharge - dt);
      const avant = e.distanceM;
      e.distanceM += (vitesseKmh / 3.6) * dt;
      this.franchir(avant, e.distanceM);
      this.gererBoss(dt);
      this.generer();
      e.objets = e.objets.filter((o) => o.actif && o.d > e.distanceM - 5);
      e.multiplicateur = Math.min(REGLES.multiplicateurMax, 1 + Math.floor(e.combo / REGLES.comboParPalier));
    }
    return structuredClone(e);
  }

  resultat(): ResultatArcade {
    return { score: this.e.score, pieces: this.e.pieces, bossVaincus: this.e.bossVaincus };
  }

  private couloirAuHasard(): Couloir {
    return (Math.floor(this.alea() * 3) - 1) as Couloir;
  }

  private agir(a: Action): void {
    const e = this.e;
    if (a === 'gauche' && e.couloir > -1) e.couloir = (e.couloir - 1) as Couloir;
    if (a === 'droite' && e.couloir < 1) e.couloir = (e.couloir + 1) as Couloir;
    if (a === 'sauter' && e.sautRestantS === 0) e.sautRestantS = REGLES.dureeSautS;
    if (a === 'tirer' && this.recharge === 0) {
      this.recharge = REGLES.rechargeTirS;
      this.tirer();
    }
  }

  private tirer(): void {
    const e = this.e;
    if (e.boss) {
      if (e.boss.couloir !== e.couloir) return;
      e.boss.pv -= 1;
      e.score += 20 * e.multiplicateur;
      if (e.boss.pv <= 0) this.finirBoss(true);
      return;
    }
    const cible = e.objets
      .filter(
        (o) =>
          o.actif &&
          o.couloir === e.couloir &&
          (o.type === 'caisse' || o.type === 'creature') &&
          o.d > e.distanceM &&
          o.d - e.distanceM <= REGLES.porteeTirM,
      )
      .sort((a, b) => a.d - b.d)[0];
    if (!cible) return;
    cible.actif = false;
    e.combo += 1;
    e.score += 10 * e.multiplicateur;
    if (cible.type === 'caisse') e.pieces += 5;
    e.evenements.push({ type: 'detruit', objet: cible.type });
  }

  private franchir(avant: number, apres: number): void {
    const e = this.e;
    for (const o of e.objets) {
      if (!o.actif || o.d <= avant || o.d > apres) continue;
      const memeCouloir = o.couloir === e.couloir;
      if (o.type === 'piece') {
        if (memeCouloir) {
          o.actif = false;
          e.pieces += 1;
          e.score += e.multiplicateur;
          e.evenements.push({ type: 'piece' });
        }
        continue;
      }
      if (!memeCouloir || (o.type === 'barriere' && e.sautRestantS > 0)) {
        this.reussir();
        continue;
      }
      o.actif = false;
      this.toucher();
    }
  }

  private reussir(): void {
    const e = this.e;
    e.combo += 1;
    e.score += 10 * e.multiplicateur;
    e.evenements.push({ type: 'esquive' });
  }

  private toucher(): void {
    const e = this.e;
    if (e.trebucheRestantS > 0) return;
    e.pieces = Math.max(0, e.pieces - REGLES.perteParTouche);
    e.combo = 0;
    e.trebucheRestantS = REGLES.dureeTrebucheS;
    e.evenements.push({ type: 'touche' });
  }

  private generer(): void {
    const e = this.e;
    if (!this.generationActive || e.boss) return;
    while (
      this.prochainObjetM < e.distanceM + REGLES.visibiliteM &&
      this.prochainObjetM < this.prochainBossM - 20
    ) {
      this.placer(this.prochainObjetM);
      this.prochainObjetM += REGLES.intervalleMinM + this.alea() * (REGLES.intervalleMaxM - REGLES.intervalleMinM);
    }
  }

  private placer(d: number): void {
    const r = this.alea();
    const couloir = this.couloirAuHasard();
    if (r < 0.35) {
      for (let i = 0; i < 5; i++) this.ajouter('piece', couloir, d + i * 2);
      return;
    }
    const type: TypeObjet = r < 0.55 ? 'rocher' : r < 0.75 ? 'barriere' : r < 0.88 ? 'caisse' : 'creature';
    this.ajouter(type, couloir, d);
  }

  private gererBoss(dt: number): void {
    const e = this.e;
    if (!e.boss) {
      if (e.distanceM >= this.prochainBossM) {
        e.boss = {
          pv: REGLES.pvBoss,
          pvMax: REGLES.pvBoss,
          couloir: 0,
          tempsRestantS: REGLES.dureeBossS,
          prochainTirS: REGLES.tirBossS,
          prochainDeplacementS: REGLES.deplacementBossS,
          projectiles: [],
        };
        e.evenements.push({ type: 'boss-arrive' });
      }
      return;
    }
    const b = e.boss;
    b.tempsRestantS -= dt;
    b.prochainTirS -= dt;
    b.prochainDeplacementS -= dt;
    for (const p of b.projectiles) p.impactDans -= dt;
    for (const p of b.projectiles.filter((p) => p.impactDans <= 0)) {
      if (p.couloir === e.couloir && e.sautRestantS === 0) this.toucher();
      else this.reussir();
    }
    b.projectiles = b.projectiles.filter((p) => p.impactDans > 0);
    if (b.prochainTirS <= 0) {
      b.projectiles.push({ id: this.prochainId++, couloir: this.couloirAuHasard(), impactDans: REGLES.volProjectileS });
      b.prochainTirS += REGLES.tirBossS;
    }
    if (b.prochainDeplacementS <= 0) {
      b.couloir = this.couloirAuHasard();
      b.prochainDeplacementS += REGLES.deplacementBossS;
    }
    if (b.tempsRestantS <= 0) this.finirBoss(false);
  }

  private finirBoss(vaincu: boolean): void {
    const e = this.e;
    if (vaincu) {
      e.bossVaincus += 1;
      e.pieces += REGLES.recompenseBossPieces;
      e.score += REGLES.recompenseBossScore;
      e.evenements.push({ type: 'boss-vaincu' });
    } else {
      e.evenements.push({ type: 'boss-parti' });
    }
    e.boss = null;
    this.prochainBossM = e.distanceM + REGLES.distanceBossM;
    this.prochainObjetM = Math.max(this.prochainObjetM, e.distanceM + REGLES.premierObjetM);
  }
}
```

- [ ] **Step 7 : Vérifier le succès** — `npx vitest run src/jeu` → PASS (16 tests). Si un test échoue, corriger le code (les règles en tête de plan font foi), jamais affaiblir un test sans l'expliquer.

- [ ] **Step 8 : Commit** — `feat(arcade): règles du mode Arcade (couloirs, obstacles, tirs, combo, boss)`

---

### Task 4 : Arcade en 3D

**Files:**
- Modify: `src/monde/monde.ts`, `src/monde/decor.ts`
- Create: `src/monde/arcade3d.ts`

- [ ] **Step 1 : `src/monde/monde.ts`** — ajouter deux méthodes publiques :

```ts
  /** Ajoute un objet 3D à la scène (vues des modes de jeu). */
  ajouter(objet: THREE.Object3D): void {
    this.scene.add(objet);
  }

  /** Place le coureur (x : couloir, y : hauteur de saut). */
  positionnerCoureur(x: number, y: number): void {
    this.coureur.groupe.position.set(x, y, 0);
  }
```

- [ ] **Step 2 : `src/monde/decor.ts`** — chemin de 5 m de large (au lieu de 3) pour les 3 couloirs, et les dalles centrales remplacées par deux lignes de séparation de couloirs : dans la boucle des dalles, créer pour chaque `z` deux dalles (même géométrie et matériau partagés qu'aujourd'hui) en `x = -0.75` et `x = 0.75`. Les arbres commencent à `|x| ≥ 3.5` (au lieu de 3) : `cote * (3.5 + alea() * 15)`. Le test du décor doit rester vert.

- [ ] **Step 3 : `src/monde/arcade3d.ts`**

```ts
import * as THREE from 'three';
import { REGLES } from '../jeu/arcade/arcade';
import type { EtatArcade, TypeObjet } from '../jeu/arcade/types';

export const LARGEUR_COULOIR = 1.5;
const DISTANCE_BOSS = 25;

const mat = (color: number, emissive = 0x000000) =>
  new THREE.MeshStandardMaterial({ color, emissive, flatShading: true, roughness: 0.8 });

function creerObjet(type: TypeObjet): THREE.Object3D {
  const g = new THREE.Group();
  switch (type) {
    case 'rocher': {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), mat(0x8a8f98));
      m.position.y = 0.5;
      g.add(m);
      break;
    }
    case 'barriere': {
      const barre = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.18, 0.15), mat(0xffffff));
      barre.position.y = 0.55;
      const poteauG = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), mat(0xe63946));
      poteauG.position.set(-0.6, 0.3, 0);
      const poteauD = poteauG.clone();
      poteauD.position.x = 0.6;
      g.add(barre, poteauG, poteauD);
      break;
    }
    case 'piece': {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), mat(0xffd166, 0x6b4f00));
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.8;
      g.add(m);
      break;
    }
    case 'caisse': {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xb5793c));
      m.position.y = 0.4;
      g.add(m);
      break;
    }
    case 'creature': {
      const corps = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat(0x9b5de5));
      corps.position.y = 0.6;
      const oeilG = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), mat(0xffffff, 0x666666));
      oeilG.position.set(-0.16, 0.75, 0.42);
      const oeilD = oeilG.clone();
      oeilD.position.x = 0.16;
      g.add(corps, oeilG, oeilD);
      break;
    }
  }
  return g;
}

function creerBoss(): THREE.Group {
  const g = new THREE.Group();
  const corps = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.4), mat(0x2a9d8f));
  corps.position.y = 1.4;
  const oeilG = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), mat(0xffffff, 0x888888));
  oeilG.position.set(-0.5, 2, 0.71);
  const oeilD = oeilG.clone();
  oeilD.position.x = 0.5;
  const bouche = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.05), mat(0x1b1b1b));
  bouche.position.set(0, 1.2, 0.71);
  g.add(corps, oeilG, oeilD, bouche);
  return g;
}

/** Affiche l'état de l'Arcade : objets, boss et projectiles. N'a aucune règle de jeu. */
export class VueArcade {
  readonly groupe = new THREE.Group();
  private readonly objets = new Map<number, THREE.Object3D>();
  private readonly projectiles = new Map<number, THREE.Mesh>();
  private readonly boss = creerBoss();
  private readonly geoProjectile = new THREE.SphereGeometry(0.3, 8, 6);
  private readonly matProjectile = mat(0xff7b00, 0x7a2e00);
  private temps = 0;

  constructor() {
    this.boss.visible = false;
    this.boss.position.z = -DISTANCE_BOSS;
    this.groupe.add(this.boss);
  }

  synchroniser(etat: EtatArcade, dt: number): void {
    this.temps += dt;

    const vus = new Set<number>();
    for (const o of etat.objets) {
      if (!o.actif) continue;
      vus.add(o.id);
      let m = this.objets.get(o.id);
      if (!m) {
        m = creerObjet(o.type);
        this.objets.set(o.id, m);
        this.groupe.add(m);
      }
      m.position.x = o.couloir * LARGEUR_COULOIR;
      m.position.z = -(o.d - etat.distanceM);
      if (o.type === 'piece') m.rotation.y = this.temps * 3;
    }
    for (const [id, m] of this.objets) {
      if (!vus.has(id)) {
        this.groupe.remove(m);
        this.objets.delete(id);
      }
    }

    const b = etat.boss;
    this.boss.visible = b !== null;
    const projectilesVus = new Set<number>();
    if (b) {
      this.boss.position.x += (b.couloir * LARGEUR_COULOIR - this.boss.position.x) * Math.min(1, dt * 5);
      this.boss.position.y = Math.abs(Math.sin(this.temps * 2)) * 0.3;
      for (const p of b.projectiles) {
        projectilesVus.add(p.id);
        let m = this.projectiles.get(p.id);
        if (!m) {
          m = new THREE.Mesh(this.geoProjectile, this.matProjectile);
          this.projectiles.set(p.id, m);
          this.groupe.add(m);
        }
        const f = Math.max(0, p.impactDans / REGLES.volProjectileS); // 1 : au boss, 0 : au coureur
        m.position.set(p.couloir * LARGEUR_COULOIR, 0.6 + Math.sin(Math.PI * f) * 3, -DISTANCE_BOSS * f);
      }
    }
    for (const [id, m] of this.projectiles) {
      if (!projectilesVus.has(id)) {
        this.groupe.remove(m);
        this.projectiles.delete(id);
      }
    }
  }
}
```

- [ ] **Step 4 : Vérifier** — `npx tsc --noEmit`, `npx vitest run` → vert.

- [ ] **Step 5 : Commit** — `feat(monde): couloirs et vue 3D de l'Arcade`

---

### Task 5 : Modes de jeu branchés sur l'écran de course

**Files:**
- Modify: `src/seance/types.ts`, `src/seance/seance.ts`, `src/seance/seance.test.ts`, `src/ecrans/course.ts`, `src/styles.css`
- Create: `src/modes/types.ts`, `src/modes/libre.ts`, `src/modes/arcade.ts`

- [ ] **Step 1 : Types de sortie** — dans `src/seance/types.ts` :

```ts
import type { ResultatArcade } from '../jeu/arcade/types';

export type IdMode = 'libre' | 'arcade';
```

et dans `Sortie` : `mode: IdMode;` (au lieu de `'libre'`) et `resultat?: ResultatArcade;`.

- [ ] **Step 2 : `Seance.terminer(date, mode)`** — test d'abord, dans `src/seance/seance.test.ts` :

```ts
  it('enregistre le mode de jeu', () => {
    const s = new Seance();
    expect(s.terminer(new Date(), 'arcade').mode).toBe('arcade');
    expect(new Seance().terminer(new Date()).mode).toBe('libre');
  });
```

Puis `terminer(date: Date, mode: IdMode = 'libre'): Sortie` qui utilise `mode` au lieu de `'libre'`. `npx vitest run src/seance` → PASS.

- [ ] **Step 3 : `src/modes/types.ts`**

```ts
import type { ResultatArcade } from '../jeu/arcade/types';
import type { Monde } from '../monde/monde';
import type { EtatSeance, IdMode } from '../seance/types';

/** Ce qu'un mode de jeu ajoute à l'écran de course. */
export interface ModeJeu {
  readonly id: IdMode;
  /** Installe le HUD, les boutons et les objets 3D du mode dans l'écran `.course`. */
  monter(ecran: HTMLElement, monde: Monde | null): void;
  /** Appelé à chaque image, avant le rendu. */
  image(dt: number, etat: EtatSeance): void;
  resultat(): ResultatArcade | undefined;
  detruire(): void;
}
```

- [ ] **Step 4 : `src/modes/libre.ts`**

```ts
import type { ModeJeu } from './types';

/** Course sans jeu : le comportement du plan 1. */
export class ModeLibre implements ModeJeu {
  readonly id = 'libre' as const;
  monter(): void {}
  image(): void {}
  resultat(): undefined {
    return undefined;
  }
  detruire(): void {}
}
```

- [ ] **Step 5 : `src/modes/arcade.ts`**

```ts
import { Commandes } from '../commandes/commandes';
import { Arcade, REGLES } from '../jeu/arcade/arcade';
import type { EtatArcade, Evenement, ResultatArcade } from '../jeu/arcade/types';
import { LARGEUR_COULOIR, VueArcade } from '../monde/arcade3d';
import type { Monde } from '../monde/monde';
import type { EtatSeance } from '../seance/types';
import type { ModeJeu } from './types';

const MESSAGES: Partial<Record<Evenement['type'], string>> = {
  touche: 'Aïe !',
  'boss-arrive': 'Un boss approche !',
  'boss-vaincu': 'Boss vaincu ! +50 pièces',
  'boss-parti': 'Le boss s’est enfui…',
};
const DUREE_MESSAGE_S = 1.5;
const HAUTEUR_SAUT = 1.2;

interface ElementsHud {
  score: HTMLElement;
  pieces: HTMLElement;
  combo: HTMLElement;
  boss: HTMLElement;
  bossPv: HTMLElement;
  message: HTMLElement;
}

export class ModeArcade implements ModeJeu {
  readonly id = 'arcade' as const;
  private readonly arcade = new Arcade();
  private readonly commandes = new Commandes();
  private readonly vue = new VueArcade();
  private monde: Monde | null = null;
  private etat: EtatArcade = this.arcade.tick(0, 0, []);
  private x = 0;
  private messageRestantS = 0;
  private el: ElementsHud | null = null;

  monter(ecran: HTMLElement, monde: Monde | null): void {
    this.monde = monde;
    monde?.ajouter(this.vue.groupe);

    ecran.querySelector('.hud')!.insertAdjacentHTML(
      'beforeend',
      `<div class="arcade-stats"><span data-testid="score">0</span> pts · <span data-testid="pieces">0</span> pièces · <span data-testid="combo">×1</span></div>
       <div class="boss" data-testid="boss" hidden><div class="boss-barre"><div class="boss-pv"></div></div></div>`,
    );
    ecran.insertAdjacentHTML(
      'beforeend',
      `<div class="message-jeu" hidden></div>
       <div class="pave pave-gauche">
         <button data-testid="btn-gauche" aria-label="Couloir de gauche">◀</button>
         <button data-testid="btn-droite" aria-label="Couloir de droite">▶</button>
       </div>
       <div class="pave pave-droite">
         <button data-testid="btn-sauter">Sauter</button>
         <button data-testid="btn-tirer">Tirer</button>
       </div>`,
    );
    const q = (sel: string) => ecran.querySelector<HTMLElement>(sel)!;
    this.commandes.brancherBouton(q('[data-testid="btn-gauche"]'), 'gauche');
    this.commandes.brancherBouton(q('[data-testid="btn-droite"]'), 'droite');
    this.commandes.brancherBouton(q('[data-testid="btn-sauter"]'), 'sauter');
    this.commandes.brancherBouton(q('[data-testid="btn-tirer"]'), 'tirer');
    this.el = {
      score: q('[data-testid="score"]'),
      pieces: q('[data-testid="pieces"]'),
      combo: q('[data-testid="combo"]'),
      boss: q('[data-testid="boss"]'),
      bossPv: q('.boss-pv'),
      message: q('.message-jeu'),
    };
  }

  image(dt: number, etatSeance: EtatSeance): void {
    const vitesse = etatSeance.enPause ? 0 : etatSeance.vitesseKmh;
    const e = (this.etat = this.arcade.tick(dt, vitesse, this.commandes.prendre()));

    this.x += (e.couloir * LARGEUR_COULOIR - this.x) * Math.min(1, dt * 12);
    const y = e.sautRestantS > 0 ? Math.sin(Math.PI * (1 - e.sautRestantS / REGLES.dureeSautS)) * HAUTEUR_SAUT : 0;
    this.monde?.positionnerCoureur(this.x, y);
    this.vue.synchroniser(e, dt);

    if (!this.el) return;
    this.el.score.textContent = String(e.score);
    this.el.pieces.textContent = String(e.pieces);
    this.el.combo.textContent = `×${e.multiplicateur}`;
    this.el.boss.hidden = e.boss === null;
    if (e.boss) this.el.bossPv.style.width = `${(100 * e.boss.pv) / e.boss.pvMax}%`;
    for (const ev of e.evenements) {
      const texte = MESSAGES[ev.type];
      if (texte) {
        this.el.message.textContent = texte;
        this.el.message.hidden = false;
        this.messageRestantS = DUREE_MESSAGE_S;
      }
    }
    this.messageRestantS -= dt;
    if (this.messageRestantS <= 0) this.el.message.hidden = true;
  }

  resultat(): ResultatArcade {
    return this.arcade.resultat();
  }

  detruire(): void {
    this.commandes.detruire();
  }
}
```

- [ ] **Step 6 : Brancher le mode dans `src/ecrans/course.ts`** (le fichier a évolué depuis le plan 1 : l'adapter sans casser la logique de reconnexion)

1. Signature : `afficherCourse(racine: HTMLElement, source: SourceTapis, mode: ModeJeu, surFin: (sortie: Sortie) => void)`.
2. Juste après la création (ou l'échec) du `Monde` : `mode.monter(racine.querySelector<HTMLElement>('.course')!, monde);`
3. Dans la boucle de rendu, après `monde?.mettreAJour(...)` et avant `monde?.afficher()` : `mode.image(dt, etat);`
4. Dans le gestionnaire « Terminer », avant `monde?.detruire()` : `mode.detruire();` puis construire la sortie ainsi :

```ts
    const sortie = seance.terminer(new Date(), mode.id);
    const resultat = mode.resultat();
    if (resultat) sortie.resultat = resultat;
    surFin(sortie);
```

- [ ] **Step 7 : Styles** — ajouter à `src/styles.css` (les commandes de course passent en haut à droite pour libérer le bas de l'écran aux pavés de jeu) :

```css
.actions { top: 1rem; bottom: auto; }
.bandeau { top: 5.5rem; }
.arcade-stats { font-size: 1.2rem; font-weight: 700; }
.boss-barre { width: 14rem; height: 0.8rem; margin-top: 0.4rem; border-radius: 6px; overflow: hidden; background: rgba(255, 255, 255, 0.25); }
.boss-pv { width: 100%; height: 100%; background: #e63946; }
.message-jeu {
  position: absolute; top: 35%; left: 50%; transform: translateX(-50%); pointer-events: none;
  font-size: 2.2rem; font-weight: 800; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.5); white-space: nowrap;
}
.pave { position: absolute; bottom: 1.2rem; display: flex; gap: 0.8rem; }
.pave-gauche { left: 1.2rem; }
.pave-droite { right: 1.2rem; }
.pave button { min-width: 5.5rem; min-height: 5.5rem; font-size: 1.6rem; background: rgba(27, 42, 74, 0.7); }
.pave-gauche button { border-radius: 50%; }
.pave-droite button { border-radius: 18px; font-size: 1.2rem; }
```

- [ ] **Step 8 : Vérifier** — `npx tsc --noEmit` (l'appel dans `app.ts` sera corrigé en Task 6 : si `tsc` échoue uniquement sur `app.ts`, enchaîner directement la Task 6 et committer les deux ensemble).

- [ ] **Step 9 : Commit** — `feat(modes): modes de jeu sur l'écran de course, mode Arcade`

---

### Task 6 : Choix du mode, résultat et historique

**Files:**
- Modify: `src/ecrans/accueil.ts`, `src/app.ts`, `src/ecrans/fin.ts`, `src/styles.css`

- [ ] **Step 1 : Accueil** — `afficherAccueil(racine, db, surDepart: (source: SourceTapis, mode: IdMode) => void)`.
Ajouter, au-dessus des boutons de démarrage :

```html
<div class="modes">
  <button class="mode" data-mode="libre" data-testid="mode-libre">Course libre</button>
  <button class="mode" data-mode="arcade" data-testid="mode-arcade">Arcade<br /><small>couloirs, sauts, tirs, boss</small></button>
</div>
```

Logique : mode choisi par défaut = dernier mode utilisé, lu dans `localStorage` (clé `running-ludique.mode`, lecture et écriture dans un `try/catch`, repli sur `'libre'`). Un clic sur un bouton `.mode` le marque `actif` (classe) et retire `actif` des autres, et mémorise le choix. Les boutons « Connecter le Runn » et « Mode simulé » appellent `surDepart(source, modeChoisi)`.
Dans l'historique, ajouter après la durée : `${s.resultat ? ` — Arcade ${s.resultat.score} pts` : ''}`.

- [ ] **Step 2 : `src/app.ts`**

```ts
import { ModeArcade } from './modes/arcade';
import { ModeLibre } from './modes/libre';
import type { ModeJeu } from './modes/types';
import type { IdMode } from './seance/types';

const creerMode = (id: IdMode): ModeJeu => (id === 'arcade' ? new ModeArcade() : new ModeLibre());
```

et dans `lancerApp`, le rappel d'accueil devient `(source, idMode) => { void afficherCourse(racine, source, creerMode(idMode), async (sortie) => { ...inchangé... }); }`.

- [ ] **Step 3 : Fin de séance** — dans `src/ecrans/fin.ts`, si `sortie.resultat` existe, ajouter dans la `<dl>` :

```ts
`<dt>Score</dt><dd data-testid="resume-score">${sortie.resultat.score}</dd>
 <dt>Pièces</dt><dd>${sortie.resultat.pieces}</dd>
 <dt>Boss vaincus</dt><dd>${sortie.resultat.bossVaincus}</dd>`
```

- [ ] **Step 4 : Styles**

```css
.modes { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; margin-bottom: 1rem; }
.mode.actif { border-color: var(--accent); background: rgba(255, 90, 54, 0.25); }
```

- [ ] **Step 5 : Vérifier** — `npx tsc --noEmit`, `npx vitest run`, `npm run e2e` (le test existant doit toujours passer : il démarre en mode libre par défaut, contexte navigateur neuf donc `localStorage` vide).

- [ ] **Step 6 : Commit** — `feat(accueil): choix du mode, score en fin de partie et dans l'historique`

---

### Task 7 : Test de bout en bout de l'Arcade

**Files:**
- Create: `e2e/arcade.spec.ts`

- [ ] **Step 1 : `e2e/arcade.spec.ts`**

```ts
import { expect, test } from '@playwright/test';

test('partie d’arcade avec le coureur automatique', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('mode-arcade').click();
  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('btn-sauter')).toBeVisible();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');

  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyF');
  await page.getByTestId('btn-droite').click();
  await page.waitForTimeout(2000);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-score')).toBeVisible();
  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique')).toContainText('Arcade');
});
```

- [ ] **Step 2 : Lancer** — `npm run e2e` → 2 tests PASS.

- [ ] **Step 3 : Capture** — avec Playwright, une capture de l'écran Arcade en course (coureur auto, après ~5 s) dans `C:\Users\MGE\AppData\Local\Temp\claude\6e33be12cff698ac\778023f8-85fb-4a14-9c8d-5075dc3a5aed\scratchpad\arcade.png` (non commitée), pour vérification visuelle : couloirs, objets, pavés de boutons, score.

- [ ] **Step 4 : Commit** — `test(e2e): partie d'arcade en mode simulé`

---

### Task 8 : Mise en ligne (contrôleur)

- [ ] Fusionner la branche dans `main`, vérifier l'absence de secrets, pousser sur `checkmydev/RunningLudique` (compte gh `checkmydev`, puis revenir sur `MGE-Agilos`), suivre le déploiement GitHub Actions jusqu'au succès.
