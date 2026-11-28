import { describe, expect, it } from 'vitest';
import { codeHttp, messageErreurTuiles, texteAttributions, texteBrut } from './erreurs';

describe('codeHttp', () => {
  it('lit le code des messages de la bibliothèque', () => {
    expect(codeHttp('CesiumIonAuthPlugin: Failed to load data with error code 401')).toBe(401);
    expect(codeHttp('TilesRenderer : Failed to load tile with status 429 : Too Many')).toBe(429);
    expect(codeHttp('Failed to fetch')).toBeNull();
  });
});

describe('messageErreurTuiles', () => {
  it('jeton, ressource, quota, réseau', () => {
    expect(messageErreurTuiles(new Error('error code 401'), true)).toMatch(/jeton Cesium ion refusé/);
    expect(messageErreurTuiles(new Error('error code 404'), true)).toMatch(/2275207/);
    expect(messageErreurTuiles(new Error('error code 429'), true)).toMatch(/quota/);
    expect(messageErreurTuiles(new TypeError('Failed to fetch'), true)).toMatch(/réseau/);
    expect(messageErreurTuiles(new Error('status 403'), false)).toMatch(/quota des tuiles Google/);
    expect(messageErreurTuiles('boum', false)).toMatch(/La séance continue/);
    // racine Google (étape après Cesium ion)
    expect(messageErreurTuiles(new Error('with status 429'), true, 'https://tile.googleapis.com/v1/3dtiles/root.json')).toMatch(
      /quota des tuiles Google/,
    );
    // tel que remonté par le greffon Cesium ion (adresse de Cesium, message de l'authentification Google)
    expect(
      messageErreurTuiles(new Error('GoogleCloudAuth: Failed to load data with error code 429'), true, 'https://api.cesium.com/v1/assets/2275207/endpoint'),
    ).toMatch(/quota des tuiles Google/);
  });
});

describe('attributions', () => {
  it('texte brut d’un fragment HTML', () => {
    expect(texteBrut('<span>Data &amp; imagery <a href="x">© Foo</a></span>')).toBe('Data & imagery © Foo');
  });

  it('fournisseurs sans doublon ni logo (« Google » est affiché à part), puis Cesium ion et OSM', () => {
    const t = texteAttributions([
      { type: 'image', value: 'https://logo.png' },
      { type: 'string', value: 'Google; Landsat / Copernicus; Google' },
      { type: 'html', value: '<b>Google</b>' },
    ]);
    expect(t).toBe('Landsat / Copernicus · © Cesium ion · Itinéraire © OpenStreetMap');
  });

  it('sans tuile visible : seulement les crédits fixes', () => {
    expect(texteAttributions([])).toBe('© Cesium ion · Itinéraire © OpenStreetMap');
  });
});
