# Vitest Worker Testing — Full Examples

Concrete implementations extracted from SKILL.md. Load this when writing actual test code.

## `viteModuleRunner: false` — Native Node.js Execution (Vitest 4.1 experimental)

```typescript
// apps/worker/vitest.config.ts — habilitar solo si el worker no usa aliases/plugins Vite
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    pool: 'forks',               // REQUIRED — viteModuleRunner:false solo funciona con forks/threads
    globals: false,
    setupFiles: ['./test/setup.ts'],
    coverage: { provider: 'v8', reporter: ['text', 'lcov'], include: ['src/**/*.ts'] },
    testTimeout: 10_000,
    hookTimeout: 15_000,
    detectAsyncLeaks: true,
    experimental: {
      viteModuleRunner: false,   // nativo Node.js: sin sandbox Vite, más rápido
    },
  },
});
```

**Setup condicional de containers con `matchesTags` (Vitest 4.1.1+)**:

```typescript
// vitest.global-setup.ts — solo arranca el container Redis si hay tests de integración en el filter
import { matchesTags } from 'vitest/node';
import { RedisContainer } from '@testcontainers/redis';

export default async function ({ provide }: { provide: (key: string, value: unknown) => void }) {
  if (!matchesTags(['integration'])) return; // skip costoso container si no aplica
  const container = await new RedisContainer().start();
  provide('redisUrl', container.getConnectionUrl());
  return async () => container.stop();
}
```

---

## viem Mock Factories

```typescript
import { vi } from 'vitest';
import type { PublicClient, WalletClient, Hash, TransactionReceipt } from 'viem';

// PublicClient mock factory
export function createMockPublicClient(overrides: Partial<PublicClient> = {}): PublicClient {
  return {
    readContract: vi.fn().mockResolvedValue(0n),
    simulateContract: vi.fn().mockResolvedValue({ request: {}, result: undefined }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success',
      transactionHash: '0xabc' as Hash,
      blockNumber: 100n,
    } satisfies Partial<TransactionReceipt>),
    watchContractEvent: vi.fn().mockReturnValue(() => {}), // returns unwatch fn
    getBalance: vi.fn().mockResolvedValue(1_000_000n),
    ...overrides,
  } as unknown as PublicClient;
}

// WalletClient mock factory
export function createMockWalletClient(overrides: Partial<WalletClient> = {}): WalletClient {
  return {
    writeContract: vi.fn().mockResolvedValue('0xdeadbeef' as Hash),
    sendTransaction: vi.fn().mockResolvedValue('0xdeadbeef' as Hash),
    signMessage: vi.fn().mockResolvedValue('0xsig'),
    account: { address: '0xOperator' as `0x${string}` },
    ...overrides,
  } as unknown as WalletClient;
}
```

### watchContractEvent — simulate incoming events

```typescript
it('processes Deposited event', async () => {
  let capturedCallback: ((log: unknown) => void) | undefined;

  const publicClient = createMockPublicClient({
    watchContractEvent: vi.fn().mockImplementation(({ onLogs }) => {
      capturedCallback = onLogs;
      return () => {}; // unwatch
    }),
  });

  const listener = new VaultEventListener(publicClient, vaultAddress);
  listener.start();

  capturedCallback!([{ args: { player: '0xPlayer', amount: 50_000_000n } }]);

  expect(listener.getBalance('0xPlayer')).toBe(50_000_000n);
});
```

### simulateContract — test revert paths

```typescript
it('rejects if simulateContract reverts', async () => {
  const publicClient = createMockPublicClient({
    simulateContract: vi.fn().mockRejectedValue(
      new Error('ContractFunctionExecutionError: InsufficientBalance()')
    ),
  });

  await expect(sendCreateDuel(publicClient, walletClient, duel)).rejects.toThrow('InsufficientBalance');
});
```

---

## WebSocket (ws) Testing — Shared Harness (canónico)

Usar el shared harness (`apps/worker/src/__tests__/factories/ws-test-harness.ts`), NO `new WebSocketServer(...)` inline.

### Upgrade handler tests (origin, IP limit, nonce)

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  bootWsHarness, openClient, captureUpgradeOutcome, readFirstMessage,
  ALLOWED_ORIGIN, type WsHarness,
} from '../../__tests__/factories/ws-test-harness.js';

describe('WsServer upgrade', () => {
  let harness: WsHarness;

  beforeEach(async () => { harness = await bootWsHarness(); });
  afterEach(async () => { await harness.close(); });

  it('dispatches nonce on connect', async () => {
    const client = new WebSocket(`ws://127.0.0.1:${harness.port}`, { origin: ALLOWED_ORIGIN });
    // Register listener BEFORE awaiting open — nonce frame can arrive first
    const [, nonce] = await Promise.all([
      new Promise<void>((res) => client.once('open', () => res())),
      readFirstMessage<{ type: string; nonce: string }>(client),
    ]);
    expect(nonce.type).toBe('NONCE');
    expect(typeof nonce.nonce).toBe('string');
    client.close();
  });

  it('rejects connection from unknown origin', async () => {
    const client = new WebSocket(`ws://127.0.0.1:${harness.port}`, { origin: 'http://evil.example' });
    const { statusCode } = await captureUpgradeOutcome(client);
    expect(statusCode).toBe(403);
  });
});
```

### Close handler tests (session cleanup, queue cleanup)

```typescript
import {
  bootWsHarness, connectAndAuth, closeAndAwaitServerSide, type WsHarness,
} from '../../__tests__/factories/ws-test-harness.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { SessionManager } from '../../ws/sessions.js';

describe('WsServer close handler', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness(); // real SessionManager + MatchmakingQueue by default
  });
  afterEach(async () => { await harness.close(); });

  it('removes player from queue on disconnect', async () => {
    const { client, serverSide } = await connectAndAuth(harness, '0xAlice');
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    matchmaking.addPlayer('0xAlice', { tierId: 1, gameType: 0 });

    // IMPORTANT: closeAndAwaitServerSide — not closeClient — server .then chain needs to flush
    await closeAndAwaitServerSide(client, serverSide);

    expect(matchmaking.isInQueue('0xAlice')).toBe(false);
  });

  it('preserves duel state on session replacement', async () => {
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    const { client: c1, serverSide: ss1 } = await connectAndAuth(harness, '0xAlice');
    const { client: c2, serverSide: ss2 } = await connectAndAuth(harness, '0xBob');

    matchmaking.addPlayer('0xAlice', { tierId: 1, gameType: 0 });
    matchmaking.addPlayer('0xBob', { tierId: 1, gameType: 0 });
    matchmaking.tryMatch(1);
    expect(matchmaking.isInDuel('0xAlice')).toBe(true);

    // Session replacement: reconnect 0xAlice
    const { client: c3 } = await connectAndAuth(harness, '0xAlice');

    // Old socket close — close handler guard skips cleanup because ss1 !== sessions.get('0xAlice')
    await closeAndAwaitServerSide(c1, ss1);
    expect(matchmaking.isInDuel('0xAlice')).toBe(true); // preserved

    // Cleanup remaining
    await closeAndAwaitServerSide(c2, ss2);
    await closeAndAwaitServerSide(c3, c3 as never);
  });
});
```

---

## Fake Timers — Heartbeat, Queues, Backoff

### Sync vs. async: cuándo usar qué

```typescript
// SYNC — correcto para callbacks síncronos (heartbeat ping/terminate, token bucket refill)
// El worker lo usa así en heartbeat.test.ts y rate-limiter.test.ts — es correcto.
vi.advanceTimersByTime(30_000);
expect(ws.ping).toHaveBeenCalledOnce();

// ASYNC — obligatorio cuando el callback del timer llama await (saga tick, redis queue tick)
await vi.advanceTimersByTimeAsync(500); // matchmaking tick que hace await queue.tryMatch()
expect(walletClient.writeContract).toHaveBeenCalledOnce();
```

### `vi.setTimerTickMode('nextTimerAsync')` — unhandled rejections en sagas (Vitest 4.1)

Útil cuando el timer callback hace `await` y puede lanzar. Sin `setTickMode`, el error se convierte en unhandled rejection antes de que `.rejects.toThrow()` pueda capturarlo.

```typescript
import { vi, it, expect, beforeEach, afterEach } from 'vitest';

describe('saga tick que puede fallar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setTimerTickMode('nextTimerAsync'); // auto-avanza timers al resolverse promesas
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('saga lanza si RPC falla', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('RPC down'));
    startSagaTick(rpc, { intervalMs: 1_000 }); // inicia setInterval async

    // Sin setTimerTickMode, el reject aquí generaría unhandled rejection
    await expect(vi.advanceTimersToNextTimerAsync()).rejects.toThrow('RPC down');
  });
});
```

```typescript
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();       // ALWAYS restore — fake timers leak into other tests
  });

  it('sends ping every 30s and closes on pong timeout', () => {
    // Callbacks síncronos — usa sync advance (correcto, no async)
    const ws = createMockWsSocket();
    const hb = new HeartbeatManager(ws, { interval: 30_000, timeout: 5_000 });
    hb.start();

    vi.advanceTimersByTime(30_000);
    expect(ws.ping).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(5_000);
    expect(ws.terminate).toHaveBeenCalledOnce();
  });

  it('does not close if pong received', () => {
    const ws = createMockWsSocket();
    const hb = new HeartbeatManager(ws, { interval: 30_000, timeout: 5_000 });
    hb.start();

    vi.advanceTimersByTime(30_000);
    hb.onPong();

    vi.advanceTimersByTime(5_000);
    expect(ws.terminate).not.toHaveBeenCalled();
  });
});
```

### Queue timeout (matchmaking tier expires after 60s)

```typescript
it('removes player from queue after 60s timeout', async () => {
  vi.useFakeTimers();
  const queue = new MatchmakingQueue();
  queue.enqueue('0xPlayer', { tier: 50, joinedAt: Date.now() });

  await vi.advanceTimersByTimeAsync(60_000);
  expect(queue.size()).toBe(0);
  vi.useRealTimers();
});
```

---

## BigInt Assertions

```typescript
// Correct patterns
expect(balance).toBe(50_000_000n);
expect(balance).toEqual(BigInt('50000000'));
expect(balance > 0n).toBe(true);

// Custom matcher (add to test/setup.ts)
expect.extend({
  toBeBigInt(received: unknown, expected: bigint) {
    const pass = typeof received === 'bigint' && received === expected;
    return {
      pass,
      message: () => `expected ${received} (${typeof received}) to be BigInt ${expected}n`,
    };
  },
});

// JSON serialization edge case
const message = JSON.parse(capturedMessage);
expect(typeof message.amount).toBe('string');
expect(message.amount).toBe('50000000');
```

---

## Duel State Fixtures

```typescript
// test/fixtures/duels.ts
import type { Duel } from '../../src/duels/types.js';

export function pendingDuel(overrides: Partial<Duel> = {}): Duel {
  return {
    id: 'duel-001',
    player1: '0xAlice',
    player2: '0xBob',
    entryAmount: 50_000_000n,
    game: 'coin-flip',
    status: 'PENDING',
    createdAt: Date.now(),
    txHash: null,
    vrfRequestId: null,
    result: null,
    ...overrides,
  };
}

export function activeDuel(overrides: Partial<Duel> = {}): Duel {
  return pendingDuel({
    status: 'ACTIVE',
    txHash: '0xabc123',
    vrfRequestId: '0xvrf001',
    ...overrides,
  });
}

export function resolvedDuel(winner: '0xAlice' | '0xBob', overrides: Partial<Duel> = {}): Duel {
  return activeDuel({
    status: 'RESOLVED',
    result: { winner, seed: 42n, outcome: 'heads' },
    ...overrides,
  });
}

export function cancelledDuel(overrides: Partial<Duel> = {}): Duel {
  return pendingDuel({ status: 'CANCELLED', ...overrides });
}

export function playerFixture(address = '0xAlice', overrides = {}) {
  return { address, balance: 100_000_000n, inDuel: false, ...overrides };
}
```

---

## Async Leak Detection Setup

```typescript
// test/setup.ts — global setup
import { afterAll, afterEach } from 'vitest';

afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.clearAllTimers();
});

afterAll(async () => {
  await redisClient.quit();
  await closeWsServer(wss);
});
```

AbortController pattern for cancellable resources:

```typescript
const ac = new AbortController();
startHeartbeat(ws, { signal: ac.signal });
// in afterEach:
ac.abort();
```

---

## Test Tags and Filtering

```typescript
import { describe, it } from 'vitest';

it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
it('creates duel on-chain', { tag: ['integration'] }, async () => { /* ... */ });

describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => {
  it('enqueues player', /* ... */);
  it('dequeues pair', /* ... */);
});
```

```bash
npx vitest run --reporter=agent
npx vitest run -t "unit"
npx vitest run apps/worker/src/matchmaking
```

---

## Error Scenario Testing

```typescript
// Custom error classes
it('throws PlayerNotFoundError when player has no session', async () => {
  const handler = new DuelHandler(redisStub, publicClient, walletClient);
  await expect(handler.joinDuel('0xUnknown', { tier: 50 }))
    .rejects.toThrow(PlayerNotFoundError);
});

// Smart contract revert
it('handles InsufficientBalance revert gracefully', async () => {
  walletClient.writeContract = vi.fn().mockRejectedValue(
    Object.assign(new Error('ContractFunctionExecutionError'), {
      cause: { data: { errorName: 'InsufficientBalance' } },
    })
  );

  const result = await txSender.send(createDuelParams);
  expect(result.success).toBe(false);
  expect(result.error).toBe('InsufficientBalance');
});

// WS error frame
it('disconnects client on invalid JSON', async () => {
  const client = await connectClient(port);
  client.send('not-valid-json');
  await vi.waitFor(() => expect(client.readyState).toBe(WebSocket.CLOSED));
});

// Timeout scenario
it('cancels duel if VRF callback not received within 5 min', async () => {
  vi.useFakeTimers();
  const duel = activeDuel();
  await duelStore.save(duel);

  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

  const updated = await duelStore.get(duel.id);
  expect(updated?.status).toBe('CANCELLED');
  vi.useRealTimers();
});
```

---

## Complete Test Template — MatchmakingEngine

```typescript
// apps/worker/src/matchmaking/matchmaking-engine.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MatchmakingEngine } from './matchmaking-engine.js';
import { pendingDuel, playerFixture } from '../../test/fixtures/duels.js';
import { createMockPublicClient, createMockWalletClient } from '../../test/mocks/viem.js';

describe('MatchmakingEngine', () => {
  let engine: MatchmakingEngine;
  let publicClient: ReturnType<typeof createMockPublicClient>;
  let walletClient: ReturnType<typeof createMockWalletClient>;

  beforeEach(() => {
    vi.useFakeTimers();
    publicClient = createMockPublicClient();
    walletClient = createMockWalletClient();
    engine = new MatchmakingEngine({ publicClient, walletClient, tickInterval: 500 });
    engine.start();
  });

  afterEach(async () => {
    await engine.stop();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('matches two players in the same tier', async () => {
    engine.enqueue(playerFixture('0xAlice'), { tier: 50 });
    engine.enqueue(playerFixture('0xBob'), { tier: 50 });

    await vi.advanceTimersByTimeAsync(500);

    expect(walletClient.writeContract).toHaveBeenCalledOnce();
    const [, args] = walletClient.writeContract.mock.calls[0];
    expect(args.functionName).toBe('createDuel');
    expect(args.args[0]).toBe('0xAlice');
    expect(args.args[1]).toBe('0xBob');
  });

  it('does not match players in different tiers', async () => {
    engine.enqueue(playerFixture('0xAlice'), { tier: 50 });
    engine.enqueue(playerFixture('0xBob'), { tier: 100 });

    await vi.advanceTimersByTimeAsync(500);

    expect(walletClient.writeContract).not.toHaveBeenCalled();
  });

  it('removes player from queue after timeout', async () => {
    engine.enqueue(playerFixture('0xAlice'), { tier: 50 });
    expect(engine.queueSize(50)).toBe(1);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(engine.queueSize(50)).toBe(0);
  });

  it('BigInt entry amount is preserved in createDuel call', async () => {
    engine.enqueue(playerFixture('0xAlice'), { tier: 50 });
    engine.enqueue(playerFixture('0xBob'), { tier: 50 });

    await vi.advanceTimersByTimeAsync(500);

    const callArgs = walletClient.writeContract.mock.calls[0][1];
    expect(callArgs.args[2]).toBe(50_000_000n);
  });
});
```
