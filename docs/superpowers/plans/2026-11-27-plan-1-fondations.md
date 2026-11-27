# Running Ludique — Plan 1 : Fondations

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Courir sur le tapis avec le Zwift Runn (ou en mode simulé) et voir un personnage low-poly courir dans un décor 3D à la vitesse réelle, avec vitesse/distance/durée affichées et la sortie enregistrée sur la tablette.

**Architecture:** Appli web statique (Vite + TypeScript). Les capteurs produisent des `MesureBrute` ; la `Seance` (logique pure, testée) filtre la vitesse, intègre la distance, gère la pause auto et échantillonne à 1 Hz ; le `Monde` Three.js ne fait qu'afficher ; les écrans sont du DOM simple ; les sorties vont dans IndexedDB.

**Tech Stack:** Vite 5, TypeScript 5, Three.js 0.170, idb 8, Vitest 2 (+ fake-indexeddb), Playwright 1.48, Web Bluetooth (FTMS / RSC), Screen Wake Lock, GitHub Pages.

**Design de référence :** `docs/superpowers/specs/2026-11-27-running-ludique-design.md`

## Feuille de route (plans suivants, écrits au moment de les lancer)

| Plan | Contenu |
|---|---|
| 1 (ce plan) | Fondations : capteurs, séance, monde 3D minimal, écrans, stockage, déploiement |
| 2 | Voyage : trajets OSRM précalculés, carte Leaflet, étapes, biomes dans le décor |
| 3 | Traque : monstre, poussées annoncées, sons, vitesse confort |
| 4 | Fantôme : rejeu des sorties, choix d'adversaire, narguage |
| 5 | Arcade + commandes : couloirs, obstacles, tirs, boss, manette (API Gamepad), modèles 3D CC0 |
| 6 | Méta : XP/niveaux, série + jetons, quêtes, coffres, pièces/boutique, collection, écran de fin complet |
| 7 | Finitions : cartes postales Street View, PWA installable, reprise de séance, qualité adaptative, export/import |

## Structure des fichiers (plan 1)

```
package.json, tsconfig.json, vite.config.ts, playwright.config.ts, index.html, .gitignore
.github/workflows/deploiement.yml
src/
  main.ts                 point d'entrée : ouvre la base, lance l'app
  app.ts                  enchaînement accueil → course → fin
  styles.css
  capteurs/
    types.ts              MesureBrute, SourceTapis
    ftms.ts (+ .test)     décodage Treadmill Data (0x2ACD)
    rsc.ts (+ .test)      décodage RSC Measurement (0x2A53)
    filtre.ts (+ .test)   rejet > 25 km/h + lissage
    simulee.ts (+ .test)  source pilotée au clavier / boutons
    runn.ts               source Web Bluetooth (non testable en unitaire)
  seance/
    types.ts              Echantillon, Sortie, EtatSeance
    seance.ts (+ .test)   durée, distance, pause auto, échantillons 1 Hz
  stockage/
    base.ts               ouverture IndexedDB
    sorties.ts (+ .test)  enregistrer / lister les sorties
  monde/
    decor.ts (+ .test)    sol, chemin, arbres qui défilent
    coureur.ts            personnage low-poly animé
    monde.ts              scène, caméra, lumières, rendu
  systeme/
    ecran.ts              Wake Lock
  ecrans/
    format.ts (+ .test)   durée, distance, allure
    accueil.ts, course.ts, fin.ts
e2e/
  seance.spec.ts
```

---

### Task 1 : Échafaudage du projet

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts`

- [ ] **Step 1 : Créer `package.json`**

```json
{
  "name": "running-ludique",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "e2e": "playwright test"
  },
  "dependencies": {
    "idb": "^8.0.0",
    "three": "^0.170.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.48.2",
    "@types/three": "^0.170.0",
    "@types/web-bluetooth": "^0.0.20",
    "fake-indexeddb": "^6.0.0",
    "typescript": "^5.6.3",
    "vite": "^5.4.10",
    "vitest": "^2.1.4"
  }
}
```

- [ ] **Step 2 : Créer `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client", "web-bluetooth"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true
  },
  "include": ["src", "e2e", "vite.config.ts", "playwright.config.ts"]
}
```

- [ ] **Step 3 : Créer `vite.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
```

- [ ] **Step 4 : Créer `index.html`**

```html
<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#1b2a4a" />
    <title>Running Ludique</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

- [ ] **Step 5 : Créer `.gitignore`**

```
node_modules/
dist/
test-results/
playwright-report/
```

- [ ] **Step 6 : Créer un `src/main.ts` provisoire**

```ts
document.querySelector<HTMLDivElement>('#app')!.textContent = 'Running Ludique';
```

- [ ] **Step 7 : Installer et vérifier**

Run: `npm install` puis `npm run build` puis `npx vitest run --passWithNoTests`
Expected : build OK (dossier `dist/` créé), Vitest « No test files found » sans erreur.

- [ ] **Step 8 : Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html .gitignore src/main.ts
git commit -m "chore: échafaudage Vite + TypeScript + Vitest"
```

---

### Task 2 : Décodeurs Bluetooth FTMS et RSC

FTMS Treadmill Data (0x2ACD), little-endian : `flags` uint16, puis champs présents dans l'ordre.
Bit 0 = « More Data » : **quand il vaut 0**, la vitesse instantanée (uint16, 0,01 km/h) est présente.
Bit 1 : vitesse moyenne (uint16). Bit 2 : distance totale (uint24). Bit 3 : inclinaison (sint16, 0,1 %) + angle de rampe (sint16).
On s'arrête après l'inclinaison (les champs suivants ne nous servent pas).

RSC Measurement (0x2A53) : `flags` uint8, vitesse uint16 (1/256 m/s), cadence uint8, puis champs optionnels ignorés.

**Files:**
- Create: `src/capteurs/ftms.ts`, `src/capteurs/ftms.test.ts`, `src/capteurs/rsc.ts`, `src/capteurs/rsc.test.ts`

- [ ] **Step 1 : Écrire les tests qui échouent**

`src/capteurs/ftms.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { decoderTreadmillData } from './ftms';

const trame = (octets: number[]) => new DataView(new Uint8Array(octets).buffer);

describe('decoderTreadmillData', () => {
  it('lit vitesse et inclinaison en sautant la distance', () => {
    // flags 0x000C : vitesse présente (bit0=0), distance (bit2), inclinaison (bit3)
    const r = decoderTreadmillData(
      trame([0x0c, 0x00, 0x1a, 0x04, 0xd2, 0x04, 0x00, 0x14, 0x00, 0x00, 0x00]),
    );
    expect(r.vitesseKmh).toBe(10.5);
    expect(r.inclinaisonPct).toBe(2);
  });

  it('gère une inclinaison négative', () => {
    const r = decoderTreadmillData(trame([0x08, 0x00, 0x00, 0x00, 0xf1, 0xff, 0x00, 0x00]));
    expect(r.vitesseKmh).toBe(0);
    expect(r.inclinaisonPct).toBe(-1.5);
  });

  it('renvoie une vitesse nulle (absente) quand More Data vaut 1', () => {
    const r = decoderTreadmillData(trame([0x01, 0x00]));
    expect(r.vitesseKmh).toBeNull();
    expect(r.inclinaisonPct).toBeNull();
  });

  it('saute la vitesse moyenne', () => {
    // flags 0x000A : vitesse, vitesse moyenne, inclinaison
    const r = decoderTreadmillData(
      trame([0x0a, 0x00, 0xe8, 0x03, 0x00, 0x00, 0x0a, 0x00, 0x00, 0x00]),
    );
    expect(r.vitesseKmh).toBe(10);
    expect(r.inclinaisonPct).toBe(1);
  });
});
```

`src/capteurs/rsc.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { decoderRscMesure } from './rsc';

const trame = (octets: number[]) => new DataView(new Uint8Array(octets).buffer);

describe('decoderRscMesure', () => {
  it('convertit 2,5 m/s en 9 km/h', () => {
    expect(decoderRscMesure(trame([0x00, 0x80, 0x02, 0xa0])).vitesseKmh).toBe(9);
  });

  it('ignore les champs optionnels', () => {
    const avecFoulee = trame([0x03, 0x00, 0x03, 0xb4, 0x64, 0x00, 0x10, 0x27, 0x00, 0x00]);
    expect(decoderRscMesure(avecFoulee).vitesseKmh).toBe(10.8);
  });
});
```

- [ ] **Step 2 : Lancer les tests, ils échouent**

Run: `npx vitest run src/capteurs`
Expected : FAIL, modules `./ftms` et `./rsc` introuvables.

- [ ] **Step 3 : Implémenter**

`src/capteurs/ftms.ts` :

```ts
export interface DonneesTapis {
  vitesseKmh: number | null;
  inclinaisonPct: number | null;
}

/** Décode la caractéristique FTMS Treadmill Data (0x2ACD). */
export function decoderTreadmillData(dv: DataView): DonneesTapis {
  let o = 0;
  const flags = dv.getUint16(o, true);
  o += 2;

  let vitesseKmh: number | null = null;
  if ((flags & 0x0001) === 0) {
    vitesseKmh = dv.getUint16(o, true) / 100;
    o += 2;
  }
  if (flags & 0x0002) o += 2; // vitesse moyenne
  if (flags & 0x0004) o += 3; // distance totale (uint24)

  let inclinaisonPct: number | null = null;
  if (flags & 0x0008) {
    inclinaisonPct = dv.getInt16(o, true) / 10;
    o += 4; // inclinaison + angle de rampe
  }
  return { vitesseKmh, inclinaisonPct };
}
```

`src/capteurs/rsc.ts` :

```ts
/** Décode la caractéristique RSC Measurement (0x2A53). */
export function decoderRscMesure(dv: DataView): { vitesseKmh: number } {
  const vitesseMs = dv.getUint16(1, true) / 256;
  return { vitesseKmh: Math.round(vitesseMs * 3.6 * 100) / 100 };
}
```

(0x0300 / 256 = 3 m/s = 10,8 km/h pour le deuxième test RSC.)

- [ ] **Step 4 : Lancer les tests, ils passent**

Run: `npx vitest run src/capteurs`
Expected : PASS (6 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/capteurs/ftms.ts src/capteurs/ftms.test.ts src/capteurs/rsc.ts src/capteurs/rsc.test.ts
git commit -m "feat(capteurs): décodage des trames FTMS et RSC"
```

---

### Task 3 : Filtre de vitesse

Règles : valeur non finie, négative ou > 25 km/h → ignorée (on garde la valeur précédente) ; < 0,5 km/h → 0 immédiatement ;
départ depuis 0 → valeur brute directement ; sinon moyenne exponentielle (alpha 0,3).

**Files:**
- Create: `src/capteurs/filtre.ts`, `src/capteurs/filtre.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

```ts
import { describe, expect, it } from 'vitest';
import { FiltreVitesse } from './filtre';

describe('FiltreVitesse', () => {
  it('prend la première valeur telle quelle puis lisse', () => {
    const f = new FiltreVitesse();
    expect(f.appliquer(10)).toBe(10);
    expect(f.appliquer(12)).toBeCloseTo(10.6, 5);
  });

  it('ignore les valeurs aberrantes', () => {
    const f = new FiltreVitesse();
    f.appliquer(10);
    expect(f.appliquer(40)).toBe(10);
    expect(f.appliquer(Number.NaN)).toBe(10);
    expect(f.appliquer(-1)).toBe(10);
  });

  it("passe à 0 immédiatement à l'arrêt", () => {
    const f = new FiltreVitesse();
    f.appliquer(10);
    expect(f.appliquer(0.3)).toBe(0);
    expect(f.appliquer(8)).toBe(8);
  });
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run: `npx vitest run src/capteurs/filtre.test.ts`
Expected : FAIL, module introuvable.

- [ ] **Step 3 : Implémenter `src/capteurs/filtre.ts`**

```ts
export class FiltreVitesse {
  private lissee = 0;

  constructor(
    private readonly alpha = 0.3,
    private readonly maxKmh = 25,
  ) {}

  appliquer(brute: number): number {
    if (!Number.isFinite(brute) || brute < 0 || brute > this.maxKmh) return this.lissee;
    if (brute < 0.5) {
      this.lissee = 0;
      return 0;
    }
    this.lissee = this.lissee > 0 ? this.alpha * brute + (1 - this.alpha) * this.lissee : brute;
    return this.lissee;
  }
}
```

- [ ] **Step 4 : Vérifier le succès**

Run: `npx vitest run src/capteurs/filtre.test.ts`
Expected : PASS (3 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/capteurs/filtre.ts src/capteurs/filtre.test.ts
git commit -m "feat(capteurs): filtre de vitesse (rejet et lissage)"
```

---

### Task 4 : Interface des sources et source simulée

**Files:**
- Create: `src/capteurs/types.ts`, `src/capteurs/simulee.ts`, `src/capteurs/simulee.test.ts`

- [ ] **Step 1 : Créer `src/capteurs/types.ts`**

```ts
export interface MesureBrute {
  /** Horodatage en millisecondes. */
  t: number;
  vitesseKmh: number;
  inclinaisonPct: number | null;
}

export type Ecouteur = (m: MesureBrute) => void;

export interface SourceTapis {
  readonly nom: string;
  demarrer(): Promise<void>;
  arreter(): void;
  surMesure(e: Ecouteur): void;
  surDeconnexion(e: () => void): void;
  /** Présent seulement pour les sources physiques. */
  reconnecter?(): Promise<void>;
}
```

- [ ] **Step 2 : Écrire le test qui échoue (`src/capteurs/simulee.test.ts`)**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourceSimulee } from './simulee';
import type { MesureBrute } from './types';

describe('SourceSimulee', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('émet 10 mesures par seconde à la vitesse réglée', async () => {
    const s = new SourceSimulee();
    const recues: MesureBrute[] = [];
    s.surMesure((m) => recues.push(m));
    await s.demarrer();
    s.regler(8);
    vi.advanceTimersByTime(1000);
    expect(recues).toHaveLength(10);
    expect(recues.every((m) => m.vitesseKmh === 8)).toBe(true);
    s.arreter();
    vi.advanceTimersByTime(1000);
    expect(recues).toHaveLength(10);
  });

  it('borne la vitesse entre 0 et 25 et arrondit au dixième', () => {
    const s = new SourceSimulee();
    s.regler(30);
    expect(s.vitesseKmh).toBe(25);
    s.regler(-2);
    expect(s.vitesseKmh).toBe(0);
    s.regler(7.26);
    expect(s.vitesseKmh).toBe(7.3);
  });
});
```

- [ ] **Step 3 : Vérifier l'échec**

Run: `npx vitest run src/capteurs/simulee.test.ts`
Expected : FAIL, module introuvable.

- [ ] **Step 4 : Implémenter `src/capteurs/simulee.ts`**

```ts
import type { Ecouteur, SourceTapis } from './types';

export class SourceSimulee implements SourceTapis {
  readonly nom = 'Simulé';
  private vitesse = 0;
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private readonly ecouteurs: Ecouteur[] = [];

  constructor(private readonly periodeMs = 100) {}

  get vitesseKmh(): number {
    return this.vitesse;
  }

  regler(kmh: number): void {
    this.vitesse = Math.min(25, Math.max(0, Math.round(kmh * 10) / 10));
  }

  async demarrer(): Promise<void> {
    this.arreter();
    this.minuterie = setInterval(() => {
      const m = { t: Date.now(), vitesseKmh: this.vitesse, inclinaisonPct: null };
      this.ecouteurs.forEach((e) => e(m));
    }, this.periodeMs);
  }

  arreter(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
  }

  surMesure(e: Ecouteur): void {
    this.ecouteurs.push(e);
  }

  surDeconnexion(): void {
    // une source simulée ne se déconnecte jamais
  }
}
```

- [ ] **Step 5 : Vérifier le succès**

Run: `npx vitest run src/capteurs/simulee.test.ts`
Expected : PASS (2 tests).

- [ ] **Step 6 : Commit**

```bash
git add src/capteurs/types.ts src/capteurs/simulee.ts src/capteurs/simulee.test.ts
git commit -m "feat(capteurs): interface SourceTapis et source simulée"
```

---

### Task 5 : Séance (durée, distance, pause auto, échantillons)

Règles : `dt` entre deux mesures borné à [0, 2 s] ; vitesse filtrée (Task 3) ; si la vitesse vaut 0, on cumule le temps à l'arrêt
et la séance passe en pause **au-delà de 5 s** ; hors pause, la durée et la distance (vitesse / 3,6 × dt) avancent ;
un échantillon est ajouté à chaque nouvelle seconde entière de durée.

**Files:**
- Create: `src/seance/types.ts`, `src/seance/seance.ts`, `src/seance/seance.test.ts`

- [ ] **Step 1 : Créer `src/seance/types.ts`**

```ts
export interface Echantillon {
  /** Seconde de course (1, 2, 3…). */
  s: number;
  vitesseKmh: number;
  distanceM: number;
}

export interface Sortie {
  id?: number;
  /** Date ISO de fin. */
  date: string;
  mode: 'libre';
  dureeS: number;
  distanceM: number;
  echantillons: Echantillon[];
}

export interface EtatSeance {
  dureeS: number;
  distanceM: number;
  vitesseKmh: number;
  enPause: boolean;
}
```

- [ ] **Step 2 : Écrire le test qui échoue (`src/seance/seance.test.ts`)**

```ts
import { describe, expect, it } from 'vitest';
import { Seance } from './seance';

const envoyer = (s: Seance, deMs: number, aMs: number, vitesseKmh: number) => {
  for (let t = deMs; t < aMs; t += 100) s.recevoir({ t, vitesseKmh, inclinaisonPct: null });
};

describe('Seance', () => {
  it('intègre la distance et échantillonne chaque seconde', () => {
    const s = new Seance();
    envoyer(s, 0, 10_000, 10.8); // 3 m/s
    const e = s.etat();
    expect(e.dureeS).toBeCloseTo(9.9, 5);
    expect(e.distanceM).toBeCloseTo(29.7, 5);
    const sortie = s.terminer(new Date('2026-11-27T10:00:00Z'));
    expect(sortie.echantillons).toHaveLength(9);
    expect(sortie.echantillons[0]).toEqual({ s: 1, vitesseKmh: 10.8, distanceM: 3 });
    expect(sortie.date).toBe('2026-11-27T10:00:00.000Z');
    expect(sortie.mode).toBe('libre');
  });

  it('se met en pause après plus de 5 s à l’arrêt puis reprend', () => {
    const s = new Seance();
    envoyer(s, 0, 2_000, 10.8);
    envoyer(s, 2_000, 10_000, 0);
    const e = s.etat();
    expect(e.enPause).toBe(true);
    expect(e.distanceM).toBeCloseTo(5.7, 5);
    expect(e.dureeS).toBeGreaterThan(6.7);
    expect(e.dureeS).toBeLessThan(7.0);
    expect(s.recevoir({ t: 10_000, vitesseKmh: 9, inclinaisonPct: null }).enPause).toBe(false);
  });

  it('borne un trou de mesures à 2 s', () => {
    const s = new Seance();
    s.recevoir({ t: 0, vitesseKmh: 10.8, inclinaisonPct: null });
    s.recevoir({ t: 30_000, vitesseKmh: 10.8, inclinaisonPct: null });
    expect(s.etat().dureeS).toBe(2);
    expect(s.etat().distanceM).toBeCloseTo(6, 5);
  });
});
```

- [ ] **Step 3 : Vérifier l'échec**

Run: `npx vitest run src/seance`
Expected : FAIL, module `./seance` introuvable.

- [ ] **Step 4 : Implémenter `src/seance/seance.ts`**

```ts
import { FiltreVitesse } from '../capteurs/filtre';
import type { MesureBrute } from '../capteurs/types';
import type { Echantillon, EtatSeance, Sortie } from './types';

const PAUSE_APRES_S = 5;
const TROU_MAX_S = 2;
const arrondi1 = (x: number) => Math.round(x * 10) / 10;

export class Seance {
  private readonly filtre = new FiltreVitesse();
  private dernierT: number | null = null;
  private dureeS = 0;
  private distanceM = 0;
  private vitesseKmh = 0;
  private arretDepuisS = 0;
  private enPause = false;
  private readonly echantillons: Echantillon[] = [];

  recevoir(m: MesureBrute): EtatSeance {
    const dt =
      this.dernierT === null ? 0 : Math.min(TROU_MAX_S, Math.max(0, (m.t - this.dernierT) / 1000));
    this.dernierT = m.t;
    this.vitesseKmh = this.filtre.appliquer(m.vitesseKmh);

    if (this.vitesseKmh === 0) {
      this.arretDepuisS += dt;
      this.enPause = this.arretDepuisS > PAUSE_APRES_S;
    } else {
      this.arretDepuisS = 0;
      this.enPause = false;
    }

    if (!this.enPause) {
      this.dureeS += dt;
      this.distanceM += (this.vitesseKmh / 3.6) * dt;
      const seconde = Math.floor(this.dureeS + 1e-6);
      while (this.echantillons.length < seconde) {
        this.echantillons.push({
          s: this.echantillons.length + 1,
          vitesseKmh: arrondi1(this.vitesseKmh),
          distanceM: arrondi1(this.distanceM),
        });
      }
    }
    return this.etat();
  }

  etat(): EtatSeance {
    return {
      dureeS: this.dureeS,
      distanceM: this.distanceM,
      vitesseKmh: this.vitesseKmh,
      enPause: this.enPause,
    };
  }

  terminer(date: Date): Sortie {
    return {
      date: date.toISOString(),
      mode: 'libre',
      dureeS: arrondi1(this.dureeS),
      distanceM: arrondi1(this.distanceM),
      echantillons: [...this.echantillons],
    };
  }
}
```

- [ ] **Step 5 : Vérifier le succès**

Run: `npx vitest run src/seance`
Expected : PASS (3 tests).

- [ ] **Step 6 : Commit**

```bash
git add src/seance
git commit -m "feat(seance): durée, distance, pause auto et échantillons 1 Hz"
```

---

### Task 6 : Formats d'affichage

**Files:**
- Create: `src/ecrans/format.ts`, `src/ecrans/format.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

```ts
import { describe, expect, it } from 'vitest';
import { formaterAllure, formaterDistance, formaterDuree } from './format';

describe('formats', () => {
  it('durée', () => {
    expect(formaterDuree(0)).toBe('0:00');
    expect(formaterDuree(65.4)).toBe('1:05');
    expect(formaterDuree(3725)).toBe('1:02:05');
  });

  it('distance', () => {
    expect(formaterDistance(850.4)).toBe('850 m');
    expect(formaterDistance(1250)).toBe('1,25 km');
  });

  it('allure', () => {
    expect(formaterAllure(1000, 330)).toBe('5:30 /km');
    expect(formaterAllure(0, 10)).toBe('—');
    expect(formaterAllure(5, 10)).toBe('—');
  });
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run: `npx vitest run src/ecrans/format.test.ts`
Expected : FAIL, module introuvable.

- [ ] **Step 3 : Implémenter `src/ecrans/format.ts`**

```ts
const deuxChiffres = (n: number) => n.toString().padStart(2, '0');

export function formaterDuree(secondes: number): string {
  const total = Math.floor(secondes);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${deuxChiffres(m)}:${deuxChiffres(s)}` : `${m}:${deuxChiffres(s)}`;
}

export function formaterDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formaterAllure(distanceM: number, dureeS: number): string {
  if (distanceM < 10 || dureeS <= 0) return '—';
  const secParKm = Math.round(dureeS / (distanceM / 1000));
  return `${Math.floor(secParKm / 60)}:${deuxChiffres(secParKm % 60)} /km`;
}
```

- [ ] **Step 4 : Vérifier le succès**

Run: `npx vitest run src/ecrans/format.test.ts`
Expected : PASS (3 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/ecrans/format.ts src/ecrans/format.test.ts
git commit -m "feat(ecrans): formats durée, distance, allure"
```

---

### Task 7 : Stockage des sorties (IndexedDB)

**Files:**
- Create: `src/stockage/base.ts`, `src/stockage/sorties.ts`, `src/stockage/sorties.test.ts`

- [ ] **Step 1 : Créer `src/stockage/base.ts`**

```ts
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sortie } from '../seance/types';

export interface SchemaRL extends DBSchema {
  sorties: { key: number; value: Sortie; indexes: { parDate: string } };
}

export type Base = IDBPDatabase<SchemaRL>;

export function ouvrirBase(nom = 'running-ludique'): Promise<Base> {
  return openDB<SchemaRL>(nom, 1, {
    upgrade(db) {
      const sorties = db.createObjectStore('sorties', { keyPath: 'id', autoIncrement: true });
      sorties.createIndex('parDate', 'date');
    },
  });
}
```

- [ ] **Step 2 : Écrire le test qui échoue (`src/stockage/sorties.test.ts`)**

```ts
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Sortie } from '../seance/types';
import { ouvrirBase } from './base';
import { enregistrerSortie, listerSorties } from './sorties';

const sortie = (date: string, distanceM: number): Sortie => ({
  date,
  mode: 'libre',
  dureeS: 600,
  distanceM,
  echantillons: [{ s: 1, vitesseKmh: 10, distanceM: 2.8 }],
});

describe('sorties', () => {
  it('enregistre et liste de la plus récente à la plus ancienne', async () => {
    const db = await ouvrirBase(`test-${crypto.randomUUID()}`);
    const id = await enregistrerSortie(db, sortie('2026-11-25T08:00:00.000Z', 3000));
    await enregistrerSortie(db, sortie('2026-11-27T08:00:00.000Z', 5000));
    expect(typeof id).toBe('number');
    const liste = await listerSorties(db);
    expect(liste.map((s) => s.distanceM)).toEqual([5000, 3000]);
    expect(liste[1].id).toBe(id);
    expect(liste[0].echantillons).toHaveLength(1);
  });
});
```

- [ ] **Step 3 : Vérifier l'échec**

Run: `npx vitest run src/stockage`
Expected : FAIL, module `./sorties` introuvable.

- [ ] **Step 4 : Implémenter `src/stockage/sorties.ts`**

```ts
import type { Sortie } from '../seance/types';
import type { Base } from './base';

export async function enregistrerSortie(db: Base, sortie: Sortie): Promise<number> {
  const sansId: Sortie = { ...sortie };
  delete sansId.id; // laisser IndexedDB attribuer l'identifiant
  return db.add('sorties', sansId);
}

export async function listerSorties(db: Base): Promise<Sortie[]> {
  const toutes = await db.getAllFromIndex('sorties', 'parDate');
  return toutes.reverse();
}
```

- [ ] **Step 5 : Vérifier le succès**

Run: `npx vitest run src/stockage`
Expected : PASS (1 test).

- [ ] **Step 6 : Commit**

```bash
git add src/stockage
git commit -m "feat(stockage): enregistrement des sorties dans IndexedDB"
```

---

### Task 8 : Source Runn (Web Bluetooth)

Non testable en unitaire (il faut l'appareil) : la logique de décodage est déjà testée (Task 2). Vérifié par `tsc` ici,
puis sur le tapis (Task 13).

**Files:**
- Create: `src/capteurs/runn.ts`

- [ ] **Step 1 : Implémenter `src/capteurs/runn.ts`**

```ts
import { decoderTreadmillData } from './ftms';
import { decoderRscMesure } from './rsc';
import type { Ecouteur, MesureBrute, SourceTapis } from './types';

const FTMS = 0x1826;
const TREADMILL_DATA = 0x2acd;
const RSC = 0x1814;
const RSC_MESURE = 0x2a53;

export function bluetoothDisponible(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export class RunnSource implements SourceTapis {
  readonly nom = 'Runn';
  private appareil: BluetoothDevice | null = null;
  private caracteristique: BluetoothRemoteGATTCharacteristic | null = null;
  private readonly ecouteurs: Ecouteur[] = [];
  private readonly deconnexions: Array<() => void> = [];
  private arretVolontaire = false;
  private decoder: (dv: DataView) => MesureBrute | null = () => null;

  private readonly surValeur = (ev: Event) => {
    const valeur = (ev.target as BluetoothRemoteGATTCharacteristic).value;
    if (!valeur) return;
    const m = this.decoder(valeur);
    if (m) this.ecouteurs.forEach((e) => e(m));
  };

  async demarrer(): Promise<void> {
    if (!bluetoothDisponible()) {
      throw new Error('Ce navigateur ne gère pas le Bluetooth (utilise Chrome sur Android).');
    }
    this.appareil = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS] }, { services: [RSC] }, { namePrefix: 'RUNN' }],
      optionalServices: [FTMS, RSC],
    });
    this.appareil.addEventListener('gattserverdisconnected', () => {
      if (!this.arretVolontaire) this.deconnexions.forEach((f) => f());
    });
    await this.connecter();
  }

  async reconnecter(): Promise<void> {
    await this.connecter();
  }

  private async connecter(): Promise<void> {
    if (!this.appareil?.gatt) throw new Error('Aucun appareil sélectionné.');
    const serveur = await this.appareil.gatt.connect();
    this.caracteristique?.removeEventListener('characteristicvaluechanged', this.surValeur);

    let car: BluetoothRemoteGATTCharacteristic;
    try {
      const service = await serveur.getPrimaryService(FTMS);
      car = await service.getCharacteristic(TREADMILL_DATA);
      this.decoder = (dv) => {
        const d = decoderTreadmillData(dv);
        return d.vitesseKmh === null
          ? null
          : { t: Date.now(), vitesseKmh: d.vitesseKmh, inclinaisonPct: d.inclinaisonPct };
      };
    } catch {
      const service = await serveur.getPrimaryService(RSC);
      car = await service.getCharacteristic(RSC_MESURE);
      this.decoder = (dv) => ({ t: Date.now(), vitesseKmh: decoderRscMesure(dv).vitesseKmh, inclinaisonPct: null });
    }
    car.addEventListener('characteristicvaluechanged', this.surValeur);
    await car.startNotifications();
    this.caracteristique = car;
  }

  arreter(): void {
    this.arretVolontaire = true;
    this.appareil?.gatt?.disconnect();
  }

  surMesure(e: Ecouteur): void {
    this.ecouteurs.push(e);
  }

  surDeconnexion(e: () => void): void {
    this.deconnexions.push(e);
  }
}
```

- [ ] **Step 2 : Vérifier la compilation**

Run: `npx tsc --noEmit`
Expected : aucune erreur.

- [ ] **Step 3 : Commit**

```bash
git add src/capteurs/runn.ts
git commit -m "feat(capteurs): source Runn via Web Bluetooth (FTMS, repli RSC)"
```

---

### Task 9 : Monde 3D minimal

Décor qui défile (sol, chemin, dalles, arbres low-poly), personnage en primitives low-poly animé selon la vitesse,
caméra derrière lui. Les modèles CC0 viendront au plan 5.

**Files:**
- Create: `src/monde/decor.ts`, `src/monde/decor.test.ts`, `src/monde/coureur.ts`, `src/monde/monde.ts`

- [ ] **Step 1 : Écrire le test du décor (`src/monde/decor.test.ts`)**

```ts
import { describe, expect, it } from 'vitest';
import { Decor } from './decor';

describe('Decor', () => {
  it('recycle les objets pour qu’ils restent dans la bande visible', () => {
    const d = new Decor(() => 0.5);
    d.avancer(250);
    d.avancer(3.3);
    const zs = d.positionsZ();
    expect(zs.length).toBeGreaterThan(50);
    expect(zs.every((z) => z <= 10 && z > -90)).toBe(true);
  });
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run: `npx vitest run src/monde`
Expected : FAIL, module introuvable.

- [ ] **Step 3 : Implémenter `src/monde/decor.ts`**

```ts
import * as THREE from 'three';

const LONGUEUR = 100;
const Z_MAX = 10;

function creerArbre(alea: () => number): THREE.Group {
  const arbre = new THREE.Group();
  const tronc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.2, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, flatShading: true, roughness: 1 }),
  );
  tronc.position.y = 0.5;
  const hauteur = 1.5 + alea() * 1.5;
  const feuillage = new THREE.Mesh(
    new THREE.ConeGeometry(0.8 + alea() * 0.4, hauteur, 6),
    new THREE.MeshStandardMaterial({ color: alea() < 0.5 ? 0x2e8b57 : 0x3cb371, flatShading: true, roughness: 1 }),
  );
  feuillage.position.y = 1 + hauteur / 2;
  arbre.add(tronc, feuillage);
  return arbre;
}

export class Decor {
  readonly groupe = new THREE.Group();
  private readonly mobiles: THREE.Object3D[] = [];

  constructor(alea: () => number = Math.random) {
    const sol = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0x7cc957, roughness: 1 }),
    );
    sol.rotation.x = -Math.PI / 2;

    const chemin = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 200),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 1 }),
    );
    chemin.rotation.x = -Math.PI / 2;
    chemin.position.y = 0.01;
    this.groupe.add(sol, chemin);

    const matDalle = new THREE.MeshStandardMaterial({ color: 0xf3e2c3, roughness: 1 });
    for (let z = Z_MAX; z > Z_MAX - LONGUEUR; z -= 4) {
      const dalle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 1.2), matDalle);
      dalle.position.set(0, 0.02, z);
      this.ajouterMobile(dalle);
    }
    for (let i = 0; i < 50; i++) {
      const arbre = creerArbre(alea);
      const cote = alea() < 0.5 ? -1 : 1;
      arbre.position.set(cote * (3 + alea() * 15), 0, Z_MAX - alea() * (LONGUEUR - 1));
      this.ajouterMobile(arbre);
    }
  }

  private ajouterMobile(o: THREE.Object3D): void {
    this.mobiles.push(o);
    this.groupe.add(o);
  }

  /** Fait défiler le décor vers le coureur de `metres`. */
  avancer(metres: number): void {
    for (const o of this.mobiles) {
      o.position.z += metres;
      while (o.position.z > Z_MAX) o.position.z -= LONGUEUR;
    }
  }

  positionsZ(): number[] {
    return this.mobiles.map((o) => o.position.z);
  }
}
```

- [ ] **Step 4 : Vérifier le succès**

Run: `npx vitest run src/monde`
Expected : PASS (1 test).

- [ ] **Step 5 : Implémenter `src/monde/coureur.ts`**

```ts
import * as THREE from 'three';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });

function membre(longueur: number, couleur: number): THREE.Group {
  const pivot = new THREE.Group();
  const segment = new THREE.Mesh(new THREE.BoxGeometry(0.18, longueur, 0.18), mat(couleur));
  segment.position.y = -longueur / 2;
  pivot.add(segment);
  return pivot;
}

export class Coureur {
  readonly groupe = new THREE.Group();
  private readonly corps = new THREE.Group();
  private readonly brasG = membre(0.6, 0xffc48a);
  private readonly brasD = membre(0.6, 0xffc48a);
  private readonly jambeG = membre(0.8, 0x1b2a4a);
  private readonly jambeD = membre(0.8, 0x1b2a4a);
  private phase = 0;

  constructor() {
    const torse = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.3), mat(0xff5a36));
    torse.position.y = 1.25;
    const tete = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), mat(0xffc48a));
    tete.position.y = 1.85;
    this.brasG.position.set(-0.36, 1.55, 0);
    this.brasD.position.set(0.36, 1.55, 0);
    this.jambeG.position.set(-0.14, 0.9, 0);
    this.jambeD.position.set(0.14, 0.9, 0);
    this.corps.add(torse, tete, this.brasG, this.brasD, this.jambeG, this.jambeD);
    this.groupe.add(this.corps);
  }

  animer(vitesseKmh: number, dt: number): void {
    if (vitesseKmh > 0) {
      this.phase += dt * (6 + vitesseKmh * 0.6);
      const amplitude = Math.min(0.9, 0.2 + vitesseKmh * 0.05);
      const s = Math.sin(this.phase) * amplitude;
      this.jambeG.rotation.x = s;
      this.jambeD.rotation.x = -s;
      this.brasG.rotation.x = -s;
      this.brasD.rotation.x = s;
      this.corps.position.y = Math.abs(Math.sin(this.phase)) * 0.08;
    } else {
      for (const m of [this.jambeG, this.jambeD, this.brasG, this.brasD]) m.rotation.x *= 0.85;
      this.corps.position.y *= 0.85;
    }
  }
}
```

- [ ] **Step 6 : Implémenter `src/monde/monde.ts`**

```ts
import * as THREE from 'three';
import { Coureur } from './coureur';
import { Decor } from './decor';

export class Monde {
  private readonly rendu: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  private readonly coureur = new Coureur();
  private readonly decor = new Decor();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.rendu = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x9fd8ff);
    this.scene.fog = new THREE.Fog(0x9fd8ff, 30, 90);
    this.camera.position.set(0, 3.2, 6);
    this.camera.lookAt(0, 1, -4);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8f3c, 1.2));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.5);
    soleil.position.set(5, 10, 4);
    this.scene.add(soleil, this.decor.groupe, this.coureur.groupe);
    this.redimensionner();
  }

  redimensionner(): void {
    const l = this.canvas.clientWidth;
    const h = Math.max(1, this.canvas.clientHeight);
    this.rendu.setSize(l, h, false);
    this.camera.aspect = l / h;
    this.camera.updateProjectionMatrix();
  }

  mettreAJour(vitesseKmh: number, dt: number): void {
    this.decor.avancer((vitesseKmh / 3.6) * dt);
    this.coureur.animer(vitesseKmh, dt);
  }

  afficher(): void {
    this.rendu.render(this.scene, this.camera);
  }

  detruire(): void {
    this.rendu.dispose();
  }
}
```

- [ ] **Step 7 : Vérifier compilation et tests**

Run: `npx tsc --noEmit` puis `npx vitest run`
Expected : aucune erreur, tous les tests PASS.

- [ ] **Step 8 : Commit**

```bash
git add src/monde
git commit -m "feat(monde): décor qui défile et coureur low-poly animé"
```

---

### Task 10 : Écrans, enchaînement et écran allumé

**Files:**
- Create: `src/systeme/ecran.ts`, `src/ecrans/accueil.ts`, `src/ecrans/course.ts`, `src/ecrans/fin.ts`, `src/app.ts`, `src/styles.css`
- Modify: `src/main.ts` (remplacé entièrement)

- [ ] **Step 1 : `src/systeme/ecran.ts`**

```ts
/** Empêche la mise en veille ; renvoie la fonction qui libère le verrou. */
export async function garderEcranAllume(): Promise<() => void> {
  let verrou: WakeLockSentinel | null = null;
  const demander = async () => {
    try {
      verrou = 'wakeLock' in navigator ? await navigator.wakeLock.request('screen') : null;
    } catch {
      verrou = null;
    }
  };
  const surVisibilite = () => {
    if (document.visibilityState === 'visible') void demander();
  };
  await demander();
  document.addEventListener('visibilitychange', surVisibilite);
  return () => {
    document.removeEventListener('visibilitychange', surVisibilite);
    void verrou?.release();
  };
}
```

- [ ] **Step 2 : `src/ecrans/accueil.ts`**

```ts
import { bluetoothDisponible, RunnSource } from '../capteurs/runn';
import { SourceSimulee } from '../capteurs/simulee';
import type { SourceTapis } from '../capteurs/types';
import type { Base } from '../stockage/base';
import { listerSorties } from '../stockage/sorties';
import { formaterDistance, formaterDuree } from './format';

export async function afficherAccueil(
  racine: HTMLElement,
  db: Base,
  surDepart: (source: SourceTapis) => void,
): Promise<void> {
  const sorties = (await listerSorties(db)).slice(0, 5);
  const bt = bluetoothDisponible();
  racine.innerHTML = `
    <main class="accueil">
      <h1>Running Ludique</h1>
      <div class="boutons">
        <button class="principal" id="runn" data-testid="demarrer-runn" ${bt ? '' : 'disabled'}>Connecter le Runn et courir</button>
        <button id="simule" data-testid="demarrer-simule">Mode simulé</button>
        <button id="plein-ecran">Plein écran</button>
      </div>
      <p class="erreur" id="erreur" ${bt ? 'hidden' : ''}>Bluetooth indisponible : ouvre l’appli dans Chrome sur Android.</p>
      <h2>Dernières sorties</h2>
      ${sorties.length ? '' : '<p class="vide">Aucune sortie pour l’instant.</p>'}
      <ul data-testid="historique">${sorties
        .map(
          (s) =>
            `<li>${new Date(s.date).toLocaleDateString('fr-BE')} — ${formaterDistance(s.distanceM)} en ${formaterDuree(s.dureeS)}</li>`,
        )
        .join('')}</ul>
    </main>`;

  const erreur = racine.querySelector<HTMLElement>('#erreur')!;
  racine.querySelector<HTMLButtonElement>('#runn')!.onclick = async () => {
    try {
      const source = new RunnSource();
      await source.demarrer();
      surDepart(source);
    } catch (e) {
      erreur.hidden = false;
      erreur.textContent = `Connexion impossible : ${(e as Error).message}`;
    }
  };
  racine.querySelector<HTMLButtonElement>('#simule')!.onclick = async () => {
    const source = new SourceSimulee();
    await source.demarrer();
    surDepart(source);
  };
  racine.querySelector<HTMLButtonElement>('#plein-ecran')!.onclick = () => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
}
```

- [ ] **Step 3 : `src/ecrans/course.ts`**

```ts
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
        <div class="grand"><span data-testid="vitesse">0.0</span> <small>km/h</small></div>
        <div data-testid="distance">0 m</div>
        <div data-testid="duree">0:00</div>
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
    const bandeau = el('bandeau');
    bandeau.hidden = false;
    bandeau.innerHTML =
      '<span id="message-bandeau">Reconnexion au tapis…</span> <button id="vers-simule">Finir en mode simulé</button>';
    el('vers-simule').onclick = async () => {
      src.arreter();
      const sim = new SourceSimulee();
      brancher(sim);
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
```

- [ ] **Step 4 : `src/ecrans/fin.ts`**

```ts
import type { Sortie } from '../seance/types';
import { formaterAllure, formaterDistance, formaterDuree } from './format';

export function afficherFin(racine: HTMLElement, sortie: Sortie, surRetour: () => void): void {
  racine.innerHTML = `
    <main class="fin">
      <h1>Bien couru !</h1>
      <dl>
        <dt>Distance</dt><dd data-testid="resume-distance">${formaterDistance(sortie.distanceM)}</dd>
        <dt>Durée</dt><dd>${formaterDuree(sortie.dureeS)}</dd>
        <dt>Allure moyenne</dt><dd>${formaterAllure(sortie.distanceM, sortie.dureeS)}</dd>
      </dl>
      <button class="principal" id="retour" data-testid="retour">Retour</button>
    </main>`;
  racine.querySelector<HTMLButtonElement>('#retour')!.onclick = surRetour;
}
```

- [ ] **Step 5 : `src/app.ts`**

```ts
import { afficherAccueil } from './ecrans/accueil';
import { afficherCourse } from './ecrans/course';
import { afficherFin } from './ecrans/fin';
import type { Base } from './stockage/base';
import { enregistrerSortie } from './stockage/sorties';

export function lancerApp(racine: HTMLElement, db: Base): void {
  const accueil = (): void => {
    void afficherAccueil(racine, db, (source) => {
      void afficherCourse(racine, source, async (sortie) => {
        if (sortie.distanceM > 0) await enregistrerSortie(db, sortie);
        afficherFin(racine, sortie, accueil);
      });
    });
  };
  accueil();
}
```

- [ ] **Step 6 : Remplacer `src/main.ts`**

```ts
import './styles.css';
import { lancerApp } from './app';
import { ouvrirBase } from './stockage/base';

const racine = document.querySelector<HTMLDivElement>('#app')!;
ouvrirBase()
  .then((db) => lancerApp(racine, db))
  .catch((e: Error) => {
    racine.textContent = `Impossible d’ouvrir le stockage local : ${e.message}`;
  });
```

- [ ] **Step 7 : `src/styles.css`**

```css
:root {
  --nuit: #1b2a4a;
  --accent: #ff5a36;
  --texte: #ffffff;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--texte);
  background: var(--nuit);
}
* { box-sizing: border-box; }
html, body, #app { margin: 0; height: 100%; }
button {
  font: inherit; font-size: 1.2rem; padding: 0.9rem 1.4rem; border-radius: 14px;
  border: 2px solid rgba(255, 255, 255, 0.4); background: rgba(255, 255, 255, 0.12); color: var(--texte);
  min-width: 3.5rem; touch-action: manipulation;
}
button.principal { background: var(--accent); border-color: var(--accent); font-weight: 700; }
button:disabled { opacity: 0.4; }
.accueil, .fin { max-width: 640px; margin: 0 auto; padding: 2rem 1rem; }
.boutons { display: flex; flex-direction: column; gap: 0.8rem; }
.erreur { color: #ffb3a1; }
.vide { opacity: 0.7; }
ul { padding-left: 1.2rem; line-height: 1.8; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 0.6rem 1.5rem; font-size: 1.3rem; }
dd { margin: 0; font-weight: 700; }
.course { position: relative; height: 100%; overflow: hidden; }
.course canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hud {
  position: absolute; top: 1rem; left: 1rem; padding: 0.8rem 1.2rem; border-radius: 16px;
  background: rgba(27, 42, 74, 0.75); font-size: 1.4rem; line-height: 1.5;
}
.hud .grand { font-size: 2.6rem; font-weight: 800; }
.pause { color: #ffd166; font-weight: 800; }
.bandeau {
  position: absolute; top: 1rem; right: 1rem; left: 40%; padding: 0.8rem 1rem; border-radius: 14px;
  background: rgba(255, 90, 54, 0.9); font-size: 1.2rem;
}
.actions { position: absolute; bottom: 1.2rem; right: 1.2rem; display: flex; gap: 0.6rem; }
```

- [ ] **Step 8 : Vérifier à la main**

Run: `npx tsc --noEmit` puis `npm run dev`
Ouvrir l'URL affichée dans Chrome : « Mode simulé » → appuyer 20 fois sur « + » (ou flèche haut) → le personnage court,
les arbres défilent, la vitesse affiche 10.0 → « Terminer » → écran de fin avec une distance → « Retour » → la sortie
apparaît dans « Dernières sorties ». Remettre la vitesse à 0 pendant 6 s affiche « PAUSE ».

- [ ] **Step 9 : Commit**

```bash
git add src/systeme src/ecrans/accueil.ts src/ecrans/course.ts src/ecrans/fin.ts src/app.ts src/main.ts src/styles.css
git commit -m "feat(ecrans): accueil, course 3D, fin de séance, écran allumé"
```

---

### Task 11 : Test de bout en bout (Playwright)

**Files:**
- Create: `playwright.config.ts`, `e2e/seance.spec.ts`

- [ ] **Step 1 : `playwright.config.ts`**

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:5199' },
  projects: [{ name: 'tablette', use: { ...devices['Galaxy Tab S4'] } }],
  webServer: { command: 'npm run dev -- --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: true },
});
```

- [ ] **Step 2 : `e2e/seance.spec.ts`**

```ts
import { expect, test } from '@playwright/test';

test('séance simulée complète, enregistrée dans l’historique', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('historique').locator('li')).toHaveCount(0);

  await page.getByTestId('demarrer-simule').click();
  for (let i = 0; i < 20; i++) await page.getByTestId('plus').click();
  await expect(page.getByTestId('vitesse')).toHaveText('10.0');

  await page.waitForTimeout(3000);
  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-distance')).not.toHaveText('0 m');

  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique').locator('li')).toHaveCount(1);
});
```

- [ ] **Step 3 : Installer le navigateur et lancer**

Run: `npx playwright install chromium` puis `npm run e2e`
Expected : 1 test PASS. (Si le WebGL headless échoue, l'écran de course fonctionne quand même sans 3D grâce au repli de la Task 10.)

- [ ] **Step 4 : Commit**

```bash
git add playwright.config.ts e2e
git commit -m "test(e2e): séance simulée de bout en bout"
```

---

### Task 12 : Déploiement GitHub Pages

Web Bluetooth exige le HTTPS : la tablette doit utiliser la version en ligne.
**Action visible de l'extérieur : demander la confirmation de l'utilisateur avant de créer le dépôt distant et de pousser.**

**Files:**
- Create: `.github/workflows/deploiement.yml`

- [ ] **Step 1 : `.github/workflows/deploiement.yml`**

```yaml
name: Déploiement
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploiement.outputs.page_url }}
    steps:
      - id: deploiement
        uses: actions/deploy-pages@v4
```

- [ ] **Step 2 : Commit**

```bash
git add .github/workflows/deploiement.yml
git commit -m "ci: déploiement GitHub Pages"
```

- [ ] **Step 3 : Créer le dépôt et publier (après confirmation de l'utilisateur)**

Vérifier d'abord qu'aucun secret n'est présent : `git grep -nIiE "key|token|secret|password" -- . ":!package-lock.json"`
(aucune clé attendue dans ce plan).

```bash
gh repo create checkmydev/RunningLudique --public --source . --remote origin --push
gh api -X POST repos/checkmydev/RunningLudique/pages -f build_type=workflow
gh workflow run deploiement.yml
```

Si le déploiement échoue sur une règle de protection de l'environnement `github-pages`, autoriser la branche `main`
dans Settings → Environments → github-pages (piège déjà rencontré sur d'autres dépôts checkmydev).

Expected : site en ligne sur `https://checkmydev.github.io/RunningLudique/`.

---

### Task 13 : Essai réel sur le tapis (par l'utilisateur)

- [ ] Ouvrir `https://checkmydev.github.io/RunningLudique/` dans **Chrome sur la tablette Android**, Bluetooth et localisation activés.
- [ ] « Connecter le Runn et courir » : le Runn apparaît dans la liste et se connecte.
- [ ] À 8, 10 puis 12 km/h sur la console : l'appli affiche la même vitesse à ±0,3 km/h près.
- [ ] Courir 1 km selon la console : l'appli affiche entre 970 et 1030 m.
- [ ] Arrêter le tapis 6 s : « PAUSE » s'affiche ; reprendre : la pause disparaît.
- [ ] Éteindre le Runn en course : le bandeau « Reconnexion… » apparaît ; le rallumer : la course reprend ;
      sinon « Finir en mode simulé » fonctionne.
- [ ] L'écran ne se met pas en veille pendant 10 min de course.
- [ ] La sortie apparaît dans « Dernières sorties » après « Terminer ».

Noter tout écart (en particulier vitesse ou distance) : le Runn se calibre dans l'appli Zwift ; un écart constant se
corrigera au plan 2 par un coefficient de calibration dans les réglages.
