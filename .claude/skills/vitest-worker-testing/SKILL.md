---
name: vitest-worker-testing
description: >-
  Vitest 4.1+ testing patterns for CryptoDuels Node.js backend worker.
  Covers vitest.config.ts with pool:forks for isolated processes, viem mocking
  (walletClient, publicClient, watchContractEvent, simulateContract),
  ws library mocking (Server, client, broadcast, close/error events),
  fake timers for heartbeat/queue/reconnect, BigInt assertions, duel state
  fixtures, async leak detection, error scenario testing, and Redis integration
  testing (ioredis-mock for unit tests, testcontainers for integration tests,
  matchmaking queue pairing, nonce management, rate limiting).
  Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
  pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test,
  ioredis-mock, testcontainers, matchmaking test, nonce test, rate limit test.
trigger: "cuando se escriben o depuran tests del worker Node.js con Vitest"
scope: backend
auto_invoke:
  - "Writing or debugging worker tests with Vitest"
  - "Mocking viem clients or contract interactions in tests"
  - "Mocking ws WebSocket server or connections in tests"
  - "Testing heartbeat, queue timeouts, or reconnect with fake timers"
  - "Writing duel lifecycle or matchmaking tests"
  - "Detecting async leaks or unclosed handles in tests"
  - "Testing Redis-backed matchmaking, nonce management, or rate limiting"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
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
> - `references/vitest-examples.md` — load only when writing concrete test implementations (mock factories, WS server setup, fixture factories, complete test templates).
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. Vitest 4.1 (Mar 2026): Chai-style assertions, disposable `doMock`, exposed matcher types. Vitest 4.0 breaking: `poolOptions` removido (ahora top-level), `VITEST_MAX_WORKERS` reemplaza `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`. V8 coverage ahora usa AST-based analysis (mas preciso que `v8-to-istanbul`). Requiere Vite >= 6.0, Node.js >= 20.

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
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/types/**'],
    },
    testTimeout: 10_000,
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

## 3. viem Mocking — Key Rules

viem clients are pure objects — mock them with `vi.fn()` factories, NOT `vi.mock('viem')`.
Mocking the entire module breaks tree-shaking and type inference.

Pattern:
- `createMockPublicClient(overrides?)` → factory with `readContract`, `simulateContract`, `waitForTransactionReceipt`, `watchContractEvent`, `getBalance` all as `vi.fn()`
- `createMockWalletClient(overrides?)` → factory with `writeContract`, `sendTransaction`, `signMessage` as `vi.fn()`
- For `watchContractEvent`: capture the `onLogs` callback, then call it to simulate events
- For `simulateContract`: `.mockRejectedValue(new Error('...RevertReason()'))` to test revert paths

**See `references/vitest-examples.md` for full factory implementations.**

## 4. WebSocket (ws) Mocking — Key Rules

Do NOT mock the `ws` module globally. Instantiate a real `ws.Server` on a random port per test
and close it in `afterEach`. This tests actual WS framing without network overhead.

Pattern:
- `beforeEach`: `createServer()` → `new WebSocketServer({ server })` → `httpServer.listen(0)` → capture port
- `afterEach`: wrap `wss.close()` in a Promise — NEVER fire-and-forget
- `connectClient(port)`: helper that returns `Promise<WebSocket>` resolving on `open`

**See `references/vitest-examples.md` for complete WS server setup and broadcast tests.**

## 5. Fake Timers — Key Rules

```typescript
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); }); // ALWAYS restore
```

- Use `vi.advanceTimersByTimeAsync(ms)` (Vitest 4+), NOT `vi.advanceTimersByTime(ms)` — the async version resolves promise-based timer callbacks correctly
- Heartbeat: advance 30_000ms → check `ws.ping` called → advance 5_000ms more → check `ws.terminate`
- Queue timeout: advance 60_000ms → check `queue.size() === 0`

**See `references/vitest-examples.md` for HeartbeatManager and MatchmakingQueue test examples.**

## 6. BigInt Assertions

viem returns `BigInt` for all uint256/uint128 values.

```typescript
expect(balance).toBe(50_000_000n);          // literal BigInt
expect(balance).toEqual(BigInt('50000000')); // from string
```

Custom `toBeBigInt` matcher and JSON serialization test patterns: **see `references/vitest-examples.md`.**

## 7. Duel State Fixtures

Use factory functions: `pendingDuel(overrides?)`, `activeDuel(overrides?)`, `resolvedDuel(winner, overrides?)`, `cancelledDuel(overrides?)`, `playerFixture(address?, overrides?)`.

Full implementations in `test/fixtures/duels.ts`: **see `references/vitest-examples.md`.**

## 8. Async Leak Detection

The worker opens WS servers, Redis connections, and interval timers. Tests must clean up:

```typescript
// test/setup.ts
afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.clearAllTimers();
});
```

**`pool: 'forks'`** ensures each test file runs in an isolated process. If a test file hangs on
`vitest run`, the culprit is an unclosed handle in that file. Strategy:
1. `afterAll` cleanup for every resource opened in `beforeAll`
2. Use `AbortController` so tests can cancel production code cleanly

## 9. Test Tags and Filtering

```typescript
it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });
```

`describe.concurrent` is safe ONLY for stateless unit tests — NEVER for tests sharing a real WS server.

## 10. Testing Error Scenarios — Summary

| Scenario | Pattern |
|---|---|
| Custom error type | `.rejects.toThrow(PlayerNotFoundError)` |
| Contract revert | `mockRejectedValue(new Error('ContractFunctionExecutionError...'))` |
| Invalid WS JSON | `client.send('not-valid-json')` → `vi.waitFor(() => CLOSED)` |
| VRF timeout | `vi.useFakeTimers()` → advance 5min → check status === 'CANCELLED' |

**Full implementations: `references/vitest-examples.md`.**

## 11. Common Pitfalls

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

## 12. Redis Integration Testing

The worker uses Redis for matchmaking queues, nonce management, and rate limiting.
Tests need a Redis-like backend — two approaches depending on the test tier.

### Option A: `ioredis-mock` for Unit Tests

API-compatible drop-in for `ioredis`. No external dependency, runs in-process, fast.

```bash
pnpm add -D ioredis-mock
```

```typescript
import Redis from 'ioredis-mock';

function createTestRedis(keyPrefix: string) {
  return new Redis({ keyPrefix }); // isolated namespace per test
}
```

**Limitations**: No real Lua atomicity guarantees, no true concurrency race conditions,
some commands may behave slightly differently (e.g., `WATCH`/`MULTI` edge cases).
Good enough for testing business logic, NOT for verifying race condition fixes.

### Option B: Real Redis via `testcontainers` for Integration Tests

Catches race conditions, Lua script atomicity, and pipeline edge cases that mocks miss.

```bash
pnpm add -D testcontainers @testcontainers/redis
```

```typescript
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';

let container: StartedRedisContainer;
let redis: Redis;

beforeAll(async () => {
  container = await new RedisContainer().start();
  redis = new Redis(container.getConnectionUrl());
}, 30_000); // container startup can take time

afterAll(async () => {
  await redis.quit();
  await container.stop();
});
```

Tag these tests so CI can skip them when Docker is unavailable:
```typescript
describe('matchmaking queue (real Redis)', { tag: ['integration'] }, () => { /* ... */ });
```

### Setup Pattern: Isolated State Per Test

**Critical**: every test gets a unique `keyPrefix` to prevent cross-test contamination.

```typescript
import { randomUUID } from 'node:crypto';

let redis: Redis;
let keyPrefix: string;

beforeEach(() => {
  keyPrefix = `test:${randomUUID().slice(0, 8)}:`;
  redis = createTestRedis(keyPrefix); // or new Redis({ ...baseOpts, keyPrefix })
});

afterEach(async () => {
  // Flush only this test's keys (safe with keyPrefix)
  const keys = await redis.keys(`${keyPrefix}*`);
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
});
```

### Testing Matchmaking Queues

Matchmaking uses a sorted set (or list) where players wait, and a Lua script atomically
extracts a pair when 2+ players are in the same tier queue.

```typescript
it('atomically pairs two players from the queue', async () => {
  const queue = new MatchmakingQueue(redis, { keyPrefix });

  // Two players join the same tier
  await queue.join('player-A', { tier: '5usdc', joinedAt: Date.now() });
  await queue.join('player-B', { tier: '5usdc', joinedAt: Date.now() });

  // Extract pair — Lua script does ZPOPMIN x2 atomically
  const pair = await queue.tryMatch('5usdc');

  expect(pair).not.toBeNull();
  expect(pair!.players).toHaveLength(2);
  expect(pair!.players).toContain('player-A');
  expect(pair!.players).toContain('player-B');

  // Queue is now empty
  const remaining = await queue.size('5usdc');
  expect(remaining).toBe(0);
});

it('does not match when only one player in queue', async () => {
  const queue = new MatchmakingQueue(redis, { keyPrefix });
  await queue.join('player-A', { tier: '5usdc', joinedAt: Date.now() });

  const pair = await queue.tryMatch('5usdc');
  expect(pair).toBeNull();
});
```

### Testing Nonce Management

The operator sends transactions with sequential nonces. Concurrent sends must not
produce gaps or duplicates.

```typescript
it('assigns sequential nonces under concurrent sends', async () => {
  const nonceManager = new NonceManager(redis, { keyPrefix, startNonce: 42 });

  // Simulate 5 concurrent transaction sends
  const nonces = await Promise.all(
    Array.from({ length: 5 }, () => nonceManager.acquireNonce()),
  );

  // All nonces unique and sequential
  const sorted = [...nonces].sort((a, b) => a - b);
  expect(sorted).toEqual([42, 43, 44, 45, 46]);

  // No gaps: next nonce should be 47
  const next = await nonceManager.acquireNonce();
  expect(next).toBe(47);
});

it('reclaims nonce on failed transaction', async () => {
  const nonceManager = new NonceManager(redis, { keyPrefix, startNonce: 10 });

  const nonce = await nonceManager.acquireNonce();
  expect(nonce).toBe(10);

  // Transaction failed — return nonce for reuse
  await nonceManager.releaseNonce(nonce);

  const retried = await nonceManager.acquireNonce();
  expect(retried).toBe(10); // reused, not 11
});
```

### Testing Rate Limiting

Sliding window or token bucket rate limiter backed by Redis.

```typescript
it('allows N messages then rejects the (N+1)th', async () => {
  const limiter = new RateLimiter(redis, {
    keyPrefix,
    maxRequests: 10,
    windowMs: 60_000,
  });

  const playerId = 'player-X';

  // First 10 pass
  for (let i = 0; i < 10; i++) {
    const result = await limiter.check(playerId);
    expect(result.allowed).toBe(true);
  }

  // 11th rejected
  const rejected = await limiter.check(playerId);
  expect(rejected.allowed).toBe(false);
  expect(rejected.retryAfterMs).toBeGreaterThan(0);
});

it('resets after window expires', async () => {
  vi.useFakeTimers();
  const limiter = new RateLimiter(redis, {
    keyPrefix,
    maxRequests: 1,
    windowMs: 60_000,
  });

  await limiter.check('player-Y'); // consume the 1 allowed
  expect((await limiter.check('player-Y')).allowed).toBe(false);

  await vi.advanceTimersByTimeAsync(60_001);
  expect((await limiter.check('player-Y')).allowed).toBe(true);

  vi.useRealTimers();
});
```

### Anti-Pattern: Shared Redis State Between Tests

```typescript
// BAD — tests depend on execution order, flaky in parallel
const redis = new Redis(); // shared across all tests in file

describe('queue tests', () => {
  it('test A adds to queue', async () => { /* ... */ });
  it('test B reads from queue — FAILS if A didn\'t run first', async () => { /* ... */ });
});

// GOOD — each test has isolated state via unique keyPrefix
beforeEach(() => { keyPrefix = `test:${randomUUID().slice(0, 8)}:`; });
```

### Decision for CryptoDuels

| Context | Strategy | Why |
|---|---|---|
| CI (GitHub Actions) | `ioredis-mock` | Fast, no Docker dependency, free tier friendly |
| Local integration tests | Real Redis (Docker or native) | Catches Lua atomicity bugs, race conditions |
| `pool: 'forks'` interaction | Each forked process gets its own mock/connection | `keyPrefix` prevents cross-process collision |

Tag convention:
```typescript
// Unit tests (ioredis-mock, always run)
describe('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });

// Integration tests (real Redis, skipped in CI without Docker)
describe('matchmaking queue (real Redis)', { tag: ['integration'] }, () => { /* ... */ });
```

Run selectively:
```bash
npx vitest --pool=forks                          # all tests (unit only by default)
npx vitest --pool=forks --tags integration       # local: include real Redis tests
```

## 13. Reference Map

| Topic | Reference |
|---|---|
| Full examples (mock factories, WS setup, fixtures, templates) | `references/vitest-examples.md` |
| General test best practices | `.claude/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.claude/skills/solidity-testing` |
| WebSocket protocol spec | `.claude/skills/ws-protocol` |
| Redis patterns and data structures | `.claude/skills/redis-patterns` |
| Matchmaking engine design | `.claude/skills/matchmaking-engine` |
| Operator nonce management | `.claude/skills/operator-wallet-management` |
| Vitest docs | https://vitest.dev/config/ |
| viem test utilities | https://viem.sh/docs/utilities/getContract |
| ws library API | https://github.com/websockets/ws |
| ioredis-mock | https://github.com/stipsan/ioredis-mock |
| testcontainers | https://node.testcontainers.org/ |
