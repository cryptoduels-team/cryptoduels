/**
 * Wallet mock for F2-P0 integration tests.
 *
 * Approach (per advisor + memoria #465):
 * - Each browser context gets a `window.ethereum` mock injected via
 *   `addInitScript` BEFORE `page.goto` (Serwist precaches WS otherwise).
 * - The injected provider forwards every JSON-RPC call to a viem
 *   `WalletClient` running in Node, signed with a deterministic hardhat
 *   private key (#0 for player A, #1 for player B).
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
 * Injects a `window.ethereum` provider into the page that proxies
 * JSON-RPC calls to a sidecar process listening on `WALLET_BRIDGE_PORT`.
 * The bridge holds the viem WalletClient and signs transactions.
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
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const emit = (event: string, ...args: unknown[]) => {
        const arr = listeners.get(event);
        if (!arr) return;
        for (const fn of arr) {
          try {
            fn(...args);
          } catch (listenerErr) {
            // Surface listener errors — silent swallow hides bugs in EIP-1193
            // event handling that would otherwise look like missing events.
            console.error(
              '[wallet-mock] listener error for',
              event,
              listenerErr instanceof Error ? listenerErr.message : String(listenerErr),
            );
          }
        }
      };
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

          // Fire EIP-1193 lifecycle events — wagmi waits for these to
          // settle the connection state. Without `accountsChanged` after
          // eth_requestAccounts, useAccount() never receives the address.
          if (method === 'eth_requestAccounts' || method === 'eth_accounts') {
            const accounts = json.result as string[];
            queueMicrotask(() => emit('accountsChanged', accounts));
            queueMicrotask(() => emit('connect', { chainId: '0x7a69' }));
          }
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

      // Legacy compat — wagmi falls back to window.ethereum if no EIP-6963
      Object.defineProperty(window, 'ethereum', { value: provider, writable: false });

      // EIP-6963 — modern provider discovery used by wagmi 2.x `injected()`.
      // Dispatch announce events when the page asks (via requestProvider) AND
      // proactively at script start so listeners installed late still see us.
      const info = {
        uuid: `cryptoduels-test-${label}`,
        name: `CryptoDuels Test ${label}`,
        icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>',
        rdns: `gg.cryptoduels.test.${label.toLowerCase()}`,
      };
      const announce = () => {
        window.dispatchEvent(
          new CustomEvent('eip6963:announceProvider', {
            detail: Object.freeze({ info, provider }),
          }),
        );
      };
      window.addEventListener('eip6963:requestProvider', announce);
      announce();
    },
    { address: player.address, port: bridgePort, label: player.label },
  );
}

/**
 * Performs the UI-level "connect wallet" flow.
 *
 * In integration mode (CHAIN_ID=31337 OR `window.__CRYPTODUELS_INTEGRATION__`
 * is true), the frontend renders a plain wagmi `injected()` button — the
 * click triggers `connect` directly. No Tanto Widget modal.
 *
 * Asserts the connection landed by waiting for the "Desconectar billetera"
 * button (aria-label) which only renders when `useAccount()` returns an
 * address. More reliable than scanning body.textContent for the prefix.
 *
 * T6 in-flight: when the connect cannot complete (wagmi internals), the
 * catch block surfaces page errors and a button list to aid debug.
 */
export async function connectWalletUI(page: Page, player: TestPlayer): Promise<void> {
  // Pre-flight — fail fast with a clear message if injection broke
  const ethCheck = await page.evaluate(() => ({
    hasEthereum: typeof (window as { ethereum?: unknown }).ethereum !== 'undefined',
    isCryptoDuelsTest: Boolean(
      (window as { ethereum?: { isCryptoDuelsTest?: boolean } }).ethereum?.isCryptoDuelsTest,
    ),
  }));
  if (!ethCheck.hasEthereum || !ethCheck.isCryptoDuelsTest) {
    throw new Error(
      `window.ethereum not properly injected: ${JSON.stringify(ethCheck)}. ` +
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
    const buttons = await page.evaluate(() =>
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
