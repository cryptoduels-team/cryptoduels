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
