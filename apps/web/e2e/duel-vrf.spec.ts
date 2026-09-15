import { expect, test } from '@playwright/test';
import { connectWallet, startDuel, waitForDuel, waitForResult } from './helpers';

test.describe('VRF duel flow', () => {
  test.beforeEach(async ({ page }) => {
    await connectWallet(page);
  });

  test('full instant duel flow: lobby → matchmaking → duel → result', async ({ page }) => {
    // Start from lobby, select instant game + first tier
    await startDuel(page, 'instant', 0);

    // Wait for matchmaking to find opponent and redirect to duel
    await waitForDuel(page);
    expect(page.url()).toContain('/duel');

    // Wait for the full VRF resolution + animation + result
    await waitForResult(page);

    // Either win or lose should be displayed
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/¡Ganaste!|Perdiste/);
  });

  test('duel page loads and shows resolving state or animation area', async ({ page }) => {
    // Navigate directly to a dice duel (game=1, skips coin flip choice phase)
    await page.goto('/duel?game=1&tier=1&k=test-key');

    // Should show the resolving heading initially
    await expect(page.getByText('Resolviendo…')).toBeVisible({ timeout: 5_000 });
  });

  test('result phase shows outcome (victoria or derrota)', async ({ page }) => {
    await page.goto('/duel?game=1&tier=1&k=test-key');

    // Wait for result to appear (resolving + animation take ~6s)
    await waitForResult(page);

    // The heading shows the outcome
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/¡Ganaste!|Perdiste/);
  });

  test('result shows prize amount or entry fee with USDC', async ({ page }) => {
    await page.goto('/duel?game=1&tier=1&k=test-key');
    await waitForResult(page);

    // The result summary shows USDC amounts (win: "+X USDC", lose: "-X USDC")
    // Scope to the result summary area to avoid matching USDC in nav/pills
    const resultSummary = page.locator('[aria-label="Resumen del resultado"]');
    await expect(resultSummary.getByText(/USDC/).first()).toBeVisible();
  });

  test('"Jugar de nuevo" or "Intentar de nuevo" button is visible and navigates to matchmaking', async ({
    page,
  }) => {
    await page.goto('/duel?game=1&tier=1&k=test-key');
    await waitForResult(page);

    // The play-again button text depends on outcome — use aria-label which is always set
    const playAgainBtn = page.getByRole('button', { name: /jugar de nuevo|intentar de nuevo/i });
    await expect(playAgainBtn).toBeVisible();

    // Click and verify navigation to matchmaking
    await playAgainBtn.click();
    await page.waitForURL('**/matchmaking**', { timeout: 5_000 });
    expect(page.url()).toContain('/matchmaking');
  });

  test('coin flip: chooser sees choice UI with Cara and Cruz buttons', async ({ page }) => {
    // `?k=chooser` pins the mock 50/50 assignment (see chooserOverrideFromKey), so
    // this test always takes the chooser path. It previously accepted EITHER the
    // chooser UI or the opponent-waiting message, which let it pass without ever
    // observing the UI it is named after.
    await page.goto('/duel?game=0&tier=1&k=chooser');

    await expect(page.getByRole('button', { name: 'Cara' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Cruz' })).toBeVisible();
  });

  test('coin flip choice: selecting a side transitions to resolving', async ({ page }) => {
    // `?k=chooser` pins the mock 50/50 assignment (see chooserOverrideFromKey), so
    // this test always takes the chooser path: no retry loop, no probabilistic
    // skip, and no catch that can swallow the transition assertion.
    await page.goto('/duel?game=0&tier=1&k=chooser');

    const caraButton = page.getByRole('button', { name: 'Cara' });
    await expect(caraButton).toBeVisible({ timeout: 10_000 });
    await caraButton.click();

    // Should show post-choice confirmation or transition to resolving
    await expect(page.getByText(/Has elegido|Resolviendo/i).first()).toBeVisible({
      timeout: 5_000,
    });
  });

  test('duel with invalid params redirects to /lobby', async ({ page }) => {
    // Missing game param
    await page.goto('/duel?tier=1&k=test');
    await page.waitForURL('**/lobby**', { timeout: 5_000 });
    expect(page.url()).toContain('/lobby');
  });

  test('duel with invalid game ID redirects to /lobby', async ({ page }) => {
    await page.goto('/duel?game=999&tier=1&k=test');
    await page.waitForURL('**/lobby**', { timeout: 5_000 });
    expect(page.url()).toContain('/lobby');
  });
});
