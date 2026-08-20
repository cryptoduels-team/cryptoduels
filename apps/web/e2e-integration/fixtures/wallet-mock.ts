/**
 * Wallet mock for F2-P0 integration tests (hardhat variant).
 *
 * Injects a `window.ethereum` EIP-1193 provider that proxies JSON-RPC calls
 * to the wallet-bridge sidecar. Keys + addresses are the hardhat deterministic
 * accounts #0 and #1 (mnemonic "test test test test test test test test test
 * test test junk") — public test-only values, never used on mainnet.
 *
 * Saigon e2e uses `saigon-players.ts` / `saigon-players-ui.ts` instead; this
 * fixture does NOT read env vars to avoid a hardcoded-address / env-key
 * desync foot-gun (cross-model R1 MEDIUM).
 */

import type { BrowserContext, Page } from '@playwright/test';
import type { Address, Hex } from 'viem';

export type TestPlayer = {
  readonly label: 'A' | 'B';
  readonly address: Address;
  readonly privateKey: Hex;
};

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
 * Resets the wallet-bridge sidecar's `hasUserApproved` flag for the given port.
 * Must be called BEFORE injectWallet and BEFORE any page navigation, so wagmi's
 * `eth_accounts` poll on mount returns `[]` until the test clicks
 * "Conectar billetera" and the bridge receives `eth_requestAccounts`.
 *
 * The bridge is spawned once per `pnpm test:e2e:integration` session (via
 * globalSetup) and keeps `hasUserApproved` as a process-level `let`. Earlier
 * specs in the same run (02-*, 03-two-deposits, 04-*, 05-withdraw) call
 * `eth_requestAccounts` through their helpers, flipping the flag to true for
 * the rest of the run. Without this reset, spec 03 finds wagmi already
 * auto-connected on mount and `connectWalletUI` waits indefinitely for a
 * button that has been replaced by "Desconectar billetera".
 *
 * Engram: tech-debt/integration-bridge-hasuserapproved-persistence (#1669).
 * Bridge handler: scripts/e2e-integration/wallet-bridge.ts:231-241.
 */
export async function resetBridgeApproval(bridgePort: number): Promise<void> {
  const authToken = process.env.BRIDGE_AUTH_TOKEN ?? '';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (authToken) headers['authorization'] = `Bearer ${authToken}`;

  let res: Response;
  try {
    res = await fetch(`http://localhost:${bridgePort}/rpc`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'wallet_revokePermissions',
        params: [],
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`resetBridgeApproval(${bridgePort}): bridge unreachable — ${msg}`);
  }
  if (res.status !== 200) {
    throw new Error(`resetBridgeApproval(${bridgePort}): HTTP ${res.status}`);
  }
  const raw: unknown = await res.json();
  if (raw === null || typeof raw !== 'object') {
    throw new Error(`resetBridgeApproval(${bridgePort}): non-object response`);
  }
  const json = raw as { result?: unknown; error?: { message: string } };
  if (json.error?.message) {
    throw new Error(`resetBridgeApproval(${bridgePort}): ${json.error.message}`);
  }
}

export async function injectWallet(
  context: BrowserContext,
  player: TestPlayer,
  bridgePort: number,
): Promise<void> {
  // Read auth token at Node side (serialization time) — browser sandboxes
  // cannot access process.env at runtime. Empty string preserves fail-open
  // behavior: no Authorization header is sent when no token is configured.
  const authToken = process.env.BRIDGE_AUTH_TOKEN ?? '';

  await context.addInitScript(
    ({ address, port, label, token }) => {
      // Listener registry — wagmi calls `on('accountsChanged', ...)` etc.
      // No proactive emits: wagmi v2 settles state via request/response.
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const provider = {
        isMetaMask: false,
        isCryptoDuelsTest: true,
        chainId: '0x7a69',
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          const headers: Record<string, string> = { 'content-type': 'application/json' };
          if (token) headers['authorization'] = `Bearer ${token}`;
          const res = await fetch(`http://localhost:${port}/rpc`, {
            method: 'POST',
            headers,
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
    { address: player.address, port: bridgePort, label: player.label, token: authToken },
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

  // Idempotent: a full page.goto can land EITHER disconnected (wagmi noopStorage →
  // "Conectar billetera" shown) OR already connected (the injected provider
  // re-attaches → "Desconectar billetera" + the connected UI shown). Wait for
  // whichever state settles, return early when already connected, and only click
  // connect when actually disconnected — clicking a "Conectar billetera" button
  // that isn't there hangs until the test timeout (engram bugfix/withdraw-connectwalletui-hang;
  // confirmed on the 04-lifecycle withdraw page, which lands already-connected).
  // Exact match disambiguates from the deposit-page CTA 'Conectar billetera primero'.
  const connectButton = page.getByRole('button', { name: 'Conectar billetera', exact: true });
  const disconnectButton = page.getByRole('button', { name: 'Desconectar billetera', exact: true });
  // react-doctor-disable-next-line react-doctor/async-defer-await -- wait-for-settle: this await's EFFECT (one of the buttons becomes visible) is a prerequisite for the isVisible() check below. Deferring it past the guard would race the UI and read false before render.
  await Promise.race([
    connectButton.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined),
    disconnectButton.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined),
  ]);
  if (await disconnectButton.isVisible().catch(() => false)) return; // already connected — nothing to do
  if (!(await connectButton.isVisible().catch(() => false))) {
    const visibleButtons = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button')).flatMap((b) => {
        const text = (b.textContent?.slice(0, 50) ?? '').trim();
        return text ? [text] : [];
      }),
    );
    throw new Error(
      `connectWalletUI: neither "Conectar billetera" nor "Desconectar billetera" visible after 15s — buttons: ${JSON.stringify(visibleButtons)}`,
    );
  }
  await connectButton.click();

  try {
    await disconnectButton.waitFor({ state: 'visible', timeout: 15_000 });
  } catch (err) {
    const buttons = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button')).flatMap((b) => {
        const entry = {
          text: (b.textContent?.slice(0, 50) ?? '').trim(),
          ariaLabel: b.getAttribute('aria-label') ?? '',
        };
        return entry.text || entry.ariaLabel ? [entry] : [];
      }),
    );
    console.error(
      JSON.stringify({
        action: 'connectWalletUI:failed',
        playerLabel: player.label,
        errors,
        buttons,
      }),
    );
    throw err;
  }
}
