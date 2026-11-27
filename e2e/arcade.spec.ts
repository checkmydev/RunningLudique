import { expect, test } from '@playwright/test';

test('partie d’arcade avec le coureur automatique', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('mode-arcade').click();
  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('btn-sauter')).toBeVisible();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');

  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyF');
  await page.getByTestId('btn-droite').click();
  await page.waitForTimeout(2000);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-score')).toBeVisible();
  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique')).toContainText('Arcade');
});
