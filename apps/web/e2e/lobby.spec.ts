import { expect, test } from '@playwright/test';
import { connectWallet } from './helpers';

test.describe('Lobby page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/lobby');
    // The CTA reads "Conectar billetera" until a wallet is connected, and only
    // then does a missing tier disable it. Every flow in this file needs it.
    await connectWallet(page);
  });

  test('loads with game cards and tier grid', async ({ page }) => {
    // Game cards visible
    await expect(page.getByRole('radio', { name: /juegos rápidos/i })).toBeVisible();
    await expect(page.getByRole('radio', { name: /ajedrez/i })).toBeVisible();
    await expect(page.getByRole('radio', { name: /pong/i })).toBeVisible();

    // Tier grid visible
    await expect(page.getByRole('radiogroup', { name: /selecciona tu tarifa/i })).toBeVisible();
  });

  test('default mode is instant — shows correct title and eyebrow', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Juegos rápidos', level: 1 })).toBeVisible();
    await expect(page.getByText('DUELOS INSTANTÁNEOS')).toBeVisible();
  });

  test('clicking Ajedrez switches to chess mode', async ({ page }) => {
    await page.getByRole('radio', { name: /ajedrez/i }).click();

    await expect(page.getByRole('heading', { name: 'Ajedrez', level: 1 })).toBeVisible();
    await expect(page.getByText('DUELOS DE HABILIDAD')).toBeVisible();
  });

  test('clicking Pong switches to pong mode', async ({ page }) => {
    await page.getByRole('radio', { name: /pong/i }).click();

    await expect(page.getByRole('heading', { name: 'Pong', level: 1 })).toBeVisible();
  });

  test('tier grid shows 6 tiers', async ({ page }) => {
    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    const tierButtons = tierGrid.getByRole('radio');
    await expect(tierButtons).toHaveCount(6);

    // Verify each tier amount is visible — use exact match to avoid
    // substring collisions (e.g. "5.00" matching inside "50.00")
    // Playwright `expect(...).toBeVisible()` is a polling assertion: parallelising
    // these checks would launch six concurrent retry loops against the same DOM
    // tree, multiplying lookups for no real wall-clock gain (each tier is
    // already on the page by the time the previous assertion resolves).
    for (const amount of ['1.00', '5.00', '10.00', '25.00', '50.00', '100.00']) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await expect(tierGrid.getByText(amount, { exact: true }).first()).toBeVisible();
    }
  });

  test('selecting a tier enables the search button', async ({ page }) => {
    const searchBtn = page.getByRole('button', { name: /buscar oponente/i });
    await expect(searchBtn).toBeDisabled();

    // Click the first tier (1 USDC)
    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    await tierGrid.getByRole('radio').first().click();

    await expect(searchBtn).toBeEnabled();
  });

  test('search button is disabled when no tier is selected', async ({ page }) => {
    const searchBtn = page.getByRole('button', { name: /buscar oponente/i });
    await expect(searchBtn).toBeDisabled();
  });

  test('URL param ?tier=N pre-selects the correct tier', async ({ page }) => {
    await page.goto('/lobby?tier=3');
    // The pre-selection matters for the search CTA, which only carries the
    // "Buscar oponente" name once the mock wallet is connected.
    await connectWallet(page);

    // Tier 3 (10 USDC) should be selected — aria-pressed=true
    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    const selectedTier = tierGrid.getByRole('radio', { checked: true });
    await expect(selectedTier).toHaveCount(1);
    await expect(selectedTier).toContainText('10.00');

    // Search button should be enabled since tier is pre-selected
    await expect(page.getByRole('button', { name: /buscar oponente/i })).toBeEnabled();
  });

  test('search navigates to /matchmaking?tier=N in instant mode', async ({ page }) => {
    // Select tier 1 (1 USDC)
    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    await tierGrid.getByRole('radio').first().click();

    await page.getByRole('button', { name: /buscar oponente/i }).click();

    await page.waitForURL('**/matchmaking?tier=1');
  });

  test('search navigates to /matchmaking?game=3&tier=N in chess mode', async ({ page }) => {
    await page.getByRole('radio', { name: /ajedrez/i }).click();

    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    await tierGrid.getByRole('radio').first().click();

    await page.getByRole('button', { name: /buscar oponente/i }).click();

    await page.waitForURL('**/matchmaking?game=3&tier=1');
  });

  test('search navigates to /matchmaking?game=4&tier=N in pong mode', async ({ page }) => {
    await page.getByRole('radio', { name: /pong/i }).click();

    const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    await tierGrid.getByRole('radio').first().click();

    await page.getByRole('button', { name: /buscar oponente/i }).click();

    await page.waitForURL('**/matchmaking?game=4&tier=1');
  });

  test('online indicators are visible', async ({ page }) => {
    const statusSection = page.getByRole('status', { name: /estado del lobby/i });
    await expect(statusSection).toBeVisible();
    await expect(statusSection.getByText(/jugadores online/i)).toBeVisible();
    await expect(statusSection.getByText(/espera media/i)).toBeVisible();
  });
});
