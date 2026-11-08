/**
 * Unit tests for the idempotency module's eviction path: when the in-memory
 * dedup set crosses MAX_EVENT_KEYS, the eviction must warn (it silently
 * re-opens the dedup window for evicted keys) and keep the set bounded.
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
 * Redis stand-in that models both shapes the gate may use — the Set commands and
 * a pipeline — with an await on every call. Every operation yields, so the
 * interleaving that a second worker produces is reproducible without real Redis.
 */
function makeInterleavingRedis() {
  const set = new Set<string>();
  const insert = async (_key: string, member: string) => {
    await tick();
    const had = set.has(member);
    set.add(member);
    return had ? 0 : 1;
  };

  const pipeline = () => {
    const ops: Array<() => Promise<unknown>> = [];
    const chain = {
      sadd: (key: string, member: string) => {
        ops.push(() => insert(key, member));
        return chain;
      },
      expire: () => {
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
    sadd: insert,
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
    expect(emitted).toHaveBeenCalledTimes(1);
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
    // its claim is available again; evt:10500 was the last insert and still wins
    // nothing because it is already claimed.
    await expect(claimProcessed('evt:0')).resolves.toBe(true);
    await expect(claimProcessed('evt:10500')).resolves.toBe(false);
  });
});
