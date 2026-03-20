---
name: vitest-worker-testing
description: >-
  Vitest 4.1+ testing patterns for CryptoDuels Node.js backend worker.
  Covers vitest.config.ts with pool:forks for isolated processes, viem mocking
  (walletClient, publicClient, watchContractEvent, simulateContract),
  ws library mocking (Server, client, broadcast, close/error events),
  fake timers for heartbeat/queue/reconnect, BigInt assertions, duel state
  fixtures, async leak detection, and error scenario testing.
  Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
  pool:forks, BigInt assertions, duel fixture, heartbeat test.
trigger: "cuando se escriben o depuran tests del worker Node.js con Vitest"
scope: backend
auto_invoke:
  - "Writing or debugging worker tests with Vitest"
  - "Mocking viem clients or contract interactions in tests"
  - "Mocking ws WebSocket server or connections in tests"
  - "Testing heartbeat, queue timeouts, or reconnect with fake timers"
  - "Writing duel lifecycle or matchmaking tests"
  - "Detecting async leaks or unclosed handles in tests"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "apps/worker/**/*.test.ts"
    - "apps/worker/**/*.spec.ts"
    - "apps/worker/**/vitest.config.*"
    - "apps/worker/**/test/**"
  bashPattern:
    - "vitest"
    - "npx vitest"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/vitest-examples.md` — load only when writing concrete test implementations.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Vitest Worker Testing — CryptoDuels

## 1. Why Vitest over Jest/Mocha

| Criterion | Vitest 4.1+ | Jest | Mocha |
|---|---|---|---|
| Native ESM | Yes | Transform required | Needs `--experimental-vm-modules` |
| viem compatibility | Native (ESM) | Often breaks | Needs workarounds |
| Speed | Fastest | Slower cold start | Comparable |
| `pool: 'forks'` isolation | Built-in | `--runInBand` workaround | N/A |
| TypeScript | Native | `ts-jest` needed | `tsx` / `ts-node` |

The CryptoDuels worker uses ESM (`"type": "module"` in package.json). Vitest handles this natively.

## 2. vitest.config.ts — Canonical Config

```typescript
// apps/worker/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',          // NEVER 'jsdom' — server-side only
    pool: 'forks',                // Isolated processes — prevents cross-test WS/Redis leaks
    globals: false,               // Explicit imports only: import { describe, it, expect } from 'vitest'
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',             // Fastest; Istanbul alternative if decorators needed
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/types/**'],
    },
    testTimeout: 10_000,          // 10s — allows for async WS + Redis ops
    hookTimeout: 15_000,
  },
});
```

**`pool: 'forks'` is mandatory** — the `ws` Server binds to ports. Without process isolation,
parallel test files share the same Node.js event loop and `ws` instances bleed between files.

Run commands:
```bash
npx vitest --pool=forks              # Default: watch mode
npx vitest run                       # CI: single pass, no watch
npx vitest --reporter=agent          # AI-friendly output (reduced noise)
npx vitest run --coverage            # With coverage report
```

## 3. viem Mocking

viem clients are pure objects — mock them with `vi.fn()` factories, not `vi.mock('viem')`.
Mocking the entire module breaks tree-shaking and type inference.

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

**watchContractEvent** — simulate incoming events:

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

  // Simulate the contract emitting an event
  capturedCallback!([{ args: { player: '0xPlayer', amount: 50_000_000n } }]);

  expect(listener.getBalance('0xPlayer')).toBe(50_000_000n);
});
```

**simulateContract** — test revert paths:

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

## 4. WebSocket (ws) Mocking

Do NOT mock the `ws` module globally. Instantiate a real `ws.Server` on a random port per test
and close it in `afterEach`. This tests actual WS framing without network overhead.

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

  // Connect two clients
  const [c1, c2] = await Promise.all([
    connectClient(port),
    connectClient(port),
  ]);

  c1.on('message', (d) => received.push(d.toString()));
  c2.on('message', (d) => received.push(d.toString()));

  // Wait for server to register both
  await vi.waitFor(() => expect(wss.clients.size).toBe(2));

  // Trigger broadcast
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

**Mock close and error events**:

```typescript
it('cleans up player state on ws close', async () => {
  const client = await connectClient(port);
  const address = '0xPlayer';

  // Simulate authenticated session
  await simulateAuth(wss, client, address);
  expect(matchmaker.isInQueue(address)).toBe(true);

  client.close();
  await vi.waitFor(() => expect(matchmaker.isInQueue(address)).toBe(false));
});
```

## 5. Fake Timers — Heartbeat, Queues, Backoff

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

    // Advance 30s — ping should fire
    await vi.advanceTimersByTimeAsync(30_000);
    expect(ws.ping).toHaveBeenCalledOnce();

    // Don't send pong — advance timeout window
    await vi.advanceTimersByTimeAsync(5_000);
    expect(ws.terminate).toHaveBeenCalledOnce();
  });

  it('does not close if pong received', async () => {
    const ws = createMockWsSocket();
    const hb = new HeartbeatManager(ws, { interval: 30_000, timeout: 5_000 });
    hb.start();

    await vi.advanceTimersByTimeAsync(30_000);
    hb.onPong(); // simulate pong received

    await vi.advanceTimersByTimeAsync(5_000);
    expect(ws.terminate).not.toHaveBeenCalled();
  });
});
```

**Queue timeout** (matchmaking tier expires after 60s):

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

**`vi.advanceTimersByTimeAsync`** (Vitest 4.x): preferred over `vi.advanceTimersByTime` when
the code under test awaits resolved promises within the timer callback.

## 6. BigInt Assertions

viem returns `BigInt` for all uint256/uint128 values. Standard `expect(x).toBe(50000000)` fails
because `50000000 !== 50000000n`.

```typescript
// Correct patterns
expect(balance).toBe(50_000_000n);                          // literal BigInt
expect(balance).toEqual(BigInt('50000000'));                 // from string
expect(balance > 0n).toBe(true);                            // comparison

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

// Usage
expect(result.amount).toBeBigInt(50_000_000n);
```

**JSON serialization edge case**: BigInt cannot be serialized with `JSON.stringify` by default.
If testing WS message serialization:

```typescript
// Test that the worker serializes BigInt to string before sending
const message = JSON.parse(capturedMessage);
expect(typeof message.amount).toBe('string');
expect(message.amount).toBe('50000000');
```

## 7. Duel State Fixtures

Factory functions prevent repetitive setup and make intent clear:

```typescript
// test/fixtures/duels.ts
import type { Duel } from '../../src/duels/types.js';

export function pendingDuel(overrides: Partial<Duel> = {}): Duel {
  return {
    id: 'duel-001',
    player1: '0xAlice',
    player2: '0xBob',
    entryAmount: 50_000_000n,   // 50 USDC (6 decimals)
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

// Player fixture
export function playerFixture(address = '0xAlice', overrides = {}) {
  return { address, balance: 100_000_000n, inDuel: false, ...overrides };
}
```

## 8. Async Leak Detection

The worker opens Redis connections, WS servers, and interval timers. Tests must clean up:

```typescript
// test/setup.ts — global setup
import { afterAll, afterEach } from 'vitest';

afterEach(async () => {
  vi.useRealTimers();          // Always restore timers
  vi.clearAllMocks();
  vi.clearAllTimers();
});

afterAll(async () => {
  // If using a shared Redis client in tests:
  await redisClient.quit();
  // If using a shared WS server:
  await closeWsServer(wss);
});
```

**Detect open handles** — Vitest does not have `--detectOpenHandles` like Jest, but `pool: 'forks'`
ensures each test file runs in an isolated process. If a test file hangs on `vitest run`, the
culprit is an unclosed handle in that file. Strategy:

1. Add `afterAll` cleanup for every resource opened in `beforeAll`.
2. Use `AbortController` patterns in production code so tests can cancel cleanly:

```typescript
const ac = new AbortController();
startHeartbeat(ws, { signal: ac.signal });
// in afterEach:
ac.abort();
```

## 9. Test Tags and Filtering

```typescript
import { describe, it } from 'vitest';

// Tag individual tests
it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
it('creates duel on-chain', { tag: ['integration'] }, async () => { /* ... */ });

// Tag a describe block
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => {
  it('enqueues player', /* ... */);
  it('dequeues pair', /* ... */);
});
```

Run by tag:
```bash
npx vitest run --reporter=agent               # AI-friendly output
npx vitest run -t "unit"                      # filter by test name pattern
npx vitest run apps/worker/src/matchmaking    # filter by path
```

`describe.concurrent` runs tests in a block in parallel — safe for stateless unit tests but
**never** for tests that share a real WS server or Redis connection.

## 10. Testing Error Scenarios

```typescript
// Custom error classes
it('throws PlayerNotFoundError when player has no session', async () => {
  const handler = new DuelHandler(redisStub, publicClient, walletClient);
  await expect(handler.joinDuel('0xUnknown', { tier: 50 }))
    .rejects.toThrow(PlayerNotFoundError);
});

// Smart contract revert (ContractFunctionExecutionError from viem)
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

## 11. Test Template — Complete Example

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

    await vi.advanceTimersByTimeAsync(500); // one tick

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
    expect(callArgs.args[2]).toBe(50_000_000n); // 50 USDC, 6 decimals
  });
});
```

## 12. Common Pitfalls

| Pitfall | Symptom | Fix |
|---|---|---|
| `pool: 'threads'` (default) | WS server port conflicts between parallel files | Use `pool: 'forks'` |
| `vi.mock('viem')` entire module | Type errors, ESM resolution failures | Mock client objects directly with `vi.fn()` |
| Forgot `vi.useRealTimers()` | Fake timers leak, subsequent tests timeout | `afterEach(() => vi.useRealTimers())` always |
| `expect(x).toBe(50000000)` | Fails — BigInt !== Number | `expect(x).toBe(50_000_000n)` |
| Real WS server not closed | Test hangs, `vitest run` never exits | `afterEach: wss.close(cb)` wrapped in Promise |
| `JSON.stringify(BigInt)` | `TypeError: Do not know how to serialize a BigInt` | Serialize to string before sending |
| `vi.advanceTimersByTime` | Promise-based timer callbacks not resolved | Use `vi.advanceTimersByTimeAsync` (Vitest 4+) |
| Shared Redis client across `forks` | Race conditions, stale data | Create fresh client per test file; quit in `afterAll` |
| `describe.concurrent` with shared WS | Parallel tests write to same server state | Only use `describe.concurrent` for stateless units |
| Missing `afterAll(engine.stop)` | Interval keeps firing after test ends, logs noise | Always stop engines/intervals in `afterAll` |
| `globals: true` in config | Implicit globals hide import errors | Use `globals: false`, import explicitly |

## 13. Reference Map

| Topic | Reference |
|---|---|
| General test best practices | `.claude/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.claude/skills/solidity-testing` |
| WebSocket protocol spec | `.claude/skills/ws-protocol` |
| Testing concurrent operations | `.claude/skills/concurrency-patterns` |
| Matchmaking logic under test | `.claude/skills/matchmaking-engine` (if available) |
| Vitest docs | https://vitest.dev/config/ |
| viem test utilities | https://viem.sh/docs/utilities/getContract |
| ws library API | https://github.com/websockets/ws |
