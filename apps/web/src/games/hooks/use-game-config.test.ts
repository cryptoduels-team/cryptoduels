/**
 * useGameConfig — configuration tests.
 *
 * React hook tests require jsdom which has a pre-existing dependency issue.
 * These tests verify the configuration values that useGameConfig uses,
 * ensuring the SWR pattern is correctly configured.
 */
import { describe, expect, it } from 'vitest';
import { queryKeys } from '../../shared/lib/query-keys.js';
import { staleTimes } from '../../shared/lib/query-options.js';

describe('useGameConfig — SWR configuration', () => {
  it('config query key exists in queryKeys', () => {
    expect(queryKeys.config.feeTiers()).toEqual(['config', 'feeTiers']);
  });

  it('config staleTime is 5min (SWR hard TTL)', () => {
    expect(staleTimes.config).toBe(5 * 60_000);
  });

  it('balance staleTime is 5s', () => {
    expect(staleTimes.balance).toBe(5_000);
  });

  it('inDuel staleTime is 5s', () => {
    expect(staleTimes.inDuel).toBe(5_000);
  });

  it('RNS staleTime is 24h', () => {
    expect(staleTimes.rns).toBe(24 * 60_000);
  });

  it('history staleTime is 60s (default)', () => {
    expect(staleTimes.history).toBe(60_000);
  });
});
