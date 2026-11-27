import { describe, expect, it } from 'vitest';
import { calculerTrajetPerso, geocoder, itineraire, lireTrajetCache, obtenirTrajet } from './itineraire';
import type { Stockage } from './reglages';

function stockageMemoire(): Stockage {
  const d = new Map<string, string>();
  return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v), removeItem: (k) => void d.delete(k) };
}

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status });

/** Faux réseau : Nominatim répond selon la requête, OSRM renvoie une ligne de 3 points. */
function fauxReseau() {
  const appels: string[] = [];
  const f = async (url: string) => {
    appels.push(url);
    if (url.includes('nominatim')) {
      if (url.includes('Nulle')) return json([]);
      const namur = url.includes('Namur');
      return json([
        {
          lat: namur ? '50.4674' : '50.2606',
          lon: namur ? '4.8720' : '4.9122',
          display_name: namur ? 'Namur, Wallonie, Belgique' : 'Dinant, Namur, Wallonie, Belgique',
        },
      ]);
    }
    return json({ code: 'Ok', routes: [{ geometry: { coordinates: [[4.872, 50.4674], [4.9, 50.4], [4.912234, 50.260612]] } }] });
  };
  return { f, appels };
}

describe('geocoder / itineraire', () => {
  it('géocode via Nominatim (une seule réponse)', async () => {
    const { f, appels } = fauxReseau();
    const p = await geocoder('Namur', f);
    expect(p).toMatchObject({ lat: 50.4674, lon: 4.872 });
    expect(appels[0]).toContain(
      'nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=fr&countrycodes=be,fr,nl,lu,de&q=Namur',
    );
    expect(p.nom).toBe('Namur, Wallonie, Belgique');
  });

  it('signale un lieu introuvable', async () => {
    await expect(geocoder('Nulle part', fauxReseau().f)).rejects.toThrow('introuvable');
  });

  it('interroge OSRM vélo en lon,lat et renvoie des points lat/lon arrondis', async () => {
    const { f, appels } = fauxReseau();
    const pts = await itineraire({ lat: 50.4674, lon: 4.872 }, { lat: 50.2606, lon: 4.9122 }, f);
    expect(appels[0]).toContain('routed-bike/route/v1/driving/4.872,50.4674;4.9122,50.2606?overview=full&geometries=geojson');
    expect(pts[2]).toEqual({ lat: 50.26061, lon: 4.91223 });
  });

  it('refuse une réponse OSRM sans itinéraire', async () => {
    const f = async () => json({ code: 'NoRoute', routes: [] });
    await expect(itineraire({ lat: 0, lon: 0 }, { lat: 1, lon: 1 }, f)).rejects.toThrow('Aucun itinéraire');
  });
});

describe('trajets en cache', () => {
  it('calcule un trajet perso une fois puis le relit du cache', async () => {
    const s = stockageMemoire();
    const { f, appels } = fauxReseau();
    const perso = { depart: 'Namur', arrivee: 'Dinant' };
    const t = await calculerTrajetPerso(s, perso, f, 0);
    expect(t.points).toHaveLength(3);
    expect(appels).toHaveLength(3); // 2 géocodages + 1 itinéraire
    expect(t).toMatchObject({ lieuDepart: 'Namur, Wallonie, Belgique', lieuArrivee: 'Dinant, Namur, Wallonie, Belgique' });
    const encore = await calculerTrajetPerso(s, { depart: 'namur ', arrivee: 'DINANT' }, f, 0);
    expect(encore.points).toEqual(t.points);
    expect(encore.lieuDepart).toBe('Namur, Wallonie, Belgique'); // gardé dans le cache
    expect(appels).toHaveLength(3);
  });

  it('obtient le trajet prédéfini par OSRM puis du cache, refuse un perso non calculé', async () => {
    const s = stockageMemoire();
    const { f, appels } = fauxReseau();
    const vide = { depart: '', arrivee: '' };
    const t = await obtenirTrajet(s, 'bxl-paris', vide, f);
    expect(t.id).toBe('bxl-paris');
    expect(lireTrajetCache(s, 'bxl-paris')?.points).toEqual(t.points);
    await obtenirTrajet(s, 'bxl-paris', vide, f);
    expect(appels).toHaveLength(1);
    await expect(obtenirTrajet(s, 'perso', { depart: 'A', arrivee: 'B' }, f)).rejects.toThrow('pas encore calculé');
  });
});
