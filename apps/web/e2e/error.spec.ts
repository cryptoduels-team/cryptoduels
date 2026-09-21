import { test } from '@playwright/test';
import { ErrorsPage } from './pages/errors';

test.describe('404 page', () => {
  let errors: ErrorsPage;

  test.beforeEach(async ({ page }) => {
    errors = new ErrorsPage(page);
    await errors.navigateTo('/nonexistent-page');
  });

  test('navigating to nonexistent page shows 404', async () => {
    await errors.assertNotFound();
  });

  test('404 page has "Volver al inicio" link that navigates home', async ({ page }) => {
    await errors.assertBackToHomeVisible();
    await errors.clickBackToHome();
    await page.waitForURL('/');
  });
});

test.describe('Route guards', () => {
  let errors: ErrorsPage;

  test.beforeEach(async ({ page }) => {
    errors = new ErrorsPage(page);
  });

  test('/matchmaking without tier param redirects to /lobby', async () => {
    await errors.navigateTo('/matchmaking');
    await errors.assertRedirectedToLobby();
  });

  test('/duel without params redirects to /lobby', async () => {
    await errors.navigateTo('/duel');
    await errors.assertRedirectedToLobby();
  });

  test('/matchmaking with invalid tier redirects to /lobby', async () => {
    await errors.navigateTo('/matchmaking?tier=invalid');
    await errors.assertRedirectedToLobby();
  });

  test('/duel with partial params redirects to /lobby', async () => {
    // Has game but no tier
    await errors.navigateTo('/duel?game=0');
    await errors.assertRedirectedToLobby();
  });
});
