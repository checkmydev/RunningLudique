import { expect, test } from '@playwright/test';

test('Quartier HD : le quartier pré-construit se charge, sans jeton ni service tiers, et la course avance', async ({ page }) => {
  const exterieurs: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    // (les textures du .glb passent par des URL blob: locales)
    if (/^https?:$/.test(url.protocol) && url.hostname !== 'localhost') exterieurs.push(r.url());
  });
  await page.goto('/?modeles=0'); // formes simples : rendu plus léger en WebGL logiciel
  await page.getByTestId('mode-quartierhd').click();
  const glb = page.waitForResponse((r) => r.url().endsWith('/quartiers/grand-place.glb'));
  await page.getByTestId('demarrer-simule').click();
  expect((await glb).status()).toBe(200);

  // chargé : le voile disparaît et les maillages du quartier sont dans la scène
  const preparation = page.getByTestId('qhd-preparation');
  await expect(preparation).toBeHidden({ timeout: 60_000 });
  expect(Number(await preparation.getAttribute('data-maillages'))).toBeGreaterThan(4);
  await expect(page.getByTestId('qhd-credits')).toContainText('UrbIS');
  await expect(page.getByTestId('qhd-credits')).toContainText('OpenStreetMap');
  await expect(page.getByTestId('qhd-message')).toBeHidden();
  await expect(page.getByTestId('v3d-basculer-vue')).toHaveText('Vue : drone');

  // la course avance le long des îlots
  await page.getByTestId('auto').click();
  const metres = async () => Number(/· (\d+) \//.exec((await page.getByTestId('qhd-progression').textContent()) ?? '')?.[1] ?? -1);
  await expect.poll(metres, { timeout: 30_000 }).toBeGreaterThan(2);
  await page.getByTestId('v3d-basculer-vue').click();
  await expect(page.getByTestId('v3d-basculer-vue')).toHaveText('Vue : 1re personne');

  await page.getByTestId('terminer').dblclick();
  await expect(page.getByTestId('resume-distance')).not.toHaveText('0 m');
  expect(exterieurs).toEqual([]);
});
