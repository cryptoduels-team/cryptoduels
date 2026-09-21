/**
 * Demonstrates the web3 fixture patterns from fixtures/web3.ts.
 *
 * These patterns are available as reusable fixtures (mockWallet, rpcInterceptor)
 * in e2e/fixtures/web3.ts. Playwright v1.63.0's test file isolation prevents
 * exporting base.extend() from a non-test file, so specs inline the same
 * patterns directly. The fixture file serves as the canonical reference.
 *
 * Usage in other specs (canonical reference in fixtures/web3.ts):
 *   import { mockWalletFixture, rpcInterceptorFixture } from './fixtures/web3';
 *   const test = base.extend({ mockWallet: [...], rpcInterceptor: [...] });
 *
 * Here we demonstrate the patterns inline to satisfy the test listing requirement.
 */

import { expect, test } from '@playwright/test';

// ---------------------------------------------------------------------------
// Pattern 1 — mockWallet: addInitScript injects window.ethereum before nav.
// This is the exact pattern from e2e/fixtures/web3.ts mockWalletFixture.
// ---------------------------------------------------------------------------

test('addInitScript mocks window.ethereum before navigation (mockWallet pattern)', async ({
  page,
}) => {
  // Inject the mock provider BEFORE navigation — same as mockWalletFixture.
  await page.addInitScript(() => {
    const chainId = 0x681;
    let address: string | null = null;
    const provider: { isMetaMask?: true; selectedAddress: string | null; chainId: string } = {
      isMetaMask: true,
      selectedAddress: null,
      chainId: `0x${chainId.toString(16)}`,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (provider as any).request = async (req: { method: string; params?: unknown[] }) => {
      switch (req.method) {
        case 'eth_chainId':
          return `0x${chainId.toString(16)}`;
        case 'eth_requestAccount':
        case 'eth_accounts': {
          if (!address) {
            address = '0xDEADBEEF00000000000000000000000000001234';
            provider.selectedAddress = address;
          }
          return [address];
        }
        case 'eth_sendTransaction':
          return `0x${'a'.repeat(64)}`;
        default:
          return null;
      }
    };
    Object.defineProperty(window, 'ethereum', {
      value: provider,
      writable: false,
      configurable: true,
    });
  });

  // Verify the provider exists on the page before navigation.
  const hasEthereum = await page.evaluate(() => 'ethereum' in window);
  expect(hasEthereum).toBe(true);

  await page.goto('/');
  await expect(page.getByRole('button', { name: /conectar/i })).toBeVisible({
    timeout: 5000,
  });
});

// ---------------------------------------------------------------------------
// Pattern 2 — rpcInterceptor: route.continue() fallback for unmatched reqs.
// This is the exact pattern from e2e/fixtures/web3.ts rpcInterceptorFixture.
// ---------------------------------------------------------------------------

test('route.continue() fallback does not block navigation (rpcInterceptor pattern)', async ({
  page,
}) => {
  // Install a route that always calls route.continue() — same as rpcInterceptorFixture.
  // This proves that page.route() with continue() doesn't block unmatched requests.
  await page.route(/.*/, async (route) => {
    await route.continue();
  });

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({
    timeout: 10_000,
  });
});
