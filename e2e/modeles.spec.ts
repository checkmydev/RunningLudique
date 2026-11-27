import { expect, test } from '@playwright/test';

// Fumée : avec les modèles 3D (adresse sans ?modeles=0), la course démarre. Aucune assertion liée à la cadence d'images.
test('la course démarre avec les modèles 3D', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('mode-arcade').click();
  await page.getByTestId('demarrer-simule').click();
  await expect(page.getByTestId('btn-sauter')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('chargement')).toHaveCount(0, { timeout: 30_000 });
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0', { timeout: 30_000 });
});
