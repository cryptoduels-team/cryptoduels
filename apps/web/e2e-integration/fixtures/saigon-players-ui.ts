/**
 * Saigon player fixture (UI flow) for F2-P0 Saigon variant.
 *
 * Scaffolding for specs that drive the UI (`03-two-player-match.saigon`,
 * `04-lifecycle-invariant.saigon`). Currently both consumers are `test.skip()`
 * inheriting the wagmi v2 + Next 16 dev-mode disconnect cycle (engram-#1099 /
 * #1101). This fixture exists so that activating those specs post-#1099-fix
 * is a one-line `.skip` removal, not a fixture rewrite.
 *
 * Each player gets:
 * - A separate `BrowserContext` (isolated cookies + storage)
 * - Injected `window.ethereum` mock signing via wallet-bridge sidecar
 *   (different port per player, signing with PRIVATE_KEY_PLAYER_{A,B})
 * - WS interceptor installed BEFORE the first `page.goto`
 * - `__CRYPTODUELS_INTEGRATION__` marker so the frontend wagmi config picks
 *   the `injected()` connector path (no Tanto Widget modal)
 *
 * Chain ID injected into the provider mock is 0x317e9 (202601, Saigon hex)
 * vs hardhat 0x7a69 (31337) — frontend's wagmi switch keys off this.
 *
 * @security Private keys come from env vars (not hardcoded testnet keys). The
 *   bridges that hold the signers MUST be spawned by globalSetup.saigon BEFORE
 *   tests run, listening on ports 8911 (A) and 8912 (B). Different from hardhat
 *   ports 8901/8902 so both stacks can coexist if needed.
 */

import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { interceptWebSocket } from './ws-interceptor';

export type SaigonUIPlayer = {
  readonly label: 'A' | 'B';
  readonly address: Address;
  readonly privateKey: Hex;
};

type SaigonPlayerHandle = {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly player: SaigonUIPlayer;
};

type SaigonUIFixtures = {
  playerA: SaigonPlayerHandle;
  playerB: SaigonPlayerHandle;
};

/** Saigon-dedicated bridge ports (different from hardhat 8901/8902). */
const BRIDGE_PORT_A = 8911;
const BRIDGE_PORT_B = 8912;

const SAIGON_CHAIN_ID_HEX = '0x317e9'; // 202601

function readPk(envVar: string, label: SaigonUIPlayer['label']): SaigonUIPlayer {
  const pk = process.env[envVar];
  if (!pk || !pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(
      `${envVar} missing or malformed. Populate .env.integration.saigon before running pnpm test:e2e:integration:saigon.`,
    );
  }
  const hexPk = pk as Hex;
  return {
    label,
    address: privateKeyToAccount(hexPk).address,
    privateKey: hexPk,
  };
}

/**
 * Mark the page as integration mode. wagmi.ts reads this flag to pick the
 * `injected()` connector path instead of Tanto Widget. Must run BEFORE any
 * client JS — addInitScript guarantees that ordering.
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

/**
 * Injects a `window.ethereum` provider into the page that proxies JSON-RPC
 * calls to a sidecar wallet-bridge on `localhost:${port}`. Bridge holds the
 * viem WalletClient and signs with the env-var private key.
 *
 * Saigon variant differences vs hardhat:
 *   - chainId reported as 0x317e9 (202601) not 0x7a69 (31337)
 *   - bridge ports 8911/8912 not 8901/8902 (avoid collision)
 *
 * MUST be called BEFORE `page.goto`.
 */
async function injectSaigonWallet(
  context: BrowserContext,
  player: SaigonUIPlayer,
  bridgePort: number,
): Promise<void> {
  await context.addInitScript(
    ({ address, port, label, chainIdHex }) => {
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const provider = {
        isMetaMask: false,
        isCryptoDuelsTest: true,
        selectedAddress: address.toLowerCase(),
        chainId: chainIdHex,
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          const res = await fetch(`http://localhost:${port}/rpc`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params ?? [] }),
          });
          const json = (await res.json()) as { result?: unknown; error?: { message: string } };
          if (json.error) throw new Error(json.error.message);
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
    {
      address: player.address,
      port: bridgePort,
      label: player.label,
      chainIdHex: SAIGON_CHAIN_ID_HEX,
    },
  );
}

export const saigonUITest = base.extend<SaigonUIFixtures>({
  playerA: async ({ browser }, use) => {
    const player = readPk('PRIVATE_KEY_PLAYER_A', 'A');
    const context = await browser.newContext();
    await markIntegration(context);
    await interceptWebSocket(context);
    await injectSaigonWallet(context, player, BRIDGE_PORT_A);
    const page = await context.newPage();
    await use({ context, page, player });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
    const player = readPk('PRIVATE_KEY_PLAYER_B', 'B');
    const context = await browser.newContext();
    await markIntegration(context);
    await interceptWebSocket(context);
    await injectSaigonWallet(context, player, BRIDGE_PORT_B);
    const page = await context.newPage();
    await use({ context, page, player });
    await context.close();
  },
});

export { expect } from '@playwright/test';
