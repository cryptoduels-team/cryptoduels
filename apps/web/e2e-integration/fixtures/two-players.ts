/**
 * Two-player fixture for F2-P0 integration tests.
 *
 * Each player gets:
 * - A separate `BrowserContext` (isolated cookies + storage)
 * - Injected `window.ethereum` mock signing with a deterministic hardhat key
 * - WS interceptor installed BEFORE the first `page.goto`
 *
 * The fixture does NOT navigate — tests own the navigation so they can
 * call `interceptWebSocket` and `injectWallet` are already in place when
 * the page loads.
 */

import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { injectWallet, PLAYER_A, PLAYER_B, type TestPlayer } from './wallet-mock';
import { interceptWebSocket } from './ws-interceptor';

export type PlayerHandle = {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly player: TestPlayer;
};

type Fixtures = {
  playerA: PlayerHandle;
  playerB: PlayerHandle;
};

const BRIDGE_PORT_A = 8901;
const BRIDGE_PORT_B = 8902;

/**
 * Mark the page as integration mode regardless of env var propagation.
 * `wagmi.ts` reads this flag to pick the wagmi `injected()` connector path
 * instead of Tanto Widget. Must run BEFORE any client JS — addInitScript
 * guarantees that ordering.
 */
async function markIntegration(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    Object.defineProperty(window, '__CRYPTODUELS_INTEGRATION__', {
      value: true,
      writable: false,
      configurable: false,
    });
  });
}

export const test = base.extend<Fixtures>({
  playerA: async ({ browser }, use) => {
    const context = await browser.newContext();
    await markIntegration(context);
    await interceptWebSocket(context);
    await injectWallet(context, PLAYER_A, BRIDGE_PORT_A);
    const page = await context.newPage();
    await use({ context, page, player: PLAYER_A });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
    const context = await browser.newContext();
    await markIntegration(context);
    await interceptWebSocket(context);
    await injectWallet(context, PLAYER_B, BRIDGE_PORT_B);
    const page = await context.newPage();
    await use({ context, page, player: PLAYER_B });
    await context.close();
  },
});

export { expect } from '@playwright/test';
