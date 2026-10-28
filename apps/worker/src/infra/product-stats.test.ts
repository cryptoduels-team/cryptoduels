/**
 * product-stats — guards around the daily resolved-duel counter.
 *
 * The endpoint test in `health/server.statsz.test.ts` covers the wire: a
 * missing counter becomes a 503 rather than a zero. What it never exercises is
 * the parsing itself, and that is the part standing between a corrupt Redis
 * value and a number painted on the lobby ticker. A counter reading `-5` or
 * `3.14` is not a small inaccuracy on a money platform; it is a number nobody
 * can defend, so every rejection path gets its own case here.
 */

import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import {
  escrowFromDuels,
  RESOLVED_TODAY_TTL_SECONDS,
  readResolvedToday,
  resolvedTodayKey,
} from './product-stats.js';

/** Minimal Redis stand-in: only `get` is used by the code under test. */
function redisReturning(raw: string | null): Redis {
  return { get: async () => raw } as unknown as Redis;
}

const NOW = new Date('2026-10-28T12:00:00.000Z');

describe('resolvedTodayKey', () => {
  it('PS.1 — keys the counter by UTC day so it resets without a cron job', () => {
    expect(resolvedTodayKey(NOW)).toBe('cryptoduels:stats:duels_resolved:2026-10-28');
  });

  it('PS.2 — two different days never share a key', () => {
    const tomorrow = new Date('2026-10-29T00:00:01.000Z');
    expect(resolvedTodayKey(NOW)).not.toBe(resolvedTodayKey(tomorrow));
  });

  it('PS.3 — the key expires, so Redis does not accumulate one key per day forever', () => {
    expect(RESOLVED_TODAY_TTL_SECONDS).toBe(2 * 24 * 60 * 60);
  });
});

describe('readResolvedToday', () => {
  it('PS.4 — returns the count when the counter holds a plain integer', async () => {
    await expect(readResolvedToday(redisReturning('1234'), NOW)).resolves.toBe(1234);
  });

  it('PS.5 — zero is a real answer, not a missing one', async () => {
    await expect(readResolvedToday(redisReturning('0'), NOW)).resolves.toBe(0);
  });

  it('PS.6 — a missing counter reads as null, never as zero', async () => {
    await expect(readResolvedToday(redisReturning(null), NOW)).resolves.toBeNull();
  });

  it('PS.7 — a negative counter is rejected', async () => {
    await expect(readResolvedToday(redisReturning('-5'), NOW)).resolves.toBeNull();
  });

  it('PS.8 — a fractional counter is rejected', async () => {
    await expect(readResolvedToday(redisReturning('3.14'), NOW)).resolves.toBeNull();
  });

  it('PS.9 — a counter beyond safe-integer range is rejected', async () => {
    await expect(readResolvedToday(redisReturning('9007199254740992'), NOW)).resolves.toBeNull();
  });

  it('PS.10 — a non-numeric counter is rejected', async () => {
    await expect(readResolvedToday(redisReturning('not-a-number'), NOW)).resolves.toBeNull();
  });
});

describe('escrowFromDuels', () => {
  it('PS.11 — counts both stakes of every duel, not one', () => {
    // The Vault does totalEscrow += amount * 2, so a 5 USDC tier locks 10.
    const duels = [{ entryAmount: 5_000000n }, { entryAmount: 1_000000n }];
    expect(escrowFromDuels(duels)).toBe(12);
  });

  it('PS.12 — no duels means nothing locked, which is a real zero', () => {
    expect(escrowFromDuels([])).toBe(0);
  });
});
