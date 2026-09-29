import { expect, test } from '@playwright/test';
import { connectWallet, waitForResult } from './helpers';

test.describe('Skill duel — Chess', () => {
  test.beforeEach(async ({ page }) => {
    await connectWallet(page);
  });

  test('chess duel loads and shows the chess board', async ({ page }) => {
    await page.goto('/duel?game=3&tier=1&k=test-chess');

    // ChessBoard renders inside a div with role="application" and aria-label="Tablero de ajedrez"
    const board = page.getByRole('application', { name: 'Tablero de ajedrez' });
    await expect(board).toBeVisible({ timeout: 10_000 });
  });

  test('chess board has squares visible', async ({ page }) => {
    await page.goto('/duel?game=3&tier=1&k=test-chess-squares');

    // Wait for the board to render
    const board = page.getByRole('application', { name: 'Tablero de ajedrez' });
    await expect(board).toBeVisible({ timeout: 10_000 });

    // The react-chessboard library renders 64 squares as children of the board
    // Verify the board container has meaningful content (not empty)
    await expect(board).not.toBeEmpty();
  });

  test('chess resign button visible with text "Rendirse"', async ({ page }) => {
    await page.goto('/duel?game=3&tier=1&k=test-chess-resign');

    const resignBtn = page.getByRole('button', { name: 'Rendirse' });
    await expect(resignBtn).toBeVisible({ timeout: 10_000 });
    await expect(resignBtn).toHaveText(/Rendirse/);
  });

  test('chess forfeit flow: click "Rendirse" → "Confirmar" → game ends', async ({ page }) => {
    await page.goto('/duel?game=3&tier=1&k=test-chess-forfeit');

    // Step 1: Click "Rendirse" — first click shows confirmation
    const resignBtn = page.getByRole('button', { name: 'Rendirse' });
    await expect(resignBtn).toBeVisible({ timeout: 10_000 });
    await resignBtn.click();

    // Step 2: Button now shows "Confirmar" with aria-label "Confirmar rendición".
    // Note: The bot may make a move which resets confirmResign state (race condition).
    // If the confirm button doesn't appear, click Rendirse again to retry.
    const confirmBtn = page.getByRole('button', { name: 'Confirmar rendición' });
    try {
      await confirmBtn.waitFor({ state: 'visible', timeout: 2_000 });
    } catch {
      // Bot move reset the confirm state — click Rendirse again
      const retryBtn = page.getByRole('button', { name: 'Rendirse' });
      if (await retryBtn.isVisible()) {
        await retryBtn.click();
        await confirmBtn.waitFor({ state: 'visible', timeout: 2_000 });
      }
    }

    await expect(confirmBtn).toHaveText(/Confirmar/);

    // Step 3: Click confirm — game ends and transitions to result
    await confirmBtn.click();

    // Wait for result phase in SkillDuelContent
    await waitForResult(page);

    // After resignation, the player loses
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Perdiste');
  });
});

test.describe('Skill duel — Pong', () => {
  test.beforeEach(async ({ page }) => {
    await connectWallet(page);
  });

  test('pong duel loads and shows the canvas element', async ({ page }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong');

    // PongGame renders a <canvas> with aria-label="Campo de Pong"
    const canvas = page.locator('canvas[aria-label="Campo de Pong"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });
  });

  test('pong canvas has correct dimensions and aria-label', async ({ page }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong-dims');

    const canvas = page.locator('canvas[aria-label="Campo de Pong"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });

    // Canvas logical dimensions: 800x500
    await expect(canvas).toHaveAttribute('width', '800');
    await expect(canvas).toHaveAttribute('height', '500');
    await expect(canvas).toHaveAttribute('aria-label', 'Campo de Pong');
  });

  test('pong forfeit button visible with text "Rendirse"', async ({ page }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong-forfeit');

    // Ensure the game component is fully mounted.
    await expect(page.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible({
      timeout: 10_000,
    });

    const forfeitBtn = page.getByText('Rendirse');
    await expect(forfeitBtn).toBeVisible({ timeout: 10_000 });
  });

  test('pong forfeit flow: click "Rendirse" → "¿Seguro?" → game ends → result shown', async ({
    page,
  }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong-forfeit-flow');

    // Ensure the game component is fully mounted before interacting.
    // In headless Chromium the canvas from motion/react may take a frame
    // to paint, and the forfeit button is rendered inside the game component.
    await expect(page.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible({
      timeout: 10_000,
    });

    // Step 1: Click "Rendirse" — first click arms the confirmation.
    // The PongForfeitButton now uses a native <button> with CSS transitions
    // instead of Framer Motion's gesture system, so onClick fires reliably
    // in headless Chromium.
    const forfeitBtn = page.getByText('Rendirse');
    await expect(forfeitBtn).toBeVisible({ timeout: 5_000 });
    await forfeitBtn.click();

    // Step 2: Button now shows "¿Seguro?".
    await expect(page.locator('button').filter({ hasText: 'Seguro' })).toBeVisible({
      timeout: 5_000,
    });

    // Step 3: Click again to confirm forfeit.
    // No force needed: the button is a native <button> with CSS transitions.
    await page.locator('button').filter({ hasText: 'Seguro' }).click();

    // Wait for result in SkillDuelContent
    await waitForResult(page);

    // After forfeit, the player loses
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Perdiste');
  });

  test('after forfeit, result shows "Perdiste" (player forfeited)', async ({ page }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong-loss');

    // Ensure the game component is fully mounted.
    await expect(page.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible({
      timeout: 10_000,
    });

    // Forfeit quickly — two-step confirm on the forfeit button.
    // No force needed: the PongForfeitButton uses a native <button> with CSS
    // transitions, not Framer Motion's gesture system.
    const forfeitBtn = page.getByText('Rendirse');
    await expect(forfeitBtn).toBeVisible({ timeout: 5_000 });
    await forfeitBtn.click();

    await expect(page.locator('button').filter({ hasText: 'Seguro' })).toBeVisible({
      timeout: 5_000,
    });
    await page.locator('button').filter({ hasText: 'Seguro' }).click();

    await waitForResult(page);

    // Verify loss state
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Perdiste');

    // Should show USDC amount deducted in the result summary
    const resultSummary = page.locator('[aria-label="Resumen del resultado"]');
    await expect(resultSummary.getByText(/USDC/).first()).toBeVisible();
  });

  test('"Jugar de nuevo" works after skill game forfeit', async ({ page }) => {
    await page.goto('/duel?game=4&tier=1&k=test-pong-replay');

    // Ensure the game component is fully mounted.
    await expect(page.locator('canvas[aria-label="Campo de Pong"]')).toBeVisible({
      timeout: 10_000,
    });

    // Forfeit: two-step confirm on the forfeit button.
    // No force needed: the PongForfeitButton uses a native <button> with CSS
    // transitions, not Framer Motion's gesture system.
    const forfeitBtn = page.getByText('Rendirse');
    await expect(forfeitBtn).toBeVisible({ timeout: 5_000 });
    await forfeitBtn.click();

    await expect(page.locator('button').filter({ hasText: 'Seguro' })).toBeVisible({
      timeout: 5_000,
    });
    await page.locator('button').filter({ hasText: 'Seguro' }).click();

    await waitForResult(page);

    // Click play again — ResultState always renders "Jugar de nuevo" regardless of outcome.
    const replayBtn = page.getByRole('button', { name: /jugar de nuevo/i });
    await expect(replayBtn).toBeVisible();
    await replayBtn.click();

    // Should navigate to matchmaking with the same game + tier
    await page.waitForURL('**/matchmaking**', { timeout: 5_000 });
    expect(page.url()).toContain('/matchmaking');
    expect(page.url()).toContain('game=4');
    expect(page.url()).toContain('tier=1');
  });
});
