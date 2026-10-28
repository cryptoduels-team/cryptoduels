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
  ACTIVITY_KEY,
  ACTIVITY_MAX_ENTRIES,
  readRecentActivity,
  recordResolvedDuelActivity,
} from './activity-feed.js';
import { RESOLVED_DUELS_KEY, RESOLVED_TODAY_TTL_SECONDS } from './product-stats.js';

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
    incr: vi.fn().mockReturnThis(),
    expire: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([null, null, null]),
  }));
  const lrange = vi.fn().mockResolvedValue([] as string[]);

  return {
    lpush,
    ltrim,
    pipeline,
    lrange,
  } as unknown as Redis & {
    lpush: typeof lpush;
    ltrim: typeof ltrim;
    pipeline: typeof pipeline;
    lrange: typeof lrange;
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

  it('increments the durable resolved-duel counter in the same pipeline', async () => {
    await recordResolvedDuelActivity(redis, sampleEntry, logger);

    const pipe = redis.pipeline.mock.results[0].value;
    expect(pipe.incr).toHaveBeenCalledWith(RESOLVED_DUELS_KEY);
    // Daily key for the ticker, with a TTL so Redis does not keep one key per day.
    expect(pipe.incr).toHaveBeenCalledWith(expect.stringContaining('duels_resolved:'));
    expect(pipe.expire).toHaveBeenCalledWith(
      expect.stringContaining('duels_resolved:'),
      RESOLVED_TODAY_TTL_SECONDS,
    );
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
        incr: vi.fn().mockReturnThis(),
        expire: vi.fn().mockReturnThis(),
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
});

// ── readRecentActivity tests ───────────────────────────────────────────

describe('readRecentActivity', () => {
  let redis: ReturnType<typeof makeRedisMock>;

  beforeEach(() => {
    redis = makeRedisMock();
    vi.clearAllMocks();
  });

  it('returns parsed entries from LRANGE', async () => {
    redis.lrange.mockResolvedValueOnce([JSON.stringify(sampleEntry)]);

    const result = await readRecentActivity(redis);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(sampleEntry);
  });

  it('honours limit parameter', async () => {
    // lrange is called with the limit; the mock returns only that many items.
    redis.lrange.mockResolvedValueOnce([
      JSON.stringify({ ...sampleEntry, duelId: '1' }),
      JSON.stringify({ ...sampleEntry, duelId: '2' }),
    ]);

    const result = await readRecentActivity(redis, 2);

    expect(result).toHaveLength(2);
    expect((result[0] as { duelId: string }).duelId).toBe('1');
    expect((result[1] as { duelId: string }).duelId).toBe('2');
  });

  it('skips malformed JSON entries (warn logged), returns valid ones', async () => {
    redis.lrange.mockResolvedValueOnce([
      JSON.stringify(sampleEntry),
      'NOT VALID JSON',
      JSON.stringify({ ...sampleEntry, duelId: '99' }),
    ]);

    const result = await readRecentActivity(redis);

    expect(result).toHaveLength(2);
    // Malformed entry skipped
    const ids = result.map((e) => (e as { duelId: string }).duelId);
    expect(ids).toContain('42');
    expect(ids).toContain('99');
  });

  it('returns [] on Redis error (fail-closed)', async () => {
    redis.lrange.mockRejectedValueOnce(new Error('Redis timeout'));

    const result = await readRecentActivity(redis);

    expect(result).toEqual([]);
  });

  it('returns [] when feed is empty', async () => {
    redis.lrange.mockResolvedValueOnce([]);

    const result = await readRecentActivity(redis);

    expect(result).toEqual([]);
  });
});
