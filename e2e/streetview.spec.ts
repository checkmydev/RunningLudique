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
  const appels = {
    osrm: 0,
    nominatim: 0,
    mapillary: 0,
    panoramax: 0,
    images: 0,
    google: 0,
    /** Requêtes par adresse d'image : une image préchargée ne doit jamais être redemandée. */
    parImage: new Map<string, number>(),
    autorisationsMapillary: new Set<string>(),
    jetonDansUrl: false,
  };
  await page.route('https://routing.openstreetmap.de/**', (route) => {
    appels.osrm++;
    // ligne droite d'environ 2,2 km vers le sud depuis la Grand-Place
    const coordinates = Array.from({ length: 21 }, (_, i) => [4.3525, 50.8467 - i * 0.001]);
    return route.fulfill({ headers: CORS, json: { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates } }] } });
  });
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    appels.nominatim++;
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    const lieux: Record<string, object> = {
      Namur: { lat: '50.4674', lon: '4.8720', display_name: 'Namur, Wallonie, <b>Belgique</b>' },
      Dinant: { lat: '50.2606', lon: '4.9122', display_name: 'Dinant, Namur, Wallonie, Belgique' },
    };
    return route.fulfill({ headers: CORS, json: lieux[q] ? [lieux[q]] : [] });
  });
  await page.route('https://graph.mapillary.com/**', (route) => {
    const n = appels.mapillary++;
    const requete = route.request();
    appels.autorisationsMapillary.add(requete.headers()['authorization'] ?? '');
    if (requete.url().includes('access_token') || requete.url().includes('MLY')) appels.jetonDansUrl = true;
    const coordinates = centre(requete.url());
    const data =
      n % 2 === 0
        ? [
            {
              id: `M${n}`,
              thumb_2048_url: `https://images.test/m${n}.jpg`,
              computed_compass_angle: 180,
              geometry: { type: 'Point', coordinates },
              is_pano: false,
              sequence: 'S1',
              creator: { username: 'photographe' },
            },
          ]
        : [];
    return route.fulfill({ headers: { ...CORS, 'access-control-allow-headers': 'authorization' }, json: { data } });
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
    const url = route.request().url();
    appels.parImage.set(url, (appels.parImage.get(url) ?? 0) + 1);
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
  // panorama 360° : recadré (fond) dans un calque qui porte le fondu
  await expect(image.locator('.sv-pano')).toHaveCount(1);
  await expect(image).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('sv-credits')).toContainText('Images Panoramax — contributeur (CC-BY-SA-4.0)');
  const premiere = await image.getAttribute('data-vue');
  // le zoom lent grandit avec la distance parcourue (effet de marche)
  await expect
    .poll(async () => image.locator('.sv-image').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a), { timeout: 10_000 })
    .toBeGreaterThan(1.01);
  await vueSuivante(page, premiere);
  // fondu : la durée suit l'allure (pas de 5 m à ~10 km/h → 1,26 s ; bornée 0,4–1,5 s)
  const duree = parseFloat(await page.getByTestId('sv-image').evaluate((e) => getComputedStyle(e).transitionDuration));
  expect(duree).toBeGreaterThanOrEqual(0.4);
  expect(duree).toBeLessThanOrEqual(1.5);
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
  expect(Math.max(...appels.parImage.values())).toBe(1); // aucune image téléchargée deux fois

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
  let photoPlateVue = false;
  for (let i = 0; i < 6 && (sources.size < 2 || !photoPlateVue); i++) {
    vue = await vueSuivante(page, vue);
    const source = (await page.getByTestId('sv-image').getAttribute('data-source'))!;
    sources.add(source);
    if (source === 'mapillary' && !photoPlateVue) {
      photoPlateVue = true;
      // photo plate : l'élément <img> préchargé est réutilisé ; attribution avec lien et contributeur
      await expect(page.getByTestId('sv-image').locator('img.sv-image')).toHaveCount(1);
      const lien = page.getByTestId('sv-credits').locator('a');
      await expect(lien).toHaveText('© Mapillary — photographe (CC BY-SA)');
      await expect(lien).toHaveAttribute('href', 'https://www.mapillary.com');
    }
  }
  expect([...sources].sort()).toEqual(['mapillary', 'panoramax']);
  expect(photoPlateVue).toBe(true);
  expect([...appels.autorisationsMapillary]).toEqual(['OAuth MLY|123|fauxjeton']);
  expect(appels.jetonDansUrl).toBe(false);
  expect(Math.max(...appels.parImage.values())).toBe(1);
  expect(appels.mapillary).toBeGreaterThan(0);
  // Panoramax n'est appelé que pour les pas où Mapillary n'a rien
  expect(appels.panoramax).toBeLessThanOrEqual(appels.mapillary);
  expect(appels.google).toBe(0);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-streetview')).toBeVisible();
});

test('trajet perso : lieux trouvés affichés, trajet terminé proposé au recommencement', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-streetview').click();
  await page.getByTestId('sv-choix').selectOption('perso');
  await page.getByTestId('sv-depart').fill('Namur');
  await page.getByTestId('sv-arrivee').fill('Dinant');
  await page.getByTestId('sv-calculer').click();
  const lieux = page.getByTestId('sv-lieux');
  await expect(lieux).toBeVisible();
  // nom renvoyé par Nominatim affiché tel quel (texte, jamais interprété comme du HTML)
  await expect(lieux).toContainText('Départ : Namur, Wallonie, <b>Belgique</b>');
  await expect(lieux).toContainText('Arrivée : Dinant, Namur, Wallonie, Belgique');
  await expect(lieux.locator('b')).toHaveCount(0);
  expect(appels.nominatim).toBe(2);
  await expect(page.getByTestId('sv-info-trajet')).toContainText('Namur → Dinant : 0,0 /');

  // trajet parcouru jusqu'au bout : l'accueil propose de recommencer
  await page.evaluate(() => localStorage.setItem('running-ludique.sv.progression', JSON.stringify({ 'perso:namur|dinant': 99_999_999 })));
  await page.reload();
  await page.getByTestId('mode-streetview').click();
  await expect(page.getByTestId('sv-info-trajet')).toContainText('Trajet terminé — Recommencer ?');
  await expect(page.getByTestId('sv-recommencer')).toBeEnabled();
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('sv-recommencer').click();
  await expect(page.getByTestId('sv-info-trajet')).toContainText('Namur → Dinant : 0,0 /');
  await expect(page.getByTestId('sv-recommencer')).toBeDisabled();
});

test('moins d’animations demandé : pas de zoom, le fondu reste', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-streetview').click();
  await demarrer(page);
  const premiere = await vueSuivante(page, null);
  await page.waitForTimeout(1500); // ~4 m parcourus
  const zoom = await page.getByTestId('sv-image').locator('.sv-image').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
  expect(zoom).toBe(1);
  await vueSuivante(page, premiere);
  await page.getByTestId('terminer').click();
});
