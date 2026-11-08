/**
 * Unit tests for the idempotency gate: the claim must let exactly one caller
 * through per event key, the in-memory fallback must keep deduplicating while
 * Redis is down, and the bounded window must evict the oldest keys.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger.js', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  WideEvent: class {
    add() {
      return this;
    }
    info() {}
    warn() {}
    error() {}
  },
}));

import { logger } from '../../logger.js';
import {
  claimProcessed,
  resetProcessedEventKeys,
  runDedupGate,
} from './create-duel-saga-idempotency.js';

/** Yields the event loop so two awaits interleave the way two workers would. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Redis stand-in whose every operation yields before it settles, so the
 * interleaving a second worker produces is reproducible without real Redis.
 *
 * It models both shapes the gate has used — the bare Set commands and a
 * pipeline — on purpose: a regression back to check-then-act (`SISMEMBER` then
 * `SADD`) hits the same fake and must fail, instead of sliding into the
 * in-memory fallback and passing for the wrong reason.
 */
function makeInterleavingRedis() {
  const set = new Set<string>();

  const insert = (_key: string, member: string) => {
    const had = set.has(member);
    set.add(member);
    return had ? 0 : 1;
  };

  const pipeline = () => {
    const ops: Array<() => Promise<unknown>> = [];
    const chain = {
      sadd: (key: string, member: string) => {
        ops.push(async () => {
          await tick();
          return insert(key, member);
        });
        return chain;
      },
      expire: () => {
        ops.push(async () => 1);
        return chain;
      },
      hset: () => {
        ops.push(async () => 1);
        return chain;
      },
      exec: async () => {
        const out: Array<[Error | null, unknown]> = [];
        for (const op of ops) out.push([null, await op()]);
        return out;
      },
    };
    return chain;
  };

  return {
    sismember: async (_key: string, member: string) => {
      await tick();
      return set.has(member) ? 1 : 0;
    },
    sadd: async (key: string, member: string) => {
      await tick();
      return insert(key, member);
    },
    expire: async () => 1,
    pipeline,
  };
}

describe('runDedupGate atomic claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetProcessedEventKeys();
  });

  it('lets exactly one of two concurrent gates through for the same event key', async () => {
    const redis = makeInterleavingRedis();
    const emitted = vi.fn();

    const results = await Promise.all([
      runDedupGate('0xrace:0', redis as never, emitted),
      runDedupGate('0xrace:0', redis as never, emitted),
    ]);

    // Two duels for one on-chain event = two operator txs and two escrowed pots.
    expect(results.filter((r) => !r.rejected)).toHaveLength(1);
    expect(results.filter((r) => r.rejected)).toHaveLength(1);
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('dedupes through the in-memory set when the redis claim throws', async () => {
    const downRedis = {
      pipeline: () => {
        throw new Error('Redis unavailable');
      },
    };
    const emitted = vi.fn();

    const first = await runDedupGate('0xdown:0', downRedis as never, emitted);
    const second = await runDedupGate('0xdown:0', downRedis as never, emitted);

    // An outage must not disable deduplication for the process lifetime.
    expect(first).toEqual({ rejected: false });
    expect(second).toEqual({ rejected: true });
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      'saga:dedup:redis_error',
      expect.objectContaining({ eventKey: '0xdown:0' }),
    );
  });
});

describe('claimProcessed eviction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetProcessedEventKeys();
  });

  it('warns and evicts the earliest half when the set crosses the cap', async () => {
    const warnSpy = vi.mocked(logger.warn);
    const CAP = 10_000;

    // Cross the cap: eviction triggers when size BEFORE add exceeds CAP,
    // i.e. on the (CAP+2)-th insert.
    for (let i = 0; i <= CAP + 1; i++) {
      await claimProcessed(`evt:${i}`);
    }

    expect(warnSpy).toHaveBeenCalledWith(
      'saga:dedup:evicted',
      expect.objectContaining({ cap: CAP }),
    );
  });

  it('evicts old keys when crossing the cap and retains recent ones', async () => {
    for (let i = 0; i <= 10_500; i++) {
      await claimProcessed(`evt:${i}`);
    }

    // evt:0 was among the earliest — evicted during the first cap-crossing, so
    // its claim is available again; evt:10500 was the last insert and is still
    // claimed.
    await expect(claimProcessed('evt:0')).resolves.toBe('claimed');
    await expect(claimProcessed('evt:10500')).resolves.toBe('already-claimed');
  });
});
