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
 *
 * Chain ID injected into the provider mock is 0x317e9 (202601, Saigon hex)
 * vs hardhat 0x7a69 (31337) — frontend's wagmi switch keys off this.
 *
 * Engram #1619: the `__CRYPTODUELS_INTEGRATION__` window-flag fallback was
 * removed; saigon UI activation will require extending `createIntegrationConfig`
 * in `apps/web/src/lib/wagmi.ts` to accept chainId 202601 (currently hardcoded
 * to hardhatLocal). These specs remain `test.skip` until that follow-up.
 *
 * @security Private keys come from env vars (not hardcoded testnet keys). The
 *   bridges that hold the signers MUST be spawned by globalSetup.saigon BEFORE
 *   tests run, listening on ports 8911 (A) and 8912 (B). Different from hardhat
 *   ports 8901/8902 so both stacks can coexist if needed.
 */

import { type BrowserContext, test as base, type Page } from '@playwright/test';
import type { Address, Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { resetBridgeApproval } from './wallet-mock';
import { interceptWebSocket, startBrowserLevelWsTracing } from './ws-interceptor';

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
  // Read auth token at Node side (serialization time) — browser sandboxes
  // cannot access process.env at runtime. Empty string preserves fail-open
  // behavior: no Authorization header is sent when no token is configured.
  const authToken = process.env.BRIDGE_AUTH_TOKEN ?? '';

  // Per-document identity stamp: init scripts run on EVERY document load, so
  // the value changes iff the page fully reloaded — the WS-churn root-cause
  // probe in spec 03 reads it ([docid] logs).
  await context.addInitScript(() => {
    (window as unknown as { __docId: string }).__docId = crypto.randomUUID();
  });

  await context.addInitScript(
    ({ address, port, label, chainIdHex, token }) => {
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const provider = {
        isMetaMask: false,
        isCryptoDuelsTest: true,
        chainId: chainIdHex,
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          const headers: Record<string, string> = { 'content-type': 'application/json' };
          if (token) headers['authorization'] = `Bearer ${token}`;
          const res = await fetch(`http://localhost:${port}/rpc`, {
            method: 'POST',
            headers,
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
          if (arr)
            listeners.set(
              event,
              arr.filter((f) => f !== fn),
            );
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
      token: authToken,
    },
  );
}

export const saigonUITest = base.extend<SaigonUIFixtures>({
  playerA: async ({ browser }, use) => {
    const player = readPk('PRIVATE_KEY_PLAYER_A', 'A');
    const context = await browser.newContext();
    // Reset bridge approval — same isolation rationale as the hardhat fixture
    // in two-players.ts. Engram tech-debt/integration-bridge-hasuserapproved-persistence (#1669).
    await resetBridgeApproval(BRIDGE_PORT_A);
    await interceptWebSocket(context);
    await startBrowserLevelWsTracing(context);
    await injectSaigonWallet(context, player, BRIDGE_PORT_A);
    const page = await context.newPage();
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ context, page, player });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
    const player = readPk('PRIVATE_KEY_PLAYER_B', 'B');

    const context = await browser.newContext();
    await resetBridgeApproval(BRIDGE_PORT_B);
    await interceptWebSocket(context);
    await startBrowserLevelWsTracing(context);
    await injectSaigonWallet(context, player, BRIDGE_PORT_B);
    const page = await context.newPage();
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ context, page, player });
    await context.close();
  },
});

export { expect } from '@playwright/test';
