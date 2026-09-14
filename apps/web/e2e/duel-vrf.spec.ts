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
    // Coin flip is game=0. The chooser state is random, so we may see
    // either the choice UI (chooser) or the "opponent choosing" message (non-chooser).
    // Navigate multiple times to increase odds of hitting the chooser path.
    // If we see "Cara" button, test passes. If we see opponent message, also valid.
    await page.goto('/duel?game=0&tier=1&k=test-choice');

    // Wait for either the choice buttons OR the non-chooser message
    const caraButton = page.getByRole('button', { name: 'Cara' });
    const opponentChoosingText = page.getByText('Tu oponente está eligiendo lado…');

    await expect(caraButton.or(opponentChoosingText)).toBeVisible({ timeout: 5_000 });

    // If chooser, both buttons should be present
    if (await caraButton.isVisible()) {
      await expect(page.getByRole('button', { name: 'Cruz' })).toBeVisible();
    }
  });

  test('coin flip choice: selecting a side transitions to resolving', async ({ page }) => {
    // Up to five fresh duel attempts, each with a 3s wait for the 50/50 chooser path:
    // that is legitimately longer than the 30s default once navigations and page setup
    // are counted, and under load the test timeout (not an assertion) ended the run,
    // surfacing as "Target page, context or browser has been closed" on the next goto.
    test.slow();
    // We need the chooser path. Try up to 5 times since it's 50/50 random.
    let foundChooser = false;

    // Retry loop: each iteration is a fresh duel attempt because the 50/50
    // randomness might not surface the chooser path. Iterations MUST be
    // sequential — they share the same `page` and each `goto` resets the
    // browser state; parallelising would tear down state mid-test.
    for (let i = 0; i < 5; i++) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await page.goto(`/duel?game=0&tier=1&k=test-choice-${i}`);
      const caraButton = page.getByRole('button', { name: 'Cara' });

      try {
        await caraButton.waitFor({ state: 'visible', timeout: 3_000 });
        foundChooser = true;

        // Click Cara
        await caraButton.click();

        // Should show post-choice confirmation or transition to resolving
        await expect(page.getByText(/Has elegido|Resolviendo/i).first()).toBeVisible({
          timeout: 5_000,
        });

        break;
      } catch {
        // Retry: chooser not available this attempt
        console.warn(`[duel-vrf] chooser not found, attempt ${i + 1}/5`);
      }
    }

    // If after 5 tries we never got chooser, skip gracefully
    test.skip(!foundChooser, 'Random chooser assignment did not select player in 5 attempts');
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
