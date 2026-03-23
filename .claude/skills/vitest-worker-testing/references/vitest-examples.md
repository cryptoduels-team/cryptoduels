# Vitest Worker Testing — Full Examples

Concrete implementations extracted from SKILL.md. Load this when writing actual test code.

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

## WebSocket (ws) Testing

Real `ws.Server` on random port per test — do NOT mock the `ws` module globally.

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { createServer } from 'http';

let wss: WebSocketServer;
let port: number;

beforeEach(async () => {
  const httpServer = createServer();
  wss = new WebSocketServer({ server: httpServer });
  await new Promise<void>((res) => httpServer.listen(0, () => res()));
  port = (httpServer.address() as { port: number }).port;
});

afterEach(async () => {
  await new Promise<void>((res, rej) => wss.close((e) => (e ? rej(e) : res())));
});

it('broadcasts to all connected clients', async () => {
  const received: string[] = [];

  const [c1, c2] = await Promise.all([
    connectClient(port),
    connectClient(port),
  ]);

  c1.on('message', (d) => received.push(d.toString()));
  c2.on('message', (d) => received.push(d.toString()));

  await vi.waitFor(() => expect(wss.clients.size).toBe(2));

  wss.clients.forEach((ws) => ws.send(JSON.stringify({ type: 'PING' })));

  await vi.waitFor(() => expect(received).toHaveLength(2));
  expect(JSON.parse(received[0])).toMatchObject({ type: 'PING' });
});

function connectClient(port: number): Promise<WebSocket> {
  return new Promise((res) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    ws.on('open', () => res(ws));
  });
}
```

### Mock close and error events

```typescript
it('cleans up player state on ws close', async () => {
  const client = await connectClient(port);
  const address = '0xPlayer';

  await simulateAuth(wss, client, address);
  expect(matchmaker.isInQueue(address)).toBe(true);

  client.close();
  await vi.waitFor(() => expect(matchmaker.isInQueue(address)).toBe(false));
});
```

---

## Fake Timers — Heartbeat, Queues, Backoff

```typescript
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();       // ALWAYS restore — fake timers leak into other tests
  });

  it('sends ping every 30s and closes on pong timeout', async () => {
    const ws = createMockWsSocket();
    const hb = new HeartbeatManager(ws, { interval: 30_000, timeout: 5_000 });
    hb.start();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(ws.ping).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(ws.terminate).toHaveBeenCalledOnce();
  });

  it('does not close if pong received', async () => {
    const ws = createMockWsSocket();
    const hb = new HeartbeatManager(ws, { interval: 30_000, timeout: 5_000 });
    hb.start();

    await vi.advanceTimersByTimeAsync(30_000);
    hb.onPong();

    await vi.advanceTimersByTimeAsync(5_000);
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
