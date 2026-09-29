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

  test('coin flip resolves without player choice', async ({ page }) => {
    // The contract requests the seed at create time and settles in the same
    // callback — the player never sees a choice UI.  The mock machine auto-
    // resolves after RESOLVE_DURATION_MS, so the flow is:
    // resolving → animating (coin flip shows assigned face) → result.
    await page.goto('/duel?game=0&tier=1&k=test');

    // 1) Show "Resolviendo…" while waiting for VRF.
    await expect(page.getByRole('heading', { name: 'Resolviendo' })).toBeVisible({
      timeout: 5_000,
    });

    // 2) Wait for the result (the mock auto-resolves after ~6s total).
    await waitForResult(page);

    // 3) The result heading shows either outcome.
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/\u00a1Ganaste!|Perdiste/);

    // 4) The result cards show the assigned side — CARA or CRUZ — never a
    //    choice UI.  Assert that neither "Cara" nor "Cruz" button exists as
    //    a clickable element (the game-result text is a label, not a button).
    expect(await page.getByRole('button', { name: 'Cara' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: 'Cruz' }).count()).toBe(0);
  });

  test('coin flip result shows the assigned face on both sides', async ({ page }) => {
    // Verifies the animation + result screen display the seed-assigned sides
    // (CARA / CRUZ) for both player and opponent — confirming there is no
    // intermediate choice phase and the contract outcome flows through to UI.
    await page.goto('/duel?game=0&tier=1&k=test');

    // Use the shared helper (30s timeout) to reliably reach the result phase.
    await waitForResult(page);

    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/\u00a1Ganaste!|Perdiste/);

    // Player and opponent cards show their result as a <span role="status">
    // with aria-label="Resultado: <value>".  At least one card must display
    // CARA or CRUZ.
    const resultStatuses = page.getByRole('status', { name: /Resultado:/ });
    await expect(resultStatuses.first()).toContainText(/CARA|CRUZ/i, { timeout: 10_000 });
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
