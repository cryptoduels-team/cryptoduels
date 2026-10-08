/**
 * Activity feed infrastructure — record & read.
 *
 * Tests verify: LPUSH+LTRIM pipeline, cap enforcement, fail-open on push error,
 * defensive JSON parsing on read, and [] on Redis error.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import {
  ACTIVITY_INITIALIZED_KEY,
  ACTIVITY_KEY,
  ACTIVITY_MAX_ENTRIES,
  readRecentActivity,
  recordResolvedDuelActivity,
  resetActivityFeedEnabled,
  setActivityFeedEnabled,
} from './activity-feed.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Fixtures ───────────────────────────────────────────────────────────

function makeRedisMock(): Redis & {
  lpush: ReturnType<typeof vi.fn>;
  ltrim: ReturnType<typeof vi.fn>;
  pipeline: ReturnType<typeof vi.fn>;
  lrange: ReturnType<typeof vi.fn>;
} {
  const lpush = vi.fn().mockResolvedValue(1);
  const ltrim = vi.fn().mockResolvedValue(1);
  const pipeline = vi.fn(() => ({
    lpush: vi.fn().mockReturnThis(),
    ltrim: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([null, null]),
  }));
  const lrange = vi.fn().mockResolvedValue([] as string[]);
  const get = vi.fn().mockResolvedValue(null as string | null);

  return {
    lpush,
    ltrim,
    pipeline,
    lrange,
    get,
  } as unknown as Redis & {
    lpush: typeof lpush;
    ltrim: typeof ltrim;
    pipeline: typeof pipeline;
    lrange: typeof lrange;
    get: typeof get;
  };
}

const sampleEntry = {
  duelId: '42',
  gameType: 0 as GameType,
  winner: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`,
  loser: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
  prize: '5000000',
  blockNumber: '123456',
  resolvedAt: 1700000000000,
  txHash: '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
};

// ── recordResolvedDuelActivity tests ───────────────────────────────────

describe('recordResolvedDuelActivity', () => {
  let redis: ReturnType<typeof makeRedisMock>;

  beforeEach(() => {
    redis = makeRedisMock();
    vi.clearAllMocks();
  });

  it('calls pipeline once with LPUSH + LTRIM', async () => {
    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    expect(redis.pipeline).toHaveBeenCalledTimes(1);
    const pipe = redis.pipeline.mock.results[0].value;
    // LPUSH first, then LTRIM
    expect(pipe.lpush).toHaveBeenCalledWith(ACTIVITY_KEY, expect.stringContaining('42'));
    expect(pipe.ltrim).toHaveBeenCalledWith(ACTIVITY_KEY, 0, ACTIVITY_MAX_ENTRIES - 1);
  });

  it('cap enforced: LTRIM keeps only top N entries', async () => {
    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    expect(redis.pipeline).toHaveBeenCalledTimes(1);
    const pipe = redis.pipeline.mock.results[0].value;
    const trimCall = pipe.ltrim.mock.calls[0];
    expect(trimCall).toEqual([ACTIVITY_KEY, 0, ACTIVITY_MAX_ENTRIES - 1]);
  });

  it('fail-open: does not throw on pipeline exec error', async () => {
    // We need to intercept the exec BEFORE awaiting the result.
    // Use a ref to the pipeline so we can set up the rejection before the call.
    const pipelineRef: { value: ReturnType<typeof vi.fn> } = {
      value: vi.fn(() => ({
        lpush: vi.fn().mockReturnThis(),
        ltrim: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        exec: vi.fn().mockRejectedValue(new Error('Redis connection lost')),
      })),
    };
    redis.pipeline.mockImplementation(pipelineRef.value);

    // Must resolve — never throw to the caller.
    await expect(recordResolvedDuelActivity(redis, sampleEntry, logger)).resolves.toBeUndefined();

    // Warn logged.
    expect(logger.warn).toHaveBeenCalledWith('activity-feed:record_failed', {
      error: 'Redis connection lost',
      duelId: '42',
    });
  });

  it('fail-open: does not throw on pipeline call errors', async () => {
    redis.pipeline.mockImplementationOnce(() => {
      throw new Error('Redis client unavailable');
    });

    await expect(recordResolvedDuelActivity(redis, sampleEntry, logger)).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith('activity-feed:record_failed', {
      error: 'Redis client unavailable',
      duelId: '42',
    });
  });

  it('sets the initialization flag on successful write (EX 86400)', async () => {
    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    const pipe = redis.pipeline.mock.results[0].value;
    // The pipeline includes LPUSH + LTRIM + SET (initialized flag).
    expect(pipe.lpush).toHaveBeenCalledOnce();
    expect(pipe.ltrim).toHaveBeenCalledOnce();
    // SET with EX 86400 (24 h) — positional args.
    const setCall = pipe.set.mock.calls[0];
    expect(setCall[0]).toBe(ACTIVITY_INITIALIZED_KEY);
    expect(setCall[1]).toBe('1');
    expect(setCall[2]).toBe('EX');
    expect(setCall[3]).toBe(86400);
  });
});

// ── Feature flag gating ──────────────────────────────────────────────

describe('activity feed flag gating', () => {
  let redis: ReturnType<typeof makeRedisMock>;

  beforeEach(() => {
    redis = makeRedisMock();
    vi.clearAllMocks();
    resetActivityFeedEnabled();
  });

  it('skips the Redis write when the feed is disabled', async () => {
    setActivityFeedEnabled(false);

    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    // pipeline must NOT be called — early return before try {
    expect(redis.pipeline).not.toHaveBeenCalled();
  });

  it('still writes when the feed is enabled after being disabled', async () => {
    setActivityFeedEnabled(false);
    setActivityFeedEnabled(true);

    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    expect(redis.pipeline).toHaveBeenCalledTimes(1);
  });

  it('default is enabled (resetActivityFeedEnabled restores true)', async () => {
    setActivityFeedEnabled(false);
    resetActivityFeedEnabled();

    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    expect(redis.pipeline).toHaveBeenCalledTimes(1);
  });
});

// ── readRecentActivity tests ───────────────────────────────────────────

describe('readRecentActivity', () => {
  let redis: ReturnType<typeof makeRedisMock> & { get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    redis = makeRedisMock() as typeof redis;
    redis.get = vi.fn().mockResolvedValue('1') as typeof redis.get;
    vi.clearAllMocks();
  });

  it('returns parsed entries from LRANGE', async () => {
    redis.lrange.mockResolvedValueOnce([JSON.stringify(sampleEntry)]);
    redis.get.mockResolvedValueOnce('1'); // initialized

    const result = await readRecentActivity(redis);

    expect(result).toHaveLength(1);
    expect(result![0]).toEqual(sampleEntry);
  });

  it('honours limit parameter', async () => {
    redis.lrange.mockResolvedValueOnce([
      JSON.stringify({ ...sampleEntry, duelId: '1' }),
      JSON.stringify({ ...sampleEntry, duelId: '2' }),
    ]);
    redis.get.mockResolvedValueOnce('1');

    const result = await readRecentActivity(redis, 2);

    expect(result).toHaveLength(2);
    expect((result![0] as { duelId: string }).duelId).toBe('1');
    expect((result![1] as { duelId: string }).duelId).toBe('2');
  });

  it('skips malformed JSON entries, returns valid ones, and reports the count', async () => {
    const warn = vi.fn();
    redis.lrange.mockResolvedValueOnce([
      JSON.stringify(sampleEntry),
      'NOT VALID JSON',
      JSON.stringify({ ...sampleEntry, duelId: '99' }),
    ]);
    redis.get.mockResolvedValueOnce('1');

    const result = await readRecentActivity(redis, 20, { warn });

    expect(warn).toHaveBeenCalledWith('activity-feed:malformed_entries_skipped', { count: 1 });

    expect(result).toHaveLength(2);
    const ids = result!.map((e) => (e as { duelId: string }).duelId);
    expect(ids).toContain('42');
    expect(ids).toContain('99');
  });

  it('returns undefined on Redis error (fail-closed: outage must not look empty)', async () => {
    redis.lrange.mockRejectedValueOnce(new Error('Redis timeout'));

    const result = await readRecentActivity(redis);

    expect(result).toBeUndefined();
  });

  it('legitimately empty: no init flag + no entries → [] (200)', async () => {
    redis.lrange.mockResolvedValueOnce([]);
    redis.get.mockResolvedValueOnce(null);

    const result = await readRecentActivity(redis);

    expect(result).toEqual([]);
  });
});

// ── readRecentActivity — stale detection ───────────────────────────

describe('readRecentActivity — stale detection', () => {
  let redis: ReturnType<typeof makeRedisMock> & { get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    redis = makeRedisMock() as typeof redis;
    redis.get = vi.fn().mockResolvedValue('1') as typeof redis.get;
    vi.clearAllMocks();
  });

  it('stale: init flag present + empty → undefined (caller returns 503)', async () => {
    redis.lrange.mockResolvedValueOnce([]);
    redis.get.mockResolvedValueOnce('1');

    const result = await readRecentActivity(redis);

    expect(result).toBeUndefined();
  });

  it('healthy: init flag present + entries → entries', async () => {
    redis.lrange.mockResolvedValueOnce([JSON.stringify(sampleEntry)]);
    redis.get.mockResolvedValueOnce('1');

    const result = await readRecentActivity(redis);

    expect(result).toHaveLength(1);
    expect((result![0] as { duelId: string }).duelId).toBe('42');
  });
});
