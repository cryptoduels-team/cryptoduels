# Full Duel Lifecycle E2E — Detailed Reference

> Companion to `SKILL.md § Full Duel Lifecycle E2E Test`. Contains extended code examples, page objects, and troubleshooting.

## Complete Page Objects

### WalletPage — Wallet Connection + USDC Deposit

```typescript
// tests/e2e/pages/WalletPage.ts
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
// tests/e2e/pages/DuelPage.ts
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
// tests/e2e/helpers/ws-interceptor.ts
import type { Page } from '@playwright/test';

export interface WSMessage {
  direction: 'sent' | 'received';
  data: string;
  timestamp: number;
}

/**
 * Intercepts WebSocket messages on the page by injecting a hook into
 * the native WebSocket constructor. Call BEFORE the page connects.
 *
 * CRÍTICO (engram #1696): el constructor envuelto DEBE copiar los campos
 * estáticos CONNECTING/OPEN/CLOSING/CLOSED del WebSocket nativo. Son
 * campos ESTÁTICOS de la clase, NO del prototipo. Sin la copia,
 * `useWebSocket.connect()` lee `WebSocket.OPEN === undefined`, la
 * comparación `readyState === undefined` evalúa a true, el guard
 * "already open" dispara, y la conexión WS NUNCA se abre en el browser
 * de integración. Sintoma: spec 03 se queda en "Conectando al servidor…".
 *
 *   (Wrapped as any).CONNECTING = NativeWebSocket.CONNECTING;
 *   (Wrapped as any).OPEN       = NativeWebSocket.OPEN;
 *   (Wrapped as any).CLOSING    = NativeWebSocket.CLOSING;
 *   (Wrapped as any).CLOSED     = NativeWebSocket.CLOSED;
 *   window.WebSocket = Wrapped;
 */
export async function interceptWebSocket(page: Page): Promise<{
  messages: () => Promise<WSMessage[]>;
  sent: () => Promise<WSMessage[]>;
  received: () => Promise<WSMessage[]>;
  waitForMessage: (predicate: (msg: WSMessage) => boolean, timeout?: number) => Promise<WSMessage>;
  clear: () => Promise<void>;
}> {
  // Inject WS interceptor before any scripts run
  await page.addInitScript(() => {
    const _messages: Array<{ direction: string; data: string; timestamp: number }> = [];
    (window as any).__wsMessages = _messages;

    const OriginalWS = window.WebSocket;
    (window as any).WebSocket = function (url: string, protocols?: string | string[]) {
      const ws = new OriginalWS(url, protocols);

      const origSend = ws.send.bind(ws);
      ws.send = (data: string | ArrayBuffer | Blob) => {
        _messages.push({ direction: 'sent', data: String(data), timestamp: Date.now() });
        return origSend(data);
      };

      ws.addEventListener('message', (event) => {
        _messages.push({ direction: 'received', data: String(event.data), timestamp: Date.now() });
      });

      return ws;
    } as any;
    Object.assign((window as any).WebSocket, OriginalWS);
  });

  return {
    messages: () => page.evaluate(() => (window as any).__wsMessages as WSMessage[]),
    sent: () => page.evaluate(() =>
      ((window as any).__wsMessages as WSMessage[]).filter((m) => m.direction === 'sent'),
    ),
    received: () => page.evaluate(() =>
      ((window as any).__wsMessages as WSMessage[]).filter((m) => m.direction === 'received'),
    ),
    waitForMessage: async (predicate, timeout = 10_000) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const msgs: WSMessage[] = await page.evaluate(() => (window as any).__wsMessages);
        const found = msgs.find(predicate);
        if (found) return found;
        await page.waitForTimeout(100); // poll interval
      }
      throw new Error(`WS message not found within ${timeout}ms`);
    },
    clear: () => page.evaluate(() => { (window as any).__wsMessages.length = 0; }),
  };
}

/**
 * Assert that the WS protocol follows the expected sequence for a duel.
 */
export async function assertDuelWSProtocol(
  messages: WSMessage[],
): Promise<{ joinQueue: WSMessage; matched: WSMessage; vrfResult: WSMessage; duelResolved: WSMessage }> {
  const joinQueue = messages.find(
    (m) => m.direction === 'sent' && JSON.parse(m.data).type === 'join_queue',
  );
  const matched = messages.find(
    (m) => m.direction === 'received' && JSON.parse(m.data).type === 'matched',
  );
  const vrfResult = messages.find(
    (m) => m.direction === 'received' && JSON.parse(m.data).type === 'vrf_result',
  );
  const duelResolved = messages.find(
    (m) => m.direction === 'received' && JSON.parse(m.data).type === 'duel_resolved',
  );

  if (!joinQueue) throw new Error('Missing join_queue WS message');
  if (!matched) throw new Error('Missing matched WS message');
  if (!vrfResult) throw new Error('Missing vrf_result WS message');
  if (!duelResolved) throw new Error('Missing duel_resolved WS message');

  // Verify chronological order
  if (matched.timestamp < joinQueue.timestamp) throw new Error('matched before join_queue');
  if (vrfResult.timestamp < matched.timestamp) throw new Error('vrf_result before matched');
  if (duelResolved.timestamp < vrfResult.timestamp) throw new Error('duel_resolved before vrf_result');

  return { joinQueue, matched, vrfResult, duelResolved };
}
```

## Environment Setup for E2E Test Mode

```typescript
// tests/e2e/env.ts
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
| WS interceptor misses messages | `addInitScript` called after page load | Call `interceptWebSocket(page)` BEFORE `page.goto()` |
| Animation never appears | CSS animation disabled in test mode | Don't set `prefers-reduced-motion` in test context for duel result tests |
| Flaky on CI, works locally | Timing differences in headless mode | Increase VRF_TIMEOUT, use `expect().toBeVisible({ timeout })` not `waitForTimeout` |
