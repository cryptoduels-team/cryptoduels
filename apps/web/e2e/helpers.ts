import { type Page, expect } from '@playwright/test';

/** Navigate to lobby and select a game mode + tier, then click search. */
export async function startDuel(
  page: Page,
  mode: 'instant' | 'chess' | 'pong' = 'instant',
  tierIndex = 0,
): Promise<void> {
  await page.goto('/lobby');

  // Select game mode
  if (mode === 'chess') {
    await page.getByText('Ajedrez').click();
  } else if (mode === 'pong') {
    await page.getByText('Pong').click();
  }
  // instant is default, no click needed

  // Select first tier
  const tierButtons = page.getByRole('button').filter({ hasText: /USDC/ });
  await tierButtons.nth(tierIndex).click();

  // Click search
  await page.getByRole('button', { name: /buscar duelo/i }).click();

  // Wait for matchmaking page
  await page.waitForURL('**/matchmaking**');
}

/** Wait for matchmaking to complete and land on duel page. */
export async function waitForDuel(page: Page): Promise<void> {
  // Matchmaking takes ~8s (5s search + 3s countdown)
  await page.waitForURL('**/duel**', { timeout: 15_000 });
}

/** Wait for duel result to appear. */
export async function waitForResult(page: Page): Promise<void> {
  // VRF games resolve in ~6s (3s resolve + 3s animation)
  await expect(
    page.getByText(/victoria|derrota/i).first(),
  ).toBeVisible({ timeout: 30_000 });
}

/** Connect the mock wallet via the floating nav. */
export async function connectWallet(page: Page): Promise<void> {
  // Click connect button in nav
  const connectBtn = page.getByRole('button', { name: /conectar/i });
  if (await connectBtn.isVisible()) {
    await connectBtn.click();
    // Wait for mock connection (1.5s delay)
    await expect(page.getByText(/0x7a3F/i)).toBeVisible({ timeout: 5_000 });
  }
}
