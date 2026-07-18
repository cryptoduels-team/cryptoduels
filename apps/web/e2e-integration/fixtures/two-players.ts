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
import { injectWallet, PLAYER_A, PLAYER_B, resetBridgeApproval, type TestPlayer } from './wallet-mock';
import { interceptWebSocket } from './ws-interceptor';

type PlayerHandle = {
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

// Engram #1619: `markIntegration` was removed. The `IS_INTEGRATION`
// discriminator in `apps/web/src/lib/wagmi.ts` is now driven exclusively by
// `NEXT_PUBLIC_CHAIN_ID === '31337'` (set by start-frontend.mjs before next
// build). Production build mode bakes the literal into the bundle correctly,
// making the `window.__CRYPTODUELS_INTEGRATION__` window-flag fallback
// redundant — and removing it lets Next.js dead-code-eliminate the
// integration branch from production builds.

export const test = base.extend<Fixtures>({
  playerA: async ({ browser }, use) => {
     
    const context = await browser.newContext();
    // Reset bridge approval BEFORE any page navigation. The wallet-bridge
    // sidecar runs once per session, so its `hasUserApproved` state persists
    // across specs. Without this reset, wagmi's `eth_accounts` poll on mount
    // returns the address immediately and auto-connects before the test's
    // explicit click. See engram tech-debt/integration-bridge-hasuserapproved-persistence (#1669).
    await resetBridgeApproval(BRIDGE_PORT_A);
    await interceptWebSocket(context);
    await injectWallet(context, PLAYER_A, BRIDGE_PORT_A);
    const page = await context.newPage();
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ context, page, player: PLAYER_A });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
     
    const context = await browser.newContext();
    await resetBridgeApproval(BRIDGE_PORT_B);
    await interceptWebSocket(context);
    await injectWallet(context, PLAYER_B, BRIDGE_PORT_B);
    const page = await context.newPage();
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ context, page, player: PLAYER_B });
    await context.close();
  },
});

export { expect } from '@playwright/test';
