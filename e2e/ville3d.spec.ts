import { expect, test, type Page } from '@playwright/test';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const JETON = 'eyJhbGciOiJIUzI1NiJ9.eyJqdGkiOiJ0ZXN0In0.faux_jeton-e2e';

/** OSRM simulé (ligne droite vers le sud depuis la Grand-Place) ; tout appel réel à Cesium / Google est bloqué. */
async function simulerReseau(page: Page) {
  const appels = { osrm: 0, cesium: [] as string[], autorisations: [] as string[], google: [] as string[] };
  await page.route('https://routing.openstreetmap.de/**', (route) => {
    appels.osrm++;
    const coordinates = Array.from({ length: 21 }, (_, i) => [4.3525, 50.8467 - i * 0.001]);
    return route.fulfill({ headers: CORS, json: { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates } }] } });
  });
  await page.route('https://api.cesium.com/**', (route) => {
    appels.cesium.push(route.request().url());
    return route.abort();
  });
  await page.route('https://tile.googleapis.com/**', (route) => {
    appels.google.push(route.request().url());
    return route.abort();
  });
  return appels;
}

test('sans jeton : réglages visibles, départ refusé avec une explication', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-ville3d').click();
  await expect(page.getByTestId('v3d-reglages')).toBeVisible();
  await expect(page.getByTestId('sv-reglages')).toBeHidden();
  await expect(page.getByTestId('v3d-etat-jeton')).toContainText('Pas de jeton');
  await expect(page.getByTestId('v3d-reglages')).toContainText('ion.cesium.com/assetdepot/2275207');
  await expect(page.getByTestId('v3d-vue-drone')).toBeChecked();

  await page.getByTestId('demarrer-simule').click();
  await expect(page.locator('#erreur')).toContainText('jeton Cesium ion');
  await expect(page.getByTestId('terminer')).toHaveCount(0); // toujours sur l'accueil
  expect(appels.cesium).toEqual([]);
});

test('réglages gardés sur l’appareil ; trajet commun avec Street View', async ({ page }) => {
  await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('v3d-jeton').fill(`  ${JETON}  `);
  await expect(page.getByTestId('v3d-etat-jeton')).toHaveText('Jeton saisi sur cet appareil utilisé.');
  await page.getByTestId('v3d-vue-coureur').check();
  await page.getByTestId('v3d-choix').selectOption('perso');
  await page.getByTestId('v3d-depart').fill('Namur');
  await page.getByTestId('v3d-arrivee').fill('Dinant');

  await page.reload();
  await expect(page.getByTestId('v3d-reglages')).toBeVisible(); // dernier mode choisi
  await expect(page.getByTestId('v3d-jeton')).toHaveValue(JETON); // sans les espaces
  await expect(page.getByTestId('v3d-vue-coureur')).toBeChecked();
  await expect(page.getByTestId('v3d-choix')).toHaveValue('perso');
  await expect(page.getByTestId('v3d-depart')).toHaveValue('Namur');
  // trajet perso pas calculé : départ refusé
  await page.getByTestId('demarrer-simule').click();
  await expect(page.locator('#erreur')).toContainText('Ville en 3D : calcule d’abord ton trajet perso');

  // le même trajet est proposé en Street View, et inversement
  await page.getByTestId('mode-streetview').click();
  await expect(page.getByTestId('sv-choix')).toHaveValue('perso');
  await expect(page.getByTestId('sv-arrivee')).toHaveValue('Dinant');
  await page.getByTestId('sv-choix').selectOption('bxl-paris');
  await page.getByTestId('mode-ville3d').click();
  await expect(page.getByTestId('v3d-choix')).toHaveValue('bxl-paris');

  const stockage = await page.evaluate(() => ({ ...localStorage }));
  expect(stockage['running-ludique.v3d.jeton']).toBe(JETON);
  expect(stockage['running-ludique.v3d.vue']).toBe('coureur');
});

test('jeton refusé par Cesium ion : message clair, la séance continue et compte dans l’historique', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.unroute('https://api.cesium.com/**');
  await page.route('https://api.cesium.com/**', (route) => {
    appels.cesium.push(route.request().url());
    return route.fulfill({ status: 401, headers: CORS, json: { code: 'InvalidCredentials', message: 'Invalid access token' } });
  });
  await page.goto('/');
  await page.evaluate((j) => localStorage.setItem('running-ludique.v3d.jeton', j), JETON);
  await page.reload();
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');
  await expect(page.locator('.course canvas')).toHaveCount(1);
  await expect(page.locator('#boutons-xr button')).toHaveCount(0); // pas de casque sur la tablette
  await expect(page.getByTestId('v3d-message')).toContainText('jeton Cesium ion refusé', { timeout: 30_000 });
  await expect(page.getByTestId('v3d-credits')).toContainText('Google');
  await expect(page.getByTestId('v3d-credits')).toContainText('© Cesium ion');
  await expect(page.getByTestId('v3d-progression')).toContainText('Bruxelles ▸');
  // la distance avance malgré l'erreur
  await expect.poll(async () => page.getByTestId('distance').textContent(), { timeout: 15_000 }).not.toBe('0 m');

  // l'adresse de la ressource Google 3D (2275207) avec le jeton, une seule demande d'accès
  expect(appels.cesium.length).toBeGreaterThan(0);
  expect(appels.cesium[0]).toContain('https://api.cesium.com/v1/assets/2275207/endpoint');
  expect(appels.cesium[0]).toContain(`access_token=${JETON}`);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-streetview')).toContainText('Ville 3D — Bruxelles → Paris : +');
  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique')).toContainText('Ville 3D — Bruxelles → Paris');
  const parcouru = await page.evaluate(() => JSON.parse(localStorage.getItem('running-ludique.sv.progression') ?? '{}'));
  expect(parcouru['bxl-paris']).toBeGreaterThan(0); // même progression que Street View
});

test('Cesium ion répond, Google refuse (quota) : passage par la clé fournie, message de quota', async ({ page }) => {
  const appels = await simulerReseau(page);
  await page.unroute('https://api.cesium.com/**');
  await page.route('https://api.cesium.com/**', (route) => {
    appels.cesium.push(route.request().url());
    // réponse d'une ressource « externe » Google, comme Cesium ion le fait pour 2275207
    return route.fulfill({
      headers: CORS,
      json: { type: '3DTILES', externalType: 'GOOGLE_2D_MAPS', options: { url: 'https://tile.googleapis.com/v1/3dtiles/root.json?key=CLE_FOURNIE' } },
    });
  });
  await page.unroute('https://tile.googleapis.com/**');
  await page.route('https://tile.googleapis.com/**', (route) => {
    appels.google.push(route.request().url());
    return route.fulfill({ status: 429, headers: CORS, json: { error: { code: 429, message: 'Quota exceeded' } } });
  });
  await page.goto('/');
  await page.evaluate((j) => localStorage.setItem('running-ludique.v3d.jeton', j), JETON);
  await page.reload();
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('demarrer-simule').click();
  await expect(page.getByTestId('v3d-message')).toContainText('quota des tuiles Google', { timeout: 30_000 });
  expect(appels.google[0]).toContain('https://tile.googleapis.com/v1/3dtiles/root.json');
  expect(appels.google[0]).toContain('key=CLE_FOURNIE');
  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('retour')).toBeVisible();
});

test('casque émulé (Quest 3) : VR seulement, en première personne, la course continue', async ({ page }) => {
  test.setTimeout(120_000); // rendu logiciel lent en headless
  await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
  await page.addInitScript(() => {
    const w = window as unknown as { IWER: { XRDevice: new (c: unknown) => { installRuntime(o: object): void }; metaQuest3: unknown } };
    new w.IWER.XRDevice(w.IWER.metaQuest3).installRuntime({ forceInstall: true });
  });
  await simulerReseau(page); // Cesium injoignable : la scène tourne sans tuiles
  await page.goto('/');
  await page.evaluate((j) => localStorage.setItem('running-ludique.v3d.jeton', j), JETON);
  await page.reload();
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('demarrer-simule').click();
  await expect(page.getByTestId('entrer-vr')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('entrer-passthrough')).toHaveCount(0);
  await page.getByTestId('entrer-vr').click();
  await expect(page.getByTestId('securite-xr')).toBeVisible();
  await page.getByTestId('securite-ok').click();
  await expect(page.locator('.course')).toHaveAttribute('data-xr', 'vr', { timeout: 30_000 });
  if (!(await page.getByTestId('auto').evaluate((b) => b.classList.contains('actif')))) await page.getByTestId('auto').click();
  const avant = await page.getByTestId('distance').textContent();
  await expect(page.getByTestId('distance')).not.toHaveText(avant ?? '', { timeout: 20_000 });
  // l'émulateur recouvre la page pendant la session : clic direct sur le bouton (Terminer quitte aussi le casque)
  await page.getByTestId('terminer').evaluate((b) => (b as HTMLButtonElement).click());
  await expect(page.getByTestId('resume-streetview')).toContainText('Ville 3D — Bruxelles → Paris');
});

test('préparation du départ : voile « Préparation de la ville… », distance figée, puis la course compte', async ({ page }) => {
  test.setTimeout(120_000);
  const appels = await simulerReseau(page);
  // Cesium ion ne répond jamais : ni tuile ni erreur, la préparation se termine par son délai maximal (30 s)
  await page.unroute('https://api.cesium.com/**');
  await page.route('https://api.cesium.com/**', (route) => {
    appels.cesium.push(route.request().url());
  });
  await page.goto('/');
  await page.evaluate((j) => localStorage.setItem('running-ludique.v3d.jeton', j), JETON);
  await page.reload();
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('demarrer-simule').click();
  const voile = page.getByTestId('v3d-preparation');
  await expect(voile).toBeVisible({ timeout: 20_000 });
  await expect(voile).toContainText(/Préparation de la ville… \d+ %/);
  if (!(await page.getByTestId('auto').evaluate((b) => b.classList.contains('actif')))) await page.getByTestId('auto').click();
  await page.waitForTimeout(4000);
  await expect(voile).toBeVisible();
  await expect(page.getByTestId('distance')).toHaveText('0 m'); // l'Auto tourne, la séance ne compte pas
  await expect(page.getByTestId('duree')).toHaveText('0:00');
  expect(appels.cesium.length).toBeGreaterThan(0);

  await expect(voile).toBeHidden({ timeout: 40_000 });
  await expect.poll(async () => page.getByTestId('distance').textContent(), { timeout: 15_000 }).not.toBe('0 m');
  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-streetview')).toContainText('Ville 3D — Bruxelles → Paris');
});

test('Terminer reste actif pendant la préparation', async ({ page }) => {
  await simulerReseau(page);
  await page.unroute('https://api.cesium.com/**');
  await page.route('https://api.cesium.com/**', () => {}); // jamais de réponse
  await page.goto('/');
  await page.evaluate((j) => localStorage.setItem('running-ludique.v3d.jeton', j), JETON);
  await page.reload();
  await page.getByTestId('mode-ville3d').click();
  await page.getByTestId('demarrer-simule').click();
  await expect(page.getByTestId('v3d-preparation')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('retour')).toBeVisible();
});

test('Effacer retire le jeton gardé sur l’appareil', async ({ page }) => {
  await simulerReseau(page);
  await page.goto('/');
  await page.getByTestId('mode-ville3d').click();
  await expect(page.getByTestId('v3d-effacer-jeton')).toBeDisabled();
  await page.getByTestId('v3d-jeton').fill(JETON);
  await expect(page.getByTestId('v3d-etat-jeton')).toHaveText('Jeton saisi sur cet appareil utilisé.');
  await page.getByTestId('v3d-effacer-jeton').click();
  await expect(page.getByTestId('v3d-jeton')).toHaveValue('');
  // sans jeton intégré (serveur de test) : plus de jeton ; avec un jeton intégré : c'est lui qui sert
  await expect(page.getByTestId('v3d-etat-jeton')).toHaveText(/Pas de jeton|Jeton intégré au site utilisé/);
  await expect(page.getByTestId('v3d-effacer-jeton')).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('running-ludique.v3d.jeton'))).toBeNull();
  await page.reload();
  await expect(page.getByTestId('v3d-jeton')).toHaveValue('');
});
