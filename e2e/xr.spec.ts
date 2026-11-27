import { expect, test, type Page } from '@playwright/test';

/**
 * Fumée WebXR avec l'émulateur de Meta (IWER), injecté seulement dans la page de test :
 * un Quest 3 émulé, ses deux manettes, sessions immersive-vr et immersive-ar.
 */
type Main = 'left' | 'right';
interface Manette {
  updateButtonValue(id: string, valeur: number): void;
  updateAxes(id: string, x: number, y: number): void;
}
declare global {
  interface Window {
    IWER: { XRDevice: new (config: unknown) => { installRuntime(o: { forceInstall: boolean }): void }; metaQuest3: unknown };
    casque: { controllers: Record<Main, Manette>; updateVisibilityState(etat: XRVisibilityState): void };
    sessionEmulee?: XRSession;
    sessionTerminee?: boolean;
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
  await page.addInitScript(() => {
    const casque = new window.IWER.XRDevice(window.IWER.metaQuest3);
    casque.installRuntime({ forceInstall: true });
    window.casque = casque as unknown as Window['casque'];
    // Garde la session pour pouvoir la fermer comme le bouton Meta du casque.
    const xr = navigator.xr!;
    const demander = xr.requestSession.bind(xr);
    xr.requestSession = async (...args: Parameters<XRSystem['requestSession']>) => {
      const session = await demander(...args);
      window.sessionEmulee = session;
      window.sessionTerminee = false;
      session.addEventListener('end', () => (window.sessionTerminee = true));
      return session;
    };
  });
});

/** Appui bref sur un bouton de manette (quelques images, le jeu tourne lentement en rendu logiciel). */
async function appuyer(page: Page, main: Main, bouton: string) {
  await page.evaluate(([m, b]) => window.casque.controllers[m as Main].updateButtonValue(b, 1), [main, bouton]);
  await page.waitForTimeout(600);
  await page.evaluate(([m, b]) => window.casque.controllers[m as Main].updateButtonValue(b, 0), [main, bouton]);
  await page.waitForTimeout(400);
}

async function stick(page: Page, main: Main, x: number, y: number) {
  await page.evaluate(([m, a, b]) => window.casque.controllers[m as Main].updateAxes('thumbstick', a as number, b as number), [main, x, y] as const);
  await page.waitForTimeout(600);
  await page.evaluate(([m]) => window.casque.controllers[m as Main].updateAxes('thumbstick', 0, 0), [main]);
  await page.waitForTimeout(400);
}

async function demarrerArcade(page: Page) {
  await page.goto('/?modeles=0');
  await page.getByTestId('mode-arcade').click();
  await page.getByTestId('demarrer-simule').click();
  await expect(page.getByTestId('btn-sauter')).toBeVisible();
}

async function entrer(page: Page, mode: 'vr' | 'passthrough') {
  await page.getByTestId(`entrer-${mode}`).click();
  await expect(page.getByTestId('securite-xr')).toBeVisible();
  await page.getByTestId('securite-ok').click();
  await expect(page.locator('.course')).toHaveAttribute('data-xr', mode);
}

test('VR émulée : les manettes changent de couloir, règlent la vitesse et font marquer des points', async ({ page }) => {
  test.setTimeout(120_000);
  await demarrerArcade(page);
  await entrer(page, 'vr');

  // Le casque émulé s'annonce comme le navigateur du Quest : coureur automatique d'office ; B le coupe et le relance.
  await expect(page.getByTestId('auto')).toHaveClass(/actif/);
  await expect(page.getByTestId('vitesse')).not.toHaveText('0.0');
  await appuyer(page, 'right', 'b-button');
  await expect(page.getByTestId('auto')).not.toHaveClass(/actif/);
  await appuyer(page, 'right', 'b-button');
  await expect(page.getByTestId('auto')).toHaveClass(/actif/);

  const course = page.locator('.course');
  await expect(course).toHaveAttribute('data-couloir', '0');
  await stick(page, 'left', -0.9, 0);
  await expect(course).toHaveAttribute('data-couloir', '-1');
  await stick(page, 'right', 0.9, 0);
  await expect(course).toHaveAttribute('data-couloir', '0');
  await appuyer(page, 'right', 'a-button'); // saut
  await appuyer(page, 'right', 'trigger'); // tir

  await expect.poll(async () => Number(await page.getByTestId('score').textContent()), { timeout: 40_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: process.env.CAPTURE_XR ?? 'test-results/quest-xr.png' });

  // Stick vers l'avant : fin du mode Auto et +0,5 km/h ; vers l'arrière : −0,5 km/h.
  await stick(page, 'right', 0, -0.9);
  await expect(page.getByTestId('auto')).not.toHaveClass(/actif/);
  await page.waitForTimeout(300); // la vitesse affichée suit la source simulée (10 mesures/s)
  const avant = Number(await page.getByTestId('vitesse').textContent());
  await stick(page, 'right', 0, -0.9);
  await expect(page.getByTestId('vitesse')).toHaveText((avant + 0.5).toFixed(1));
  await stick(page, 'left', 0, 0.9);
  await expect(page.getByTestId('vitesse')).toHaveText(avant.toFixed(1));

  // Terminer pendant la session (l'émulateur pose son canvas par-dessus la page : clic envoyé au bouton) :
  // la session se ferme et le résumé s'affiche.
  await page.getByTestId('terminer').dispatchEvent('click');
  await expect.poll(() => page.evaluate(() => window.sessionTerminee)).toBe(true);
  await expect(page.getByTestId('resume-score')).toBeVisible();
});

test('passthrough émulé : pause pendant le menu du casque, sortie par stick enfoncé, la course continue', async ({ page }) => {
  test.setTimeout(90_000);
  await demarrerArcade(page);
  await expect(page.getByTestId('auto')).toHaveClass(/actif/);
  await entrer(page, 'passthrough');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: process.env.CAPTURE_PASSTHROUGH ?? 'test-results/quest-passthrough.png' });

  // Menu système ouvert : le jeu et la distance sont figés ; refermé : tout repart.
  const course = page.locator('.course');
  await page.evaluate(() => window.casque.updateVisibilityState('visible-blurred'));
  await expect(course).toHaveAttribute('data-xr-masque', 'true');
  const figee = await page.getByTestId('distance').textContent();
  await page.waitForTimeout(2000);
  await expect(page.getByTestId('distance')).toHaveText(figee ?? '');
  await page.evaluate(() => window.casque.updateVisibilityState('visible'));
  await expect(course).toHaveAttribute('data-xr-masque', 'false');
  await expect(page.getByTestId('distance')).not.toHaveText(figee ?? '', { timeout: 10_000 });

  // Stick enfoncé plus d'une seconde : retour à l'écran, la course continue.
  await page.evaluate(() => window.casque.controllers.left.updateButtonValue('thumbstick', 1));
  await expect.poll(() => page.evaluate(() => window.sessionTerminee), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => window.casque.controllers.left.updateButtonValue('thumbstick', 0));
  await expect.poll(() => page.evaluate(() => window.sessionTerminee)).toBe(true);
  await expect(page.locator('.course')).toHaveAttribute('data-xr', 'ecran');
  await expect(page.getByTestId('entrer-vr')).toBeVisible();
  const distance = await page.getByTestId('distance').textContent();
  await expect(page.getByTestId('distance')).not.toHaveText(distance ?? '', { timeout: 10_000 });
});
