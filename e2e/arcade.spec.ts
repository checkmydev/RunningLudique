import { expect, test } from '@playwright/test';

test('partie d’arcade avec le coureur automatique', async ({ page }) => {
  await page.goto('/?modeles=0'); // formes simples : rendu léger et déterministe
  await page.getByTestId('mode-arcade').click();
  await page.getByTestId('demarrer-simule').click();
  await page.getByTestId('auto').click();
  await expect(page.getByTestId('btn-sauter')).toBeVisible();
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');

  const course = page.locator('.course');
  await expect(course).toHaveAttribute('data-couloir', '0');
  await page.keyboard.press('ArrowLeft');
  await expect(course).toHaveAttribute('data-couloir', '-1');
  await page.getByTestId('btn-droite').click();
  await expect(course).toHaveAttribute('data-couloir', '0');
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyF');

  // Le premier objet est à 30 m (~10 s à la vitesse auto) : le score doit finir par monter.
  await expect.poll(async () => Number(await page.getByTestId('score').textContent()), { timeout: 40_000 }).toBeGreaterThan(0);

  await page.getByTestId('terminer').click();
  await expect(page.getByTestId('resume-score')).toBeVisible();
  await page.getByTestId('retour').click();
  await expect(page.getByTestId('historique')).toContainText('Arcade');
});
