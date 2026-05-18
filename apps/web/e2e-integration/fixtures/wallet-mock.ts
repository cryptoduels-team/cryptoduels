/**
 * Wallet mock for F2-P0 integration tests.
 *
 * Injects a `window.ethereum` EIP-1193 provider that proxies JSON-RPC calls
 * to the wallet-bridge sidecar (deterministic hardhat private key).
 *
 * Hardhat deterministic accounts (mnemonic "test test test test
 * test test test test test test test junk"). Keys are public test-only
 * values, never used on mainnet. Sourced from PRIVATE_KEY_PLAYER_A/B env
 * vars when present (Saigon variant), otherwise from hardhat defaults.
 */

import type { Page, BrowserContext } from '@playwright/test';
import type { Address, Hex } from 'viem';

export type TestPlayer = {
  readonly label: 'A' | 'B';
  readonly address: Address;
  readonly privateKey: Hex;
};

// Hardhat account #0 — public test key, never use on mainnet.
const HARDHAT_PK_0 =
  (process.env.PRIVATE_KEY_PLAYER_A as Hex | undefined) ??
  ('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as Hex);

// Hardhat account #1 — public test key, never use on mainnet.
const HARDHAT_PK_1 =
  (process.env.PRIVATE_KEY_PLAYER_B as Hex | undefined) ??
  ('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' as Hex);

export const PLAYER_A: TestPlayer = {
  label: 'A',
  address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  privateKey: HARDHAT_PK_0,
};

export const PLAYER_B: TestPlayer = {
  label: 'B',
  address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  privateKey: HARDHAT_PK_1,
};

export async function injectWallet(
  context: BrowserContext,
  player: TestPlayer,
  bridgePort: number,
): Promise<void> {
  await context.addInitScript(
    ({ address, port, label }) => {
      // Listener registry — wagmi calls `on('accountsChanged', ...)` etc.
      // No proactive emits: wagmi v2 settles state via request/response.
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const provider = {
        isMetaMask: false,
        isCryptoDuelsTest: true,
        selectedAddress: address.toLowerCase(),
        chainId: '0x7a69',
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          const res = await fetch(`http://localhost:${port}/rpc`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params ?? [] }),
          });
          const raw: unknown = await res.json();
          if (raw === null || typeof raw !== 'object') {
            throw new Error('wallet-bridge: unexpected non-object response');
          }
          const json = raw as { result?: unknown; error?: { message: string } };
          if (json.error?.message) throw new Error(json.error.message);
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
      Object.defineProperty(window, 'ethereum', { value: provider, writable: false });
      Object.defineProperty(provider, 'cryptoDuelsLabel', { value: label, writable: false });
    },
    { address: player.address, port: bridgePort, label: player.label },
  );
}

export async function connectWalletUI(page: Page, player: TestPlayer): Promise<void> {
  const ethCheck = await page.evaluate(() => {
    const eth = (window as { ethereum?: { isCryptoDuelsTest?: boolean } }).ethereum;
    return { hasEthereum: eth !== undefined, isCryptoDuelsTest: Boolean(eth?.isCryptoDuelsTest) };
  });
  if (!ethCheck.hasEthereum || !ethCheck.isCryptoDuelsTest) {
    throw new Error(`Test provider not properly injected: ${JSON.stringify(ethCheck)}`);
  }

  const errors: { source: 'pageerror' | 'console.error'; message: string }[] = [];
  page.on('pageerror', (err) => errors.push({ source: 'pageerror', message: err.message }));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push({ source: 'console.error', message: msg.text() });
  });

  // Exact match disambiguates from the deposit-page CTA 'Conectar billetera primero'.
  await page.getByRole('button', { name: 'Conectar billetera', exact: true }).click();

  try {
    await page
      .getByRole('button', { name: 'Desconectar billetera', exact: true })
      .waitFor({ state: 'visible', timeout: 15_000 });
  } catch (err) {
    const buttons = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button'))
        .map((b) => ({
          text: (b.textContent?.slice(0, 50) ?? '').trim(),
          ariaLabel: b.getAttribute('aria-label') ?? '',
        }))
        .filter((b) => b.text || b.ariaLabel),
    );
    console.error(
      JSON.stringify({ action: 'connectWalletUI:failed', playerLabel: player.label, errors, buttons }),
    );
    throw err;
  }
}
