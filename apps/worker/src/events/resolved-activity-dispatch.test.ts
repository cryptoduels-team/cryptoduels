/**
 * Resolved activity dispatch — unit tests.
 *
 * Covers the two exported behaviours:
 *   - `dispatchResolvedActivity` wires `recordResolvedDuelActivity` with the
 *     Redis client and the record as SEPARATE arguments (the record is
 *     persisted verbatim, so it must never contain the client), and swallows
 *     rejections with a structured warn.
 *   - `blockTimestampToMs` normalizes viem second-precision timestamps to ms
 *     and falls back to now when the log carries none (never NaN).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockTimestampToMs, dispatchResolvedActivity } from './resolved-activity-dispatch.js';

vi.mock('../infra/activity-feed.js', async () => {
  const mockFn = vi.fn().mockResolvedValue(undefined);
  return {
    recordResolvedDuelActivity: mockFn,
  };
});

vi.mock('../logger.js', async () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

const { recordResolvedDuelActivity } = await import('../infra/activity-feed.js');
const recordResolvedDuelActivityMock = recordResolvedDuelActivity as ReturnType<typeof vi.fn>;
const loggerWarnMock = vi.mocked(await import('../logger.js')).logger.warn;

// ── Fixtures ───────────────────────────────────────────────────────────

const redisMock = {
  pipeline: vi.fn(() => ({
    lpush: vi.fn().mockReturnThis(),
    ltrim: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([null, null]),
  })),
} as unknown as import('ioredis').Redis;

const baseEntry = {
  duelId: '42',
  gameType: 0 as import('@cryptoduels/shared/types/duel').GameType,
  winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  loser: '0x2222222222222222222222222222222222222222' as `0x${string}`,
  prize: '1900000',
  blockNumber: '100',
  resolvedAt: 1_700_000_000_000,
  txHash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
} satisfies import('@cryptoduels/shared/types/activity').ResolvedDuelActivity;

function makeEntry(
  overrides?: Partial<import('@cryptoduels/shared/types/activity').ResolvedDuelActivity>,
) {
  return { ...baseEntry, ...overrides };
}

// ── dispatchResolvedActivity ───────────────────────────────────────────

describe('dispatchResolvedActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recordResolvedDuelActivityMock.mockResolvedValue(undefined);
  });

  it('passes the record and the client as separate arguments', () => {
    const entry = makeEntry();

    dispatchResolvedActivity(redisMock, entry);

    expect(recordResolvedDuelActivityMock).toHaveBeenCalledTimes(1);
    expect(recordResolvedDuelActivityMock).toHaveBeenCalledWith(redisMock, entry);
  });

  it('persists the record without the Redis client leaking into it', () => {
    const entry = makeEntry();

    dispatchResolvedActivity(redisMock, entry);

    const [, persisted] = recordResolvedDuelActivityMock.mock.calls[0] as [unknown, unknown];
    expect(persisted).not.toHaveProperty('redis');
    expect(Object.keys(persisted as object).sort()).toEqual(Object.keys(entry).sort());
  });

  it('does not throw when the feed write rejects and warns with the duel id', async () => {
    recordResolvedDuelActivityMock.mockRejectedValueOnce(new Error('redis down'));

    expect(() => dispatchResolvedActivity(redisMock, makeEntry())).not.toThrow();
    // Flush the microtask queue so the .catch handler runs.
    await Promise.resolve();
    await Promise.resolve();

    expect(loggerWarnMock).toHaveBeenCalledWith('activity-feed:dispatch_failed', {
      duelId: '42',
      error: 'redis down',
    });
  });

  it('stringifies non-Error rejections in the warn payload', async () => {
    recordResolvedDuelActivityMock.mockRejectedValueOnce('boom');

    dispatchResolvedActivity(redisMock, makeEntry());
    await Promise.resolve();
    await Promise.resolve();

    expect(loggerWarnMock).toHaveBeenCalledWith('activity-feed:dispatch_failed', {
      duelId: '42',
      error: 'boom',
    });
  });

  it('returns void (fire-and-forget, never a promise)', () => {
    expect(dispatchResolvedActivity(redisMock, makeEntry())).toBeUndefined();
  });
});

// ── blockTimestampToMs ────────────────────────────────────────────────

describe('blockTimestampToMs', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('converts viem bigint seconds to Unix ms', () => {
    expect(blockTimestampToMs(1_700_000_000n)).toBe(1_700_000_000_000);
  });

  it('converts number seconds to Unix ms', () => {
    expect(blockTimestampToMs(1_700_000_000)).toBe(1_700_000_000_000);
  });

  it('falls back to now (never NaN) when the log has no timestamp', () => {
    vi.useFakeTimers();
    const fixedNowMs = new Date('2026-10-06T12:00:00.000Z').getTime();
    vi.setSystemTime(fixedNowMs);

    expect(blockTimestampToMs(null)).toBe(fixedNowMs);
    expect(blockTimestampToMs(undefined)).toBe(fixedNowMs);
  });
});
