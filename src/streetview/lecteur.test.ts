import { describe, expect, it } from 'vitest';
import type { PointOriente } from './geo';
import { Polyligne } from './geo';
import type { VueRue } from './fournisseurs';
import { choisirImage, LecteurVues, retenirVue, type ImageVue, type OptionsLecteur } from './lecteur';

const vue = (id: string, source: VueRue['source'] = 'panoramax'): VueRue => ({ id, url: `u-${id}`, pano: false, attribution: '', source });

describe('retenirVue', () => {
  it('garde une nouvelle vue, saute un doublon consécutif ou un pas vide', () => {
    expect(retenirVue(vue('A'), null)).toBe(true);
    expect(retenirVue(vue('B'), 'A')).toBe(true);
    expect(retenirVue(vue('A'), 'A')).toBe(false);
    expect(retenirVue(null, 'A')).toBe(false);
  });
});

describe('choisirImage', () => {
  const im = (d: number, etat: ImageVue<null>['etat'] = 'prete'): ImageVue<null> => ({ d, cap: 0, vue: vue(`p${d}`), etat });

  it('prend la dernière image prête déjà atteinte', () => {
    const liste = [im(0), im(10), im(20, 'chargement'), im(30)];
    expect(choisirImage(liste, 5)?.d).toBe(0);
    expect(choisirImage(liste, 10)?.d).toBe(10);
    expect(choisirImage(liste, 25)?.d).toBe(10); // la 20 n'est pas encore chargée
    expect(choisirImage(liste, 31)?.d).toBe(30);
    expect(choisirImage([im(10)], 5)).toBeNull();
  });
});

/** Ligne droite vers l'est d'environ 1 km. */
const TRAJET = new Polyligne([
  { lat: 0, lon: 0 },
  { lat: 0, lon: 0.009 },
]);
async function stabiliser() {
  for (let i = 0; i < 300; i++) await Promise.resolve();
}

function lecteur(
  vuePour: (n: number, p: PointOriente) => VueRue | null | Promise<VueRue | null>,
  opts: Partial<OptionsLecteur<string>> = {},
  departM = 0,
) {
  let n = 0;
  const cherches: PointOriente[] = [];
  const charges: string[] = [];
  const l = new LecteurVues<string>(
    {
      trajet: TRAJET,
      pasM: 10,
      chercher: async (p) => {
        cherches.push(p);
        return vuePour(n++, p);
      },
      charger: async (url) => {
        charges.push(url);
        return url;
      },
      attendre: async () => undefined,
      ...opts,
    },
    departM,
  );
  return { l, cherches, charges };
}

describe('LecteurVues', () => {
  it('précharge quelques vues d’avance et suit la distance', async () => {
    const { l, charges } = lecteur((n) => vue(`P${n}`), { avanceImages: 3 });
    l.avancer(0);
    await stabiliser();
    expect(charges.length).toBeGreaterThanOrEqual(4); // position + 3 devant (recherches parallèles : un peu plus possible)
    expect(charges.length).toBeLessThanOrEqual(4 + 3);
    expect(l.imageA(0)?.vue.id).toBe('P0');
    l.avancer(21);
    await stabiliser();
    expect(l.imageA(21)?.vue.id).toBe('P2');
  });

  it('saute les doublons et les pas sans image', async () => {
    const suite = [vue('A'), vue('A'), null, vue('B')];
    const { l, charges } = lecteur((_n, p) => suite[Math.round(TRAJET.cumuls[1] * (p.lon / 0.009) / 10)] ?? null, {
      avanceMaxM: 30,
    });
    l.avancer(0);
    await stabiliser();
    expect(charges).toEqual(['u-A', 'u-B']);
    expect(l.imageA(25)?.vue.id).toBe('A');
    expect(l.imageA(30)?.vue.id).toBe('B');
  });

  it('applique les résultats dans l’ordre même si les recherches finissent en désordre', async () => {
    const resolveurs: Array<() => void> = [];
    const { l, charges } = lecteur(
      (n) =>
        new Promise((ok) => {
          resolveurs[n] = () => ok(vue(n === 1 ? 'X' : n === 2 ? 'X' : `V${n}`));
        }),
      { avanceImages: 2, avanceMaxM: 20, enVolMax: 4 },
    );
    l.avancer(0);
    await stabiliser();
    expect(resolveurs).toHaveLength(3); // pas 0, 10, 20 lancés en parallèle (≤ 4)
    resolveurs[2]();
    resolveurs[1]();
    await stabiliser();
    expect(charges).toEqual([]); // le pas 0 n'est pas encore revenu
    resolveurs[0]();
    await stabiliser();
    expect(charges).toEqual(['u-V0', 'u-X']); // X du pas 20 = doublon du pas 10
  });

  it('ne dépasse pas 4 recherches simultanées', async () => {
    let enCours = 0;
    let max = 0;
    const { l } = lecteur(async (n) => {
      enCours++;
      max = Math.max(max, enCours);
      await new Promise((r) => setTimeout(r, 1));
      enCours--;
      return vue(`P${n}`);
    }, { avanceImages: 10 });
    l.avancer(0);
    await new Promise((r) => setTimeout(r, 50));
    expect(max).toBeLessThanOrEqual(4);
    expect(max).toBeGreaterThan(1);
  });

  it('signale l’absence d’image sur un long tronçon', async () => {
    const { l } = lecteur((n) => (n === 0 ? vue('A') : null), { avanceMaxM: 400, enVolMax: 1 });
    l.avancer(0);
    await stabiliser();
    expect(l.sansImage(50, 150)).toBe(false);
    l.avancer(200);
    await stabiliser();
    expect(l.sansImage(200, 150)).toBe(true);
  });

  it('passe en erreur après plusieurs images refusées', async () => {
    const { l } = lecteur((n) => vue(`P${n}`), { charger: async () => Promise.reject(new Error('403')), avanceImages: 8 });
    l.avancer(0);
    await stabiliser();
    expect(l.etat).toBe('images-refusees');
  });

  it('réseau coupé : état « réseau » puis reprise', async () => {
    let enPanne = true;
    // la pause de 3 s ne s'écoule pas tant que le réseau est coupé (temps réel simulé)
    let finPause: () => void = () => undefined;
    const { l } = lecteur(
      async (n) => {
        if (enPanne) throw new TypeError('Failed to fetch');
        return vue(`P${n}`);
      },
      { attendre: () => new Promise<void>((ok) => (finPause = ok)) },
    );
    l.avancer(0);
    await stabiliser();
    expect(l.etat).toBe('reseau');
    enPanne = false;
    finPause();
    l.avancer(40);
    await stabiliser();
    expect(l.etat).toBe('ok');
    expect(l.imageA(45)).not.toBeNull();
  });

  it('abandonne un pas qui échoue toujours après 2 nouvelles tentatives, et continue', async () => {
    const essaisPas10: number[] = [];
    const { l, charges } = lecteur(
      async (_n, p) => {
        const d = Math.round(TRAJET.cumuls[1] * (p.lon / 0.009));
        if (d === 10) {
          essaisPas10.push(d);
          throw new Error('500');
        }
        return vue(`V${d}`);
      },
      { avanceImages: 3, enVolMax: 1 },
    );
    l.avancer(0);
    await stabiliser();
    expect(essaisPas10).toHaveLength(3); // 1 essai + 2 nouvelles tentatives
    expect(charges).toEqual(['u-V0', 'u-V20', 'u-V30', 'u-V40']);
    expect(l.imageA(15)?.vue.id).toBe('V0');
  });

  it('un tronçon qui échoue toujours finit en « pas d’image »', async () => {
    const { l } = lecteur(async (n) => {
      if (n === 0) return vue('A');
      throw new Error('500');
    }, { enVolMax: 1 });
    l.avancer(0);
    await stabiliser();
    l.avancer(200);
    await stabiliser();
    expect(l.sansImage(200, 150)).toBe(true);
  });

  it('transmet la séquence de la dernière vue retenue à la recherche suivante', async () => {
    const contextes: Array<string | undefined> = [];
    const l = new LecteurVues<string>(
      {
        trajet: TRAJET,
        pasM: 10,
        chercher: async (_p, ctx) => {
          contextes.push(ctx.sequence);
          return { ...vue(`V${contextes.length}`), sequence: 'mapillary:S1' };
        },
        charger: async (u) => u,
        avanceImages: 2,
        enVolMax: 1,
        attendre: async () => undefined,
      },
      0,
    );
    l.avancer(0);
    await stabiliser();
    expect(contextes[0]).toBeUndefined();
    expect(contextes.slice(1).every((s) => s === 'mapillary:S1')).toBe(true);
  });

  it('ne précharge pas les vues différées (Google) : image demandée à un pas de son affichage', async () => {
    const demandees: string[] = [];
    const { l, charges } = lecteur((n) => vue(`G${n}`, n === 0 ? 'panoramax' : 'google'), {
      avanceImages: 4,
      differer: (v) => v.source === 'google',
      surRequeteImage: (v) => demandees.push(v.id),
    });
    l.avancer(0);
    await stabiliser();
    expect(charges).toEqual(['u-G0', 'u-G1']); // la vue du pas 10 est à un pas : chargée
    expect(demandees).toEqual(['G0', 'G1']);
    l.avancer(12);
    await stabiliser();
    expect(charges).toContain('u-G2');
    expect(charges).not.toContain('u-G3');
    expect(l.imageA(12)?.vue.id).toBe('G1');
  });

  it('donne le début de la vue suivante, sautant les pas vides', async () => {
    const suite = [vue('A'), null, null, vue('B')];
    const { l } = lecteur((_n, p) => suite[Math.round(TRAJET.cumuls[1] * (p.lon / 0.009) / 10)] ?? null, {
      avanceMaxM: 30,
    });
    l.avancer(0);
    await stabiliser();
    expect(l.vueSuivanteApres(0)).toBe(30);
    expect(l.vueSuivanteApres(30)).toBeNull();
  });

  it('reprend au milieu du trajet sans chercher le début', async () => {
    const { l, cherches } = lecteur((n) => vue(`P${n}`), { avanceImages: 1, enVolMax: 1 }, 500);
    l.avancer(500);
    await stabiliser();
    expect(cherches).toHaveLength(2);
    expect(cherches[0].lon).toBeCloseTo(TRAJET.position(500).lon, 9);
  });

  it('compte chaque image demandée', async () => {
    const vues: VueRue[] = [];
    const { l } = lecteur((n) => vue(`G${n}`, 'google'), { avanceImages: 2, surRequeteImage: (v) => vues.push(v) });
    l.avancer(0);
    await stabiliser();
    expect(vues.length).toBeGreaterThanOrEqual(3);
    expect(vues.every((v) => v.source === 'google')).toBe(true);
  });
});
