import { expect, test, type Page } from '@playwright/test';

// PNG 1×1 : le contenu n'a pas d'importance, aucun vrai fournisseur n'est appelé (réseau simulé).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const CORS = { 'access-control-allow-origin': '*' };

/** Point au centre de la zone demandée (bbox=minLon,minLat,maxLon,maxLat). */
function centre(url: string): [number, number] {
  const [a, b, c, d] = new URL(url).searchParams.get('bbox')!.split(',').map(Number);
  return [(a + c) / 2, (b + d) / 2];
}

/**
 * Simule OSRM, Nominatim, Mapillary (une recherche sur deux vide, pour exercer le repli), Panoramax
 * (panoramas 360°) et les images. Renvoie le compteur d'appels.
 */
async function simulerReseau(page: Page) {
  const appels = { osrm: 0, nominatim: 0, mapillary: 0, panoramax: 0, images: 0, google: 0 };
  await page.route('https://routing.openstreetmap.de/**', (route) => {
    appels.osrm++;
    // ligne droite d'environ 2,2 km vers le sud depuis la Grand-Place
    const coordinates = Array.from({ length: 21 }, (_, i) => [4.3525, 50.8467 - i * 0.001]);
    return route.fulfill({ headers: CORS, json: { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates } }] } });
  });
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    appels.nominatim++;
    return route.fulfill({ headers: CORS, json: [] });
  });
  await page.route('https://graph.mapillary.com/**', (route) => {
    const n = appels.mapillary++;
    const coordinates = centre(route.request().url());
    const data =
      n % 2 === 0
        ? [{ id: `M${n}`, thumb_2048_url: `https://images.test/m${n}.jpg`, computed_compass_angle: 180, geometry: { type: 'Point', coordinates }, is_pano: false }]
        : [];
    return route.fulfill({ headers: CORS, json: { data } });
  });
  await page.route('https://api.panoramax.xyz/**', (route) => {
    const n = appels.panoramax++;
    const coordinates = centre(route.request().url());
    return route.fulfill({
      headers: CORS,
      json: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: `X${n}`,
            geometry: { type: 'Point', coordinates },
            assets: { sd: { href: `https://images.test/x${n}.jpg`, type: 'image/jpeg' } },
            providers: [{ name: 'contributeur', roles: ['producer'] }],
            properties: { 'view:azimuth': 0, license: 'CC-BY-SA-4.0', 'pers:interior_orientation': { field_of_view: 360 } },
          },
        ],
      },
    });
  });
  await page.route('https://images.test/**', (route) => {
    appels.images++;
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
  await page.route('https://maps.googleapis.com/**', (route) => {
    appels.google++;
    return route.abort();
  });
  return appels;
}

async function demarrer(page: Page) {
  await page.getByTestId('sv-pas').selectOption('5');
  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');
}

/** Attend qu'une vue différente de `avant` soit affichée ; renvoie son identifiant. */
async function vueSuivante(page: Page, avant: string | null): Promise<string> {
  // ~2,8 m/s avec un pas de 5 m : une nouvelle vue en quelques secondes
  await expect.poll(async () => page.getByTestId('sv-image').getAttribute('data-vue'), { timeout: 20_000 }).not.toBe(avant);
  return (await page.getByTestId('sv-image').getAttribute('data-vue'))!;
}

test('sans aucun jeton : images Panoramax, progression dans l’historique', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-streetview').click();
  await expect(page.getByTestId('sv-reglages')).toBeVisible();
  await expect(page.getByTestId('sv-sources')).toContainText('Mapillary : pas de jeton');
  await expect(page.getByTestId('sv-conseil')).toContainText('meilleure avec Mapillary');

  await demarrer(page);
  // pas de 3D ni de boutons casque dans ce mode
  await expect(page.locator('.course canvas')).toHaveCount(0);
  await expect(page.locator('#boutons-xr button')).toHaveCount(0);
  await expect(page.getByTestId('sv-message')).toContainText('jeton Mapillary');

  const image = page.getByTestId('sv-image');
  await expect(image).toHaveAttribute('data-source', 'panoramax');
  await expect(image).toHaveClass(/sv-pano/);
  await expect(page.getByTestId('sv-credits')).toContainText('Images Panoramax — contributeur (CC-BY-SA-4.0)');
  const premiere = await image.getAttribute('data-vue');
  await vueSuivante(page, premiere);
  await expect(page.getByTestId('sv-progression')).toContainText('Bruxelles ▸');

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-streetview')).toContainText('Street View — Bruxelles → Paris : +');
  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique')).toContainText('Street View — Bruxelles → Paris');

  expect(appels.osrm).toBe(1);
  expect(appels.nominatim).toBe(0); // trajet prédéfini : aucun géocodage
  expect(appels.mapillary).toBe(0);
  expect(appels.google).toBe(0);
  expect(appels.images).toBeGreaterThan(1);

  const parcouru = await page.evaluate(() => JSON.parse(localStorage.getItem('running-ludique.sv.progression') ?? '{}'));
  expect(parcouru['bxl-paris']).toBeGreaterThan(0);
  // aucune image ni adresse d'image dans le stockage local
  const stockage = await page.evaluate(() => Object.values({ ...localStorage }).join(' '));
  expect(stockage).not.toContain('images.test');
});

test('avec un jeton Mapillary : Mapillary d’abord, Panoramax quand il n’a rien', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-streetview').click();
  await page.getByTestId('sv-mapillary').fill('MLY|123|fauxjeton');
  await expect(page.getByTestId('sv-sources')).toContainText('Mapillary : jeton présent');
  await expect(page.getByTestId('sv-conseil')).toBeHidden();

  await demarrer(page);
  const sources = new Set<string>();
  let vue: string | null = null;
  for (let i = 0; i < 4 && sources.size < 2; i++) {
    vue = await vueSuivante(page, vue);
    sources.add((await page.getByTestId('sv-image').getAttribute('data-source'))!);
  }
  expect([...sources].sort()).toEqual(['mapillary', 'panoramax']);
  expect(appels.mapillary).toBeGreaterThan(0);
  // Panoramax n'est appelé que pour les pas où Mapillary n'a rien
  expect(appels.panoramax).toBeLessThanOrEqual(appels.mapillary);
  expect(appels.google).toBe(0);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-streetview')).toBeVisible();
});
