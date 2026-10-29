import { expect, type Page } from '@playwright/test';

/**
 * TanStack Query devtools are dev-only UI, not part of the audited product
 * surface. react-scan and Agentation are already gated off for E2E runs via
 * NEXT_PUBLIC_E2E (see apps/web/app/layout.tsx), so only the query devtools
 * container needs explicit removal before an axe scan.
 */
export async function stripDevTooling(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelectorAll('.tsqd-parent-container').forEach((el) => {
      el.remove();
    });
  });
}

/** Navigate to lobby and select a game mode + tier, then click search. */
export async function startDuel(
  page: Page,
  mode: 'instant' | 'chess' | 'pong' = 'instant',
  tierIndex = 0,
): Promise<void> {
  await page.goto('/lobby');

  // The lobby CTA is "Conectar billetera" until the mock wallet connects:
  // click the connect CTA on the lobby page before anything that expects
  // the search CTA ("Buscar duelo · N USDC", InstantPanel).
  await connectWallet(page);

  // Select game mode
  if (mode === 'chess') {
    await page.getByRole('radio', { name: /ajedrez/i }).click();
  } else if (mode === 'pong') {
    await page.getByRole('radio', { name: /pong/i }).click();
  }
  // instant is default, no click needed

  // Select first tier.
  // The `goto → click game mode → click tier → click search → waitForURL`
  // chain walks the UI through an ordered state machine; each click depends
  // on the previous interaction having fully rendered. async-parallel would
  // race the clicks against the DOM and the navigation flow breaks.
  const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
  // react-doctor-disable-next-line react-doctor/async-parallel
  await tierGrid.getByRole('radio').nth(tierIndex).click();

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

/**
 * Wait for any duel result to appear.
 *
 * Synchronization only: this accepts every outcome, so it can never fail on the
 * *value* of the result. It exists to stop the test racing the transition. Any
 * test asserting WHICH outcome happened must call `expectResult` (or assert the
 * text itself) afterwards, otherwise the assertion is vacuous.
 */
export async function waitForResult(page: Page): Promise<void> {
  // VRF games show "¡Ganaste!" or "Perdiste" in ResultState.
  // Skill games may also show "¡Victoria!" or "Derrota" in PongGame before transitioning.
  await expect(page.getByText(/¡Ganaste!|Perdiste|¡Victoria!|Derrota/i).first()).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * Connect the mock wallet via the floating nav.
 *
 * Call contract: this is a NO-OP when the connect CTA is not currently visible.
 * Several specs call it before navigating (or on a page whose nav has not
 * rendered), where the correct behaviour is to do nothing — so the connected
 * state is only asserted once the CTA was actually present. A test that REQUIRES
 * a connected wallet must assert the connected state itself instead of relying on
 * this helper; the conditional here is a tolerance, not a guarantee.
 */
export async function connectWallet(page: Page): Promise<void> {
  // Scope to the nav. While the wallet is disconnected the lobby's own primary CTA
  // also reads "Conectar billetera" (LobbyContentInner renders
  // `label={isConnected ? 'Buscar oponente' : 'Conectar billetera'}`), so an unscoped
  // locator resolves to two buttons on /lobby and click() dies on strict mode. Whether
  // it died depended on which of the two had rendered by then, which is what made
  // lobby.spec.ts:73 flaky. `count()` instead of `isVisible()` because the latter does
  // not enforce strict mode — it answers "is something visible" when the question the
  // click needs answered is "is the click unambiguous".
  const connectBtn = page
    .getByRole('navigation', { name: /navegación principal/i })
    .getByRole('button', { name: /conectar billetera/i });
  if ((await connectBtn.count()) > 0) {
    // Mock-wallet connect flow: each click drives the modal one step further
    // (open → pick provider → wait for fake handshake). The awaits cannot be
    // parallelised — `Ronin Wallet` only renders after the modal opens.
    // react-doctor-disable-next-line react-doctor/async-parallel
    await connectBtn.click();

    // Click "Ronin Wallet" option inside the modal to trigger mock connection
    await page.getByText('Ronin Wallet').click();

    // Wait for mock connection (1.5s delay) — address appears in nav
    await expect(page.getByText(/0x7a3F/i)).toBeVisible({ timeout: 5_000 });
  }
}
