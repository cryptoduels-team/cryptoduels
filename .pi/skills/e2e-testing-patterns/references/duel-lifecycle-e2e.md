# Full Duel Lifecycle E2E — Detailed Reference

> Companion to `SKILL.md § Full Duel Lifecycle E2E Test`. Contains extended code examples, page objects, and troubleshooting.

## Complete Page Objects

### WalletPage — Wallet Connection + USDC Deposit

```typescript
// apps/web/e2e/pages/WalletPage.ts
import { expect, type Locator, type Page } from '@playwright/test';

export class WalletPage {
  readonly page: Page;
  readonly connectButton: Locator;
  readonly depositInput: Locator;
  readonly depositButton: Locator;
  readonly balanceDisplay: Locator;
  readonly withdrawButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.connectButton = page.getByRole('button', { name: /conectar wallet/i });
    this.depositInput = page.getByLabel(/cantidad/i);
    this.depositButton = page.getByRole('button', { name: /depositar/i });
    this.balanceDisplay = page.getByTestId('usdc-balance');
    this.withdrawButton = page.getByRole('button', { name: /retirar/i });
  }

  async connectWallet(): Promise<void> {
    await this.connectButton.click();
    // Tanto Widget handles the connection — wait for connected state
    await expect(this.page.getByTestId('wallet-connected')).toBeVisible({ timeout: 10_000 });
  }

  async deposit(amount: string): Promise<void> {
    await this.depositInput.fill(amount);
    await this.depositButton.click();
    // Wait for tx confirmation toast
    await expect(this.page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 30_000 });
  }

  async getBalance(): Promise<string> {
    return (await this.balanceDisplay.textContent()) ?? '0';
  }

  async expectBalance(expected: string): Promise<void> {
    await expect(this.balanceDisplay).toHaveText(expected, { timeout: 15_000 });
  }
}
```

### DuelPage — Game Selection + Queue + Result

```typescript
// apps/web/e2e/pages/DuelPage.ts
import { expect, type Locator, type Page } from '@playwright/test';

export class DuelPage {
  readonly page: Page;
  readonly gameSelector: Locator;
  readonly tierSelector: Locator;
  readonly joinQueueButton: Locator;
  readonly matchmakingSpinner: Locator;
  readonly resultAnimation: Locator;
  readonly resultText: Locator;
  readonly balanceAfterDuel: Locator;

  constructor(page: Page) {
    this.page = page;
    this.gameSelector = page.getByTestId('game-selector');
    this.tierSelector = page.getByTestId('tier-selector');
    this.joinQueueButton = page.getByRole('button', { name: /buscar duelo/i });
    this.matchmakingSpinner = page.getByTestId('matchmaking-spinner');
    this.resultAnimation = page.getByTestId('duel-result-animation');
    this.resultText = page.getByTestId('duel-result');
    this.balanceAfterDuel = page.getByTestId('usdc-balance');
  }

  async selectGame(game: string): Promise<void> {
    await this.gameSelector.click();
    await this.page.getByRole('option', { name: game }).click();
  }

  async selectTier(tier: string): Promise<void> {
    await this.tierSelector.click();
    await this.page.getByRole('option', { name: tier }).click();
  }

  async joinQueue(): Promise<void> {
    await this.joinQueueButton.click();
    await expect(this.matchmakingSpinner).toBeVisible();
  }

  async waitForMatch(): Promise<void> {
    // Matchmaking can take a few seconds — both players must be in queue
    await expect(this.matchmakingSpinner).toBeHidden({ timeout: 15_000 });
    await expect(this.page.getByText(/oponente encontrado/i)).toBeVisible();
  }

  async waitForResult(): Promise<void> {
    // VRF callback + animation can take 6-12s on testnet, 2-4s with mock
    await expect(this.resultAnimation).toBeVisible({ timeout: 20_000 });
    await expect(this.resultText).toBeVisible({ timeout: 10_000 });
  }

  async getResult(): Promise<string> {
    return (await this.resultText.textContent()) ?? '';
  }
}
```

## VRF Mock Contract — Full Solidity

```solidity
// contracts/test/MockVRFCoordinator.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IVRFConsumer {
    function _fulfillRandomSeed(bytes32 reqId, uint256 randomSeed) external;
}

/// @title MockVRFCoordinator
/// @notice Deterministic VRF for E2E test environments.
///         Immediately fulfills with keccak256(reqId, seed) — no waiting.
contract MockVRFCoordinator {
    uint256 public deterministicSeed;
    uint256 public lastRequestBlock;
    bytes32 public lastRequestId;
    address public lastConsumer;

    event RandomnessRequested(bytes32 indexed reqHash, address indexed consumer);
    event RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed);

    constructor(uint256 _seed) {
        deterministicSeed = _seed;
    }

    /// @notice Called by the Vault/Resolver when requesting randomness
    function requestRandomSeed(
        address callbackContract,
        uint256 /* callbackGas */
    ) external payable returns (bytes32 reqHash) {
        reqHash = keccak256(abi.encodePacked(block.number, msg.sender, deterministicSeed));
        lastRequestId = reqHash;
        lastRequestBlock = block.number;
        lastConsumer = callbackContract;

        emit RandomnessRequested(reqHash, callbackContract);

        // Immediate fulfillment — no delay
        uint256 randomSeed = uint256(keccak256(abi.encodePacked(reqHash, deterministicSeed)));
        IVRFConsumer(callbackContract)._fulfillRandomSeed(reqHash, randomSeed);

        emit RandomnessFulfilled(reqHash, randomSeed);
        return reqHash;
    }

    /// @notice Update seed for different test scenarios
    function setSeed(uint256 _seed) external {
        deterministicSeed = _seed;
    }
}
```

## WebSocket Test Helpers — Extended

```typescript
import type { BrowserContext, Page } from '@playwright/test';
// apps/web/e2e-integration/fixtures/ws-interceptor.ts  (the real fixture — NOT e2e/helpers). Type/shape kept identical to the fixture's WsMessage export.
// Trace WS frames at the BROWSER level via CDP into a Node-side buffer.
// WHY NOT a window.WebSocket wrapper: it only records sockets created in the
// observed document's realm. When wagmi reconnects after an on-chain write,
// the live socket belongs to a page the spec never observes, and the dump
// silently omits the frame the worker provably received (5 + 11
// instrumented runs, PR #1775).
//
// Child targets: the browser-level tracer (startBrowserLevelWsTracing) can
// SEE them via Target.setAutoAttach({flatten:true}), but Playwright's CDPSession.send(method, params?, options?)
// has NO sessionId parameter (playwright-core/types.d.ts), so a child's
// Network domain cannot be enabled from the parent session. Child coverage
// stays best-effort; per-page attach is the authoritative layer. CDP is
// Chromium-only.

// Mirrors the real fixture's WsMessage (apps/web/e2e-integration/fixtures/
// ws-interceptor.ts). parseFrame below is the fixture's own parser (1 arg,
// returns {type,payload}|null) inlined so the snippet is self-contained.
declare global {
  interface Window {
    __wsMessages?: WsMessage[];
  }
}

// Named as the real fixture exports it.
export type WsMessage = {
  direction: 'sent' | 'received';
  type: string | null;
  payload: unknown;
  timestamp: number;
};

/** Fixture's parser: one string arg, type/payload or null (non-JSON frames). */
function parseFrame(payload: string): { type: string | null; payload: unknown } | null {
  try {
    const parsed = JSON.parse(payload) as unknown;
    const hasType = typeof parsed === 'object' && parsed !== null && 'type' in parsed;
    return { type: hasType ? String((parsed as { type: unknown }).type) : null, payload: parsed };
  } catch {
    return { type: null, payload: { raw: payload.slice(0, 500) } };
  }
}

// Node-side buffer per context — the authoritative frame history.
const buffers = new WeakMap<BrowserContext, WsMessage[]>();
const appSockets = new WeakMap<BrowserContext, Set<string>>();

/** Call once per context, BEFORE the pages navigate. */
export async function interceptWebSocket(context: BrowserContext): Promise<void> {
  buffers.set(context, []);
  appSockets.set(context, new Set());
  // Legacy page reads (window.__wsMessages) get [] instead of undefined;
  // the stub carries NO frames — getWsMessages(context) is the only source.
  await context.addInitScript(() => {
    if (!window.__wsMessages) window.__wsMessages = [];
  });
  for (const page of context.pages()) await attachToPage(context, page).catch(() => {});
  context.on('page', (page) => void attachToPage(context, page).catch(() => {}));
}

async function attachToPage(context: BrowserContext, page: Page): Promise<void> {
  const buffer = buffers.get(context) ?? [];
  const client = await context.newCDPSession(page);
  await client.send('Network.enable');
  // Gate by requestId (Network.webSocketCreated): frames fan in from ALL
  // sockets (RPC eth_subscribe too) — filtering by type field alone would
  // record noise. The real fixture tracks appSockets this way.
  client.on('Network.webSocketCreated', (p: { requestId: string }) => {
    appSockets.add(p.requestId);
  });
  const mirror =
    (direction: 'sent' | 'received') =>
    (params: { requestId: string; response?: { payloadData?: string }; timestamp: number }) => {
      if (!appSockets.has(params.requestId)) return;
      const data = params.response?.payloadData;
      if (!data) return;
      const parsed = parseFrame(data);
      buffer.push({ direction, type: parsed?.type ?? null, payload: parsed?.payload, timestamp: params.timestamp * 1000 });
    };
  client.on('Network.webSocketFrameSent', mirror('sent'));
  client.on('Network.webSocketFrameReceived', mirror('received'));
}

/** Authoritative read — never page.evaluate(() => window.__wsMessages). */
export function getWsMessages(context: BrowserContext): WsMessage[] {
  return buffers.get(context) ?? [];
}

/** Node-side poll with timeout (no page.waitForTimeout in a Node loop). */
export async function waitForWsMessage(
  context: BrowserContext,
  predicate: (m: WsMessage) => boolean,
  timeoutMs = 15_000,
): Promise<WsMessage> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const hit = getWsMessages(context).find(predicate);
    if (hit) return hit;
    if (Date.now() >= deadline) throw new Error(`WS message not observed within ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// Doc-side helper (assertDuelWSProtocol is NOT an export of the real
// fixture — the specs inline their assertions). Real wire types
// (packages/shared/src/types/message-server.ts + ws schemas):
// sent 'queue:join', received 'match:found', received 'duel:resolving'/'duel:resolved'.
// There is no vrf_result message on the wire — the VRF callback is a worker/
// contract event, not a WS push.
export async function assertDuelWSProtocol(
  messages: WsMessage[],
): Promise<{ joinQueue: WsMessage; matchFound: WsMessage; duelResolved: WsMessage }> {
  const joinQueue = messages.find((m) => m.direction === 'sent' && m.type === 'queue:join');
  const matchFound = messages.find((m) => m.direction === 'received' && m.type === 'match:found');
  const duelResolved = messages.find(
    (m) => m.direction === 'received' && m.type === 'duel:resolved',
  );

  if (!joinQueue) throw new Error('Missing queue:join WS message');
  if (!matchFound) throw new Error('Missing match:found WS message');
  if (!duelResolved) throw new Error('Missing duel:resolved WS message');

  // Verify chronological order
  if (matchFound.timestamp < joinQueue.timestamp) throw new Error('match:found before queue:join');
  if (duelResolved.timestamp < matchFound.timestamp) throw new Error('duel:resolved before match:found');

  return { joinQueue, matchFound, duelResolved };
}
```

## Environment Setup for E2E Test Mode

```typescript
// apps/web/e2e/env.ts
export const E2E_CONFIG = {
  // Use mock VRF contract address deployed on Saigon for E2E
  VRF_ADDRESS: process.env.E2E_VRF_ADDRESS || '0x...mock-vrf-on-saigon...',
  // Pre-funded test wallets (deterministic from hardhat node)
  PLAYER_A_KEY: process.env.E2E_PLAYER_A_KEY || '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  PLAYER_B_KEY: process.env.E2E_PLAYER_B_KEY || '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  // Test USDC amounts
  DEPOSIT_AMOUNT: '10.00',
  DUEL_TIER: '1 USDC',
  GAME: 'Cara o cruz',
  // Timeouts
  VRF_TIMEOUT: 20_000,      // 20s — generous for testnet
  MATCHING_TIMEOUT: 15_000,  // 15s — both players must join
  TX_TIMEOUT: 30_000,        // 30s — on-chain tx confirmation
} as const;
```

## Troubleshooting Common Failures

| Symptom | Cause | Fix |
|---------|-------|-----|
| "Wallet not connected" after fixture setup | Tanto Widget popup blocked by Playwright | Use `context.grantPermissions(['clipboard-read'])` and mock the wallet provider |
| VRF timeout in E2E | Real VRF coordinator used instead of mock | Verify `E2E_VRF_ADDRESS` env var points to MockVRFCoordinator |
| Matchmaking never completes | Players joined different game/tier | Assert both use identical `E2E_CONFIG.GAME` and `E2E_CONFIG.DUEL_TIER` |
| Balance assertion fails with rounding | USDC 6 decimals vs display rounding | Use `toContainText` with regex: `expect(balance).toMatch(/9\.\d{2}/)` |
| WS interceptor misses messages | frames live in the Node-side CDP buffer, not the page | `interceptWebSocket(context)` in the fixture, before any navigation; read via `getWsMessages(context)` |
| Animation never appears | CSS animation disabled in test mode | Don't set `prefers-reduced-motion` in test context for duel result tests |
| Flaky on CI, works locally | Timing differences in headless mode | Increase VRF_TIMEOUT, use `expect().toBeVisible({ timeout })` not `waitForTimeout` |
