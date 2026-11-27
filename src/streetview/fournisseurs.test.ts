import { describe, expect, it } from 'vitest';
import mapillary from './fixtures/mapillary-images.json';
import panoramax from './fixtures/panoramax-grand-place.json';
import {
  bboxAutour,
  candidatsMapillary,
  candidatsPanoramax,
  choisirCandidat,
  ecartAngle,
  ErreurFournisseur,
  jetonRefuseMapillary,
  MARGE_CONTINUITE,
  fournisseurGoogle,
  fournisseurMapillary,
  fournisseurPanoramax,
  fournisseursDisponibles,
  Repli,
  urlMapillary,
  urlPanoramax,
  vueGoogle,
  type Candidat,
  type Fournisseur,
  type VueRue,
} from './fournisseurs';

const GRAND_PLACE = { lat: 50.8467, lon: 4.3525 };
const vers = (cap: number) => ({ ...GRAND_PLACE, cap });
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status });

describe('géométrie de recherche', () => {
  it('écart d’angle sur le cercle', () => {
    expect(ecartAngle(350, 10)).toBe(20);
    expect(ecartAngle(10, 350)).toBe(20);
    expect(ecartAngle(0, 180)).toBe(180);
    expect(ecartAngle(-30, 30)).toBe(60);
  });

  it('zone d’environ 40 m autour du point', () => {
    const [minLon, minLat, maxLon, maxLat] = bboxAutour(GRAND_PLACE, 20);
    expect((maxLat - minLat) * 111_320).toBeCloseTo(40, 0);
    expect((maxLon - minLon) * 111_320 * Math.cos((GRAND_PLACE.lat * Math.PI) / 180)).toBeCloseTo(40, 0);
    expect(minLon).toBeLessThan(GRAND_PLACE.lon);
  });

  it('URL des API', () => {
    expect(urlMapillary(GRAND_PLACE)).toMatch(
      /^https:\/\/graph\.mapillary\.com\/images\?fields=id,thumb_2048_url,thumb_1024_url,computed_compass_angle,compass_angle,geometry,captured_at,is_pano,sequence,creator&bbox=4\.\d+,50\.\d+,4\.\d+,50\.\d+&limit=50$/,
    );
    expect(urlMapillary(GRAND_PLACE)).not.toContain('access_token');
    expect(urlPanoramax(GRAND_PLACE)).toMatch(/^https:\/\/api\.panoramax\.xyz\/api\/search\?bbox=4\.\d+,50\.\d+,4\.\d+,50\.\d+&limit=20$/);
  });
});

describe('choisirCandidat', () => {
  const c = (id: string, angle: number | null, pano: boolean, dLat = 0): Candidat => ({
    id,
    url: id,
    angle,
    pano,
    lat: GRAND_PLACE.lat + dLat,
    lon: GRAND_PLACE.lon,
    attribution: '',
  });

  it('préfère une photo plate orientée comme le trajet, puis la plus proche', () => {
    const liste = [c('loin-bien-orientee', 90, false, 0.0002), c('proche-un-peu-de-biais', 110, false), c('pano', 0, true)];
    // 0° + 22 m contre 20° + 0 m : la proche un peu de biais l'emporte
    expect(choisirCandidat(liste, vers(90))?.id).toBe('proche-un-peu-de-biais');
    expect(choisirCandidat([c('a', 90, false, 0.0001), c('b', 95, false)], vers(90))?.id).toBe('b');
  });

  it('reste sur la séquence précédente si son score est acceptable', () => {
    const proche = { ...c('autre-sequence', 90, false), sequence: 'S2' };
    const memeSeq = { ...c('meme-sequence', 100, false, 0.00005), sequence: 'S1' }; // 10° + ~5,6 m
    expect(choisirCandidat([proche, memeSeq], vers(90))?.id).toBe('autre-sequence');
    expect(choisirCandidat([proche, memeSeq], vers(90), 'S1')?.id).toBe('meme-sequence');
    // trop moins bonne (au-delà de la marge) : on ne la force pas
    const loin = { ...c('meme-sequence-loin', 90, false, (MARGE_CONTINUITE + 10) / 111_320), sequence: 'S1' };
    expect(choisirCandidat([proche, loin], vers(90), 'S1')?.id).toBe('autre-sequence');
    // panoramas aussi
    const p1 = { ...c('pano-proche', 0, true), sequence: 'S2' };
    const p2 = { ...c('pano-meme', 0, true, 0.0001), sequence: 'S1' };
    expect(choisirCandidat([p1, p2], vers(90), 'S1')?.id).toBe('pano-meme');
  });

  it('écarte les photos à plus de 60° du cap, se rabat sur un panorama', () => {
    expect(choisirCandidat([c('dos', 270, false), c('pano', 0, true)], vers(90))?.id).toBe('pano');
    expect(choisirCandidat([c('dos', 270, false), c('sans-angle', null, false)], vers(90))).toBeNull();
  });
});

describe('Mapillary', () => {
  const cands = candidatsMapillary(mapillary);

  it('lit les images (vignette 2048 sinon 1024, angle calculé sinon boussole), ignore celles sans vignette', () => {
    expect(cands.map((x) => x.id)).toEqual(['1001', '1002', '1003']);
    expect(cands[0]).toMatchObject({ url: 'https://scontent.example/m1001_2048.jpg', angle: 228.4, pano: false, lat: 50.84668, lon: 4.35262 });
    expect(cands[1]).toMatchObject({ url: 'https://scontent.example/m1002_1024.jpg', angle: 45 });
    expect(cands[2].pano).toBe(true);
    expect(cands[0]).toMatchObject({
      attribution: '© Mapillary — coureur_bxl (CC BY-SA)',
      lien: 'https://www.mapillary.com',
      sequence: 'seqA',
    });
    expect(cands[1].attribution).toBe('© Mapillary (CC BY-SA)');
  });

  it('choisit selon le cap', () => {
    expect(choisirCandidat(cands, vers(230))?.id).toBe('1001');
    expect(choisirCandidat(cands, vers(40))?.id).toBe('1002');
    expect(choisirCandidat(cands, vers(140))?.id).toBe('1003'); // aucune plate à ±60° : le panorama
  });

  it('réponse vide ou invalide : aucun candidat', () => {
    expect(candidatsMapillary({ data: [] })).toEqual([]);
    expect(candidatsMapillary(null)).toEqual([]);
  });

  it('jeton refusé seulement sur 401/403 ou erreur OAuth', () => {
    expect(jetonRefuseMapillary(401, null)).toBe(true);
    expect(jetonRefuseMapillary(403, null)).toBe(true);
    expect(jetonRefuseMapillary(400, { error: { code: 190, type: 'OAuthException' } })).toBe(true);
    expect(jetonRefuseMapillary(400, { error: { type: 'OAuthException' } })).toBe(true);
    expect(jetonRefuseMapillary(400, { error: { code: 100, type: 'GraphMethodException' } })).toBe(false);
    expect(jetonRefuseMapillary(400, null)).toBe(false);
    expect(jetonRefuseMapillary(500, null)).toBe(false);
  });

  it('jeton refusé : erreur définitive ; autre 400 : erreur passagère (le repli continue)', async () => {
    const refuse = fournisseurMapillary('MLY|faux', async () => json({ error: { code: 190, type: 'OAuthException' } }, 400));
    await expect(refuse.chercher(vers(0))).rejects.toBeInstanceOf(ErreurFournisseur);
    const passager = fournisseurMapillary('MLY|x', async () => json({ error: { code: 100 } }, 400));
    const e = await passager.chercher(vers(0)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(ErreurFournisseur);
  });

  it('envoie le jeton dans l’en-tête Authorization, pas dans l’URL', async () => {
    const appels: Array<{ url: string; init?: RequestInit }> = [];
    const fo = fournisseurMapillary('MLY|1|abc', async (url, init) => {
      appels.push({ url, init });
      return json(mapillary);
    });
    const v = await fo.chercher(vers(230));
    expect(appels[0].url).not.toContain('MLY');
    expect(new Headers(appels[0].init?.headers).get('Authorization')).toBe('OAuth MLY|1|abc');
    expect(v).toMatchObject({ id: 'mapillary:1001', sequence: 'mapillary:seqA', lien: 'https://www.mapillary.com' });
  });

  it('reste sur la séquence de la vue précédente (contexte de recherche)', async () => {
    const donnees = {
      data: [
        { id: 'a', thumb_1024_url: 'a.jpg', compass_angle: 90, geometry: { coordinates: [GRAND_PLACE.lon, GRAND_PLACE.lat] }, sequence: 'S2' },
        { id: 'b', thumb_1024_url: 'b.jpg', compass_angle: 95, geometry: { coordinates: [GRAND_PLACE.lon, GRAND_PLACE.lat] }, sequence: 'S1' },
      ],
    };
    const fo = fournisseurMapillary('MLY|1|abc', async () => json(donnees));
    expect((await fo.chercher(vers(90)))?.id).toBe('mapillary:a');
    expect((await fo.chercher(vers(90), { sequence: 'mapillary:S1' }))?.id).toBe('mapillary:b');
    // une séquence Panoramax ne compte pas pour Mapillary
    expect((await fo.chercher(vers(90), { sequence: 'panoramax:S1' }))?.id).toBe('mapillary:a');
  });
});

describe('Panoramax (réponse réelle réduite)', () => {
  const cands = candidatsPanoramax(panoramax);

  it('lit les images SD, l’azimut, les panoramas 360° et l’attribution', () => {
    expect(cands).toHaveLength(3);
    expect(cands[0]).toMatchObject({
      id: 'c1404617-50b3-49a5-a642-b30afe704ffc',
      url: 'https://panoramax.openstreetmap.fr/derivates/c1/40/46/17/50b3-49a5-a642-b30afe704ffc/sd.jpg',
      angle: 52,
      pano: true,
      attribution: 'Images Panoramax — tykayn (CC-BY-SA-4.0)',
      sequence: '4303bbcc-ced8-4e4f-87a3-e51cd2df2eea',
    });
    expect(cands[2]).toMatchObject({ angle: 244, pano: false });
  });

  it('photo plate dans le bon sens, sinon le panorama le plus proche', () => {
    expect(choisirCandidat(cands, vers(230))?.id).toBe('405c5e4f-769b-439e-8199-0954c256a3ef');
    expect(choisirCandidat(cands, vers(90))?.id).toBe('c1404617-50b3-49a5-a642-b30afe704ffc');
  });

  it('attribution par défaut sans producteur ni licence', () => {
    const f = { features: [{ id: 'x', geometry: { coordinates: [4, 50] }, assets: { hd: { href: 'h.jpg' } }, properties: {} }] };
    expect(candidatsPanoramax(f)[0]).toMatchObject({ url: 'h.jpg', angle: null, attribution: 'Images Panoramax (licence ouverte)' });
  });

  it('fournisseur : vue préfixée par sa source', async () => {
    const v = await fournisseurPanoramax(async () => json(panoramax)).chercher(vers(230));
    expect(v).toMatchObject({ id: 'panoramax:405c5e4f-769b-439e-8199-0954c256a3ef', source: 'panoramax', pano: false });
  });
});

describe('Google (optionnel)', () => {
  it('vue Static dans la direction du trajet', () => {
    expect(vueGoogle({ status: 'OK', pano_id: 'P1' }, vers(123.6), 'K')).toMatchObject({
      id: 'google:P1',
      url: 'https://maps.googleapis.com/maps/api/streetview?size=640x400&pano=P1&heading=124&pitch=0&fov=90&return_error_code=true&key=K',
      pano: false,
      attribution: 'Images © Google',
    });
    expect(vueGoogle({ status: 'ZERO_RESULTS' }, vers(0), 'K')).toBeNull();
  });

  it('plafond atteint : ne répond plus rien et n’appelle pas Google', async () => {
    let appels = 0;
    let sous = true;
    const fo = fournisseurGoogle('K', async () => {
      appels++;
      return json({ status: 'OK', pano_id: 'P1' });
    }, () => sous);
    expect((await fo.chercher(vers(0)))?.id).toBe('google:P1');
    sous = false;
    expect(await fo.chercher(vers(0))).toBeNull();
    expect(appels).toBe(1);
  });

  it('clé refusée ou quota : erreur définitive', () => {
    expect(() => vueGoogle({ status: 'REQUEST_DENIED' }, vers(0), 'K')).toThrow(ErreurFournisseur);
    expect(() => vueGoogle({ status: 'OVER_QUERY_LIMIT' }, vers(0), 'K')).toThrow(ErreurFournisseur);
  });
});

describe('Repli entre fournisseurs', () => {
  const vue = (id: string): VueRue => ({ id, url: id, pano: false, attribution: '', source: 'panoramax' });
  const fo = (id: Fournisseur['id'], rep: () => Promise<VueRue | null>) => {
    const appels = { n: 0 };
    const f: Fournisseur = {
      id,
      chercher: () => {
        appels.n++;
        return rep();
      },
    };
    return { appels, f };
  };

  it('ordre : Mapillary si jeton, Panoramax toujours, Google si clé', () => {
    const f = async () => json({});
    expect(fournisseursDisponibles('', '', f).map((x) => x.id)).toEqual(['panoramax']);
    expect(fournisseursDisponibles('MLY|x', 'K', f).map((x) => x.id)).toEqual(['mapillary', 'panoramax', 'google']);
  });

  it('passe au suivant quand le premier n’a rien', async () => {
    const a = fo('mapillary', async () => null);
    const b = fo('panoramax', async () => vue('b1'));
    const c = fo('google', async () => vue('c1'));
    const r = new Repli([a.f, b.f, c.f]);
    expect((await r.chercher(vers(0)))?.id).toBe('b1');
    expect(a.appels.n).toBe(1);
    expect(c.appels.n).toBe(0);
  });

  it('rien nulle part : null (le pas sera sauté)', async () => {
    const r = new Repli([fo('mapillary', async () => null).f, fo('panoramax', async () => null).f]);
    expect(await r.chercher(vers(0))).toBeNull();
  });

  it('écarte un fournisseur en erreur définitive et garde le message', async () => {
    const a = fo('mapillary', async () => {
      throw new ErreurFournisseur('mapillary', 'Jeton refusé');
    });
    const b = fo('panoramax', async () => vue('b1'));
    const r = new Repli([a.f, b.f]);
    expect((await r.chercher(vers(0)))?.id).toBe('b1');
    await r.chercher(vers(0));
    expect(a.appels.n).toBe(1);
    expect(r.alertes).toEqual(['Jeton refusé']);
  });

  it('réseau : un fournisseur injoignable est contourné ; tous injoignables → erreur', async () => {
    const panne = fo('mapillary', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect((await new Repli([panne.f, fo('panoramax', async () => vue('b')).f]).chercher(vers(0)))?.id).toBe('b');
    await expect(new Repli([panne.f]).chercher(vers(0))).rejects.toThrow();
  });
});
