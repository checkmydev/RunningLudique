import { expect, test } from '@playwright/test';

test('séance simulée complète, enregistrée dans l’historique', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('historique').locator('li')).toHaveCount(0);

  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('plus').click();
  // WebGL logiciel en headless : ~8 images/s, un clic Playwright dure ~1,3 s ; les 19 pas suivants passent par le clavier
  for (let i = 0; i < 19; i++) await page.keyboard.press('ArrowUp');
  // Le filtre de vitesse converge en ~15 mesures ; avec les modèles animés, le rendu logiciel affame la minuterie.
  await expect(page.getByTestId('vitesse')).toHaveText('10.0', { timeout: 15_000 });

  await page.waitForTimeout(3000);
  await page.getByTestId('terminer').dblclick();
  await expect(page.getByTestId('resume-distance')).not.toHaveText('0 m');

  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique').locator('li')).toHaveCount(1);
});
