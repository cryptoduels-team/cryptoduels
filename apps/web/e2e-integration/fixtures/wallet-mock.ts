/**
 * Wallet mock for F2-P0 integration tests.
 *
 * Approach (post hypothesis #4 reconciled — 2026-05-07):
 * - Each browser context gets a provider injected on `window.ethereum` via
 *   `addInitScript` BEFORE `page.goto`. The wagmi config in integration
 *   mode targets THIS object explicitly via `injected({ target: ... })`
 *   with `multiInjectedProviderDiscovery: false`, so there is exactly one
 *   provider source and one connector. No EIP-6963 announce — it created
 *   duplicate registrations under MIPD that triggered a disconnect cycle.
 * - The provider forwards every JSON-RPC call to a viem `WalletClient`
 *   running in Node, signed with a deterministic hardhat private key
 *   (#0 for player A, #1 for player B).
 * - UI executes the full `connect → approve → deposit → ...` flow; every
 *   `eth_sendTransaction` is signed with the test private key. We are NOT
 *   skipping the UI flow with direct viem calls — that defeats F2-P0.
 *
 * Hardhat default deterministic accounts (mnemonic "test test test test
 * test test test test test test test junk"):
 *   #0 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 / 0xac09...8eff
 *   #1 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 / 0x59c6...690d
 */

import { type Page, type BrowserContext } from '@playwright/test';
import { type Address, type Hex } from 'viem';

export type TestPlayer = {
  readonly label: 'A' | 'B';
  readonly address: Address;
  readonly privateKey: Hex;
};

// Hardhat deterministic accounts — well-known, NEVER use these on mainnet.
export const PLAYER_A: TestPlayer = {
  label: 'A',
  address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  privateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
};

export const PLAYER_B: TestPlayer = {
  label: 'B',
  address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  privateKey: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
};

/**
 * Injects a `window.ethereum` provider into the page that proxies JSON-RPC
 * calls to a sidecar process listening on `WALLET_BRIDGE_PORT`. The bridge
 * holds the viem WalletClient and signs transactions.
 *
 * MUST be called BEFORE `page.goto` — Serwist intercepts WS otherwise.
 */
export async function injectWallet(
  context: BrowserContext,
  player: TestPlayer,
  bridgePort: number,
): Promise<void> {
  await context.addInitScript(
    ({ address, port, label }) => {
      // EIP-1193 provider — forwards every JSON-RPC to the wallet bridge.
      // `localhost` (not 127.0.0.1) because frontend CSP only allows
      // connect-src to localhost:*. Bridge listens on all interfaces so
      // Chromium IPv6 [::1] resolution works.
      // Listener registry — kept so wagmi can call `on('accountsChanged', ...)`
      // etc. without errors. We never `emit` from inside the mock; wagmi 2.x's
      // `connect()` settles state via the request/response cycle, and adding
      // proactive emits caused a disconnect cycle (debugged 2026-05-07).
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const provider = {
        isMetaMask: false,
        isCryptoDuelsTest: true,
        selectedAddress: address.toLowerCase(),
        chainId: '0x7a69', // 31337 hardhat
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          const res = await fetch(`http://localhost:${port}/rpc`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params ?? [] }),
          });
          const json = (await res.json()) as { result?: unknown; error?: { message: string } };
          if (json.error) throw new Error(json.error.message);

          // No manual EIP-1193 events — wagmi 2.x's connector.connect()
          // settles state internally via the request/response. Adding emits
          // here was causing a disconnect cycle (debugged 2026-05-07).
          return json.result;
        },
        on: (event: string, fn: (...args: unknown[]) => void) => {
          const arr = listeners.get(event) ?? [];
          arr.push(fn);
          listeners.set(event, arr);
        },
        removeListener: (event: string, fn: (...args: unknown[]) => void) => {
          const arr = listeners.get(event);
          if (arr) listeners.set(event, arr.filter((f) => f !== fn));
        },
      };

      // Single-source mode (post hypothesis #4 reconciled).
      // wagmi config in integration mode does:
      //   - multiInjectedProviderDiscovery: false (no EIP-6963 scan)
      //   - injected({ target: () => ({ id, name, provider: window.ethereum }) })
      // So we only need `window.ethereum` to exist before the page hydrates.
      // No EIP-6963 announce — it would have no effect since MIPD is off,
      // and dispatching the event was creating a phantom registration in
      // the previous attempt.
      Object.defineProperty(window, 'ethereum', { value: provider, writable: false });
      // Stamp the label on the provider so the bridge identifies the player
      // in cross-context scenarios (RED-3+ multi-player). Read-only.
      Object.defineProperty(provider, 'cryptoDuelsLabel', { value: label, writable: false });
    },
    { address: player.address, port: bridgePort, label: player.label },
  );
}

/**
 * Performs the UI-level "connect wallet" flow.
 *
 * In integration mode (NEXT_PUBLIC_CHAIN_ID === '31337'), the frontend renders
 * a plain wagmi `injected()` button — the click triggers `connect` directly.
 * No Tanto Widget modal. The window-flag fallback was removed in engram #1619
 * to enable Next.js dead-code elimination of `createIntegrationConfig`.
 *
 * Asserts the connection landed by waiting for the "Desconectar billetera"
 * button (aria-label) which only renders when `useAccount()` returns an
 * address. More reliable than scanning body.textContent for the prefix.
 *
 * T6 in-flight: when the connect cannot complete (wagmi internals), the
 * catch block surfaces page errors and a button list to aid debug.
 */
export async function connectWalletUI(page: Page, player: TestPlayer): Promise<void> {
  // Pre-flight — verify the test provider was injected on window.ethereum.
  const ethCheck = await page.evaluate(() => ({
    hasEthereum: typeof (window as { ethereum?: unknown }).ethereum !== 'undefined',
    isCryptoDuelsTest: Boolean(
      (window as { ethereum?: { isCryptoDuelsTest?: boolean } }).ethereum?.isCryptoDuelsTest,
    ),
  }));
  if (!ethCheck.hasEthereum || !ethCheck.isCryptoDuelsTest) {
    throw new Error(
      `Test provider not properly injected: ${JSON.stringify(ethCheck)}. ` +
        'Check addInitScript timing relative to page.goto.',
    );
  }

  // Capture page errors for diagnostics on the failure path only
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  await page.getByRole('button', { name: /conectar billetera/i }).click();

  try {
    await page
      .getByRole('button', { name: /desconectar billetera/i })
      .waitFor({ state: 'visible', timeout: 15_000 });
  } catch (err) {
    if (errors.length > 0) {
      console.error(
        `[connectWalletUI:${player.label}] page errors during connect:`,
        errors.join('\n'),
      );
    }
    // Cold-path debug dump on E2E connect failure: enumerate ALL buttons on
    // the page (≤ ~50) so the test log shows what the wallet UI rendered.
    // The `.map().filter()` double-pass is intentional and negligible — fusing
    // them into `for-of` here would obscure the dump shape for marginal gain.
    const buttons = await page.evaluate(() =>
      // react-doctor-disable-next-line react-doctor/js-combine-iterations
      Array.from(document.querySelectorAll('button'))
        .map((b) => ({
          text: (b.textContent?.slice(0, 50) ?? '').trim(),
          ariaLabel: b.getAttribute('aria-label') ?? '',
        }))
        .filter((b) => b.text || b.ariaLabel),
    );
    console.error(`[connectWalletUI:${player.label}] visible buttons:`, JSON.stringify(buttons));
    throw err;
  }
}
