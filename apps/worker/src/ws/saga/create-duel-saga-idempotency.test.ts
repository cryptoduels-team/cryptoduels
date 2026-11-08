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
 * `exec` reports per-command results as tuples, exactly like ioredis: failures
 * arrive inside the tuple, never as a rejected promise.
 */
function makeInterleavingRedis(
  options: { saddError?: Error; expireError?: Error; execEmpty?: boolean } = {},
) {
  const set = new Set<string>();

  const pipeline = () => {
    const ops: Array<() => Promise<[Error | null, unknown]>> = [];
    const chain = {
      sadd: (_key: string, member: string) => {
        ops.push(async () => {
          await tick();
          const had = set.has(member);
          set.add(member);
          return [null, had ? 0 : 1];
        });
        return chain;
      },
      expire: () => {
        ops.push(async () => [null, 1]);
        return chain;
      },
      exec: async (): Promise<Array<[Error | null, unknown]>> => {
        if (options.execEmpty) return [];
        if (options.saddError) {
          return [
            [options.saddError, null],
            [null, 1],
          ];
        }
        if (options.expireError) {
          return [
            [null, 1],
            [options.expireError, null],
          ];
        }
        const out: Array<[Error | null, unknown]> = [];
        for (const op of ops) out.push(await op());
        return out;
      },
    };
    return chain;
  };

  return { pipeline };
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

  it('does not treat a per-command Redis error as a duplicate', async () => {
    const redis = makeInterleavingRedis({ saddError: new Error('OOM command not allowed') });
    const emitted = vi.fn();

    const first = await runDedupGate('0xoom:0', redis as never, emitted);
    const second = await runDedupGate('0xoom:0', redis as never, emitted);

    // A resolved pipeline reports failures inside its tuples. Reading that as
    // "already claimed" would drop the matched pair's duel without a trace.
    expect(first).toEqual({ rejected: false });
    expect(second).toEqual({ rejected: true });
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('throws instead of deduping when the pipeline returns no reply', async () => {
    const redis = makeInterleavingRedis({ execEmpty: true });

    await expect(claimProcessed('0xempty:0', redis as never)).rejects.toThrow(
      'saga:dedup: pipeline returned no reply',
    );
  });

  it('throws the command error instead of reporting the key as taken', async () => {
    const redis = makeInterleavingRedis({ saddError: new Error('OOM command not allowed') });

    await expect(claimProcessed('0xoom-direct:0', redis as never)).rejects.toThrow(
      'OOM command not allowed',
    );
  });

  it('throws when the claim wins but its TTL fails', async () => {
    const redis = makeInterleavingRedis({ expireError: new Error('EXPIRE failed') });

    // The SADD reply is in slot 0 and the EXPIRE error in slot 1; a claim that
    // lands without its TTL must not be reported as a clean win either.
    await expect(claimProcessed('0xttl:0', redis as never)).rejects.toThrow('EXPIRE failed');
  });

  it('does not re-grant an event key that a Redis outage claimed in memory', async () => {
    // The outage path claims through the in-memory set (runDedupGate calls it
    // without a client once Redis throws).
    expect(await claimProcessed('0xrecover:0')).toBe('claimed');

    // Redis is back, but it never saw that claim. Without the process-local
    // memory check the SADD would answer 1 and the same event would create a
    // second duel — the outage would buy a duplicate instead of blocking one.
    expect(await claimProcessed('0xrecover:0', makeInterleavingRedis() as never)).toBe(
      'already-claimed',
    );
  });

  it('ignores a missing event key', async () => {
    const emitted = vi.fn();

    await expect(
      runDedupGate(undefined, makeInterleavingRedis() as never, emitted),
    ).resolves.toEqual({ rejected: false });
    expect(emitted).not.toHaveBeenCalled();
  });

  it('keeps the rejection when the dedup event fails to emit', async () => {
    const redis = makeInterleavingRedis();
    await runDedupGate('0xemit:0', redis as never, vi.fn());

    const emitted = vi.fn(() => {
      throw new Error('logger down');
    });
    const second = await runDedupGate('0xemit:0', redis as never, emitted);

    // A logging failure must never turn a detected duplicate into a new duel.
    expect(second).toEqual({ rejected: true });
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      'saga:dedup:emit_failed',
      expect.objectContaining({ eventKey: '0xemit:0' }),
    );
  });

  it('dedupes through the in-memory set when the redis client throws', async () => {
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
    // The second call is decided from memory, so Redis is not contacted again.
    expect(vi.mocked(logger.info)).toHaveBeenCalledWith('saga:duel:dedup', {
      eventKey: '0xdown:0',
    });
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
