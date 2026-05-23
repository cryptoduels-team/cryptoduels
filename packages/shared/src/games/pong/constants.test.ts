/**
 * Pong constants — value + type assertions.
 *
 * These constants are inlined into both client and worker bundles via the
 * `@cryptoduels/shared/src/games/*` export wildcard. A regression on the
 * literal type (bigint vs number) silently breaks the server loop because
 * `process.hrtime.bigint()` will refuse to compare against a number; the
 * type-level assertions below catch that at compile time, not at runtime.
 */

import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  FIXED_DT_NS,
  GRACE_PERIOD_MS,
  PONG_BACKPRESSURE_THRESHOLD,
  PONG_MAX_CONCURRENT_GAMES,
  RATE_LIMITER_CAPACITY,
  RATE_LIMITER_REFILL,
  SEQUENCE_GAP_TOLERANCE,
  SNAPSHOT_EVERY_N_TICKS,
} from './constants.js';

describe('pong constants', () => {
  it('FIXED_DT_NS is a bigint literal at 16_666_667n', () => {
    expectTypeOf(FIXED_DT_NS).toEqualTypeOf<bigint>();
    expect(FIXED_DT_NS).toBe(16_666_667n);
  });

  it('SNAPSHOT_EVERY_N_TICKS divides 60 Hz into the 30 Hz broadcast rate', () => {
    expect(SNAPSHOT_EVERY_N_TICKS).toBe(2);
    // 60 / 2 = 30 — guard against accidental tuning that breaks bandwidth math.
    expect(60 / SNAPSHOT_EVERY_N_TICKS).toBe(30);
  });

  it('PONG_BACKPRESSURE_THRESHOLD = 8 KB (override of chess 64 KB default)', () => {
    expect(PONG_BACKPRESSURE_THRESHOLD).toBe(8 * 1024);
  });

  it('PONG_MAX_CONCURRENT_GAMES locked at MVP floor of 20', () => {
    expect(PONG_MAX_CONCURRENT_GAMES).toBe(20);
  });

  it('SEQUENCE_GAP_TOLERANCE matches design Open Question 3 (Source-engine policy)', () => {
    expect(SEQUENCE_GAP_TOLERANCE).toBe(5);
  });

  it('rate limiter capacity 40 / refill 30 sustains 30 Hz with reconnect burst headroom', () => {
    expect(RATE_LIMITER_CAPACITY).toBe(40);
    expect(RATE_LIMITER_REFILL).toBe(30);
    expect(RATE_LIMITER_CAPACITY).toBeGreaterThan(RATE_LIMITER_REFILL);
  });

  it('GRACE_PERIOD_MS = 5 s — must fit inside the disconnect banner countdown', () => {
    expect(GRACE_PERIOD_MS).toBe(5_000);
  });
});
