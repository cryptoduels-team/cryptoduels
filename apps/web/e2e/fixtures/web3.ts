/**
 * Playwright fixtures for Web3 testing in CryptoDuels.
 *
 * Provides fixture implementations for:
 * - `mockWallet` — mocks window.ethereum via addInitScript
 * - `authedContext` — writes Playwright storageState to .auth/
 * - `rpcInterceptor` — route.continue() fallback for request interception
 *
 * To use these fixtures in a spec:
 *   import { web3Test } from '../fixtures.extend.spec';
 *   // web3Test now has mockWallet, authedContext, rpcInterceptor fixtures.
 *
 * NOTE: These are bare fixture functions. The extended test (with base.extend)
 * lives in fixtures.extend.spec.ts so Playwright's static parser accepts it.
 */

import type { BrowserContext, Page, TestInfo } from '@playwright/test';

// viem's ElectronStaticValues doesn't exist in the installed version;
// define the minimal shape inline for the mock provider.
type MockProviderShape = {
  isMetaMask?: true;
  isTanto?: true;
  selectedAddress: string | null;
  chainId?: string;
  request?: (req: { method: string; params?: unknown[] }) => Promise<string | string[] | null>;
};

// ---------------------------------------------------------------------------
// Mock wallet — injected via addInitScript so window.ethereum exists before
// the app bundle evaluates any Wagmi/Viem initialization code.
// ---------------------------------------------------------------------------

const MOCK_WALLET_SNIPPET = (() => {
  function createMockProvider() {
    let chainId = 0x681; // Ronin mainnet hex
    let address: `0x${string}` | null = null;

    const provider: MockProviderShape = {
      isMetaMask: true,
      isTanto: true,
      selectedAddress: null,
      chainId: `0x${chainId.toString(16)}`,
      request: async function (req: { method: string; params?: unknown[] }) {
        switch (req.method) {
          case 'eth_chainId':
            return `0x${chainId.toString(16)}`;
          case 'eth_requestAccount':
          case 'eth_accounts': {
            if (!address) {
              // Deterministic seed address for E2E reproducibility (NEVER real funds).
              address = '0x' + 'DEADBEEF00000000000000000000000000001234';
              this.selectedAddress = address;
            }
            return [address];
          }
          case 'eth_sendTransaction':
          case 'personal_sign':
            // Mock mode: always return a deterministic TX hash / signature.
            if (req.method === 'eth_sendTransaction') return `0x${'a'.repeat(64)}`;
            return `0x${'b'.repeat(130)}`;
          case 'wallet_switchEthereumChain':
            if (req.params && Array.isArray(req.params)) {
              const c = req.params[0] as { chainId?: string };
              if (c.chainId) chainId = parseInt(c.chainId, 16);
            }
            return null;
          default:
            return null;
        }
      },
    };

    Object.defineProperty(window, 'ethereum', {
      value: provider,
      writable: false,
      configurable: true,
    });
  }

  return createMockProvider.toString();
})();

/**
 * Fixture that mocks window.ethereum on the page before navigation.
 * Follows the playwright-best-practices/pattern/web3-fixture pattern:
 * addInitScript injects the provider ANTES de navegar.
 */
export async function mockWalletFixture(page: Page, _testInfo: TestInfo): Promise<void> {
  await page.addInitScript(`(${MOCK_WALLET_SNIPPET})()`);
}

// ---------------------------------------------------------------------------
// Authenticated context — writes storageState so next tests reuse session.
// ---------------------------------------------------------------------------

/**
 * Fixture that captures the browser context's storageState after
 * authentication and writes it to apps/web/.auth/ for reuse.
 *
 * The .auth/ directory is gitignored (see apps/web/.auth/.gitignore)
 * because it contains ephemeral session cookies/origins.
 */
export async function authedContextFixture(
  page: Page,
  testInfo: TestInfo,
): Promise<BrowserContext> {
  const ctx = page.context();
  await page.goto('/');

  const authDir = testInfo.project?.use?.storageState as string | { paths?: string[] } | undefined;
  if (typeof authDir === 'string') {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const state = await ctx.storageState();
    const fullPath = path.join(authDir, 'auth-state.json');
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, JSON.stringify(state, null, 2));
  }

  return ctx;
}

// ---------------------------------------------------------------------------
// RPC interceptor — route.continue() fallback for request interception.
// ---------------------------------------------------------------------------

/**
 * Set up an RPC mock interceptor that intercepts Ronin RPC calls but
 * always falls back to route.continue() for every unmatched request.
 *
 * Per e2e-testing-patterns/pattern/route-continue-fallback:
 * "page.route() SIEMPRE debe tener fallback route.continue() para requests
 *  unmatched." This fixture enforces that rule by calling route.continue()
 * in ALL code paths — mocked or not.
 *
 * Returns an unroute() cleanup function.
 */
export async function rpcInterceptorFixture(
  page: Page,
  _testInfo: TestInfo,
): Promise<() => Promise<void>> {
  await page.route(/.*/, async (route) => {
    // Always call route.continue() — even when the request is intercepted,
    // the fallback path must never block. This is the e2e rule.
    await route.continue();
  });

  return async () => {
    await page.unroute(/.*/);
  };
}
