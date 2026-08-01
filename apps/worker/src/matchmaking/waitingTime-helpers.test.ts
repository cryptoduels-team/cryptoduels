/**
 * waitingTime-helpers unit tests — TDD RED→GREEN.
 *
 * Calculates deterministic waiting time estimates:
 *   waitingTimeMs = floor(pos / 2) * tierTimeoutMs
 *   where pos is the player's 1-based position in the queue,
 *   and tierTimeoutMs is the tier's max-wait duration in ms.
 *
 * @module waitingTime-helpers.test
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { calculateWaitingTimeMs, formatWaitingTime } from './waitingTime-helpers.js';

describe('calculateWaitingTimeMs', () => {
  it('calculates waiting time for position 1 (solo, only 0 pairs ahead)', () => {
    const result = calculateWaitingTimeMs(1, 1);
    // floor(1/2) * 30_000 = 0 * 30_000 = 0
    expect(result).toBe(0);
  });

  it('calculates waiting time for position 2 (1 pair ahead)', () => {
    const result = calculateWaitingTimeMs(2, 1);
    // floor(2/2) * 30_000 = 1 * 30_000 = 30_000
    expect(result).toBe(30_000);
  });

  it('calculates waiting time for position 3 (1 pair ahead)', () => {
    const result = calculateWaitingTimeMs(3, 1);
    // floor(3/2) * 30_000 = 1 * 30_000 = 30_000
    expect(result).toBe(30_000);
  });

  it('calculates waiting time for position 4 (2 pairs ahead)', () => {
    const result = calculateWaitingTimeMs(4, 1);
    // floor(4/2) * 30_000 = 2 * 30_000 = 60_000
    expect(result).toBe(60_000);
  });

  it('calculates waiting time for position 5 (2 pairs ahead)', () => {
    const result = calculateWaitingTimeMs(5, 1);
    // floor(5/2) * 30_000 = 2 * 30_000 = 60_000
    expect(result).toBe(60_000);
  });

  it('uses higher tier timeout for position 10 with TIER_5', () => {
    const result = calculateWaitingTimeMs(10, 5);
    // floor(10/2) * 120_000 = 5 * 120_000 = 600_000
    expect(result).toBe(600_000);
  });

  it('uses default 60s timeout for TIER_6 (100 USDC)', () => {
    const result = calculateWaitingTimeMs(1, 6);
    // floor(1/2) * 60_000 = 0 * 60_000 = 0
    expect(result).toBe(0);
  });

  it('returns 0 for single player (position 1, any tier)', () => {
    expect(calculateWaitingTimeMs(1, 2)).toBe(0);
    expect(calculateWaitingTimeMs(1, 3)).toBe(0);
    expect(calculateWaitingTimeMs(1, 4)).toBe(0);
  });
});

describe('formatWaitingTime', () => {
  it('formats 0 ms as "0s"', () => {
    expect(formatWaitingTime(0)).toBe('0s');
  });

  it('formats < 60s as seconds', () => {
    expect(formatWaitingTime(15_000)).toBe('15s');
    expect(formatWaitingTime(45_000)).toBe('45s');
  });

  it('formats >= 60s as minutes', () => {
    expect(formatWaitingTime(90_000)).toBe('1min');
    expect(formatWaitingTime(120_000)).toBe('2min');
    // 3600s = 60min → rounds to hours
    expect(formatWaitingTime(3600_000)).toBe('1h');
  });

  it('formats >= 3600s as hours', () => {
    expect(formatWaitingTime(7200_000)).toBe('2h');
  });

  it('truncates fractional minutes (does not round up)', () => {
    expect(formatWaitingTime(75_000)).toBe('1min');
  });
});
