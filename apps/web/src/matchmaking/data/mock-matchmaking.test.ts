/**
 * mock-matchmaking tests — production-leak guard + constant exposure.
 * Same pattern as mock-lobby (PR #351 ML.1-ML.2).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { MOCK_QUEUE_COUNT } from '@/matchmaking/data/mock-matchmaking';

describe('mock-matchmaking — production-leak guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('MM.1 — importing with mock mode off throws the SECURITY guard', async () => {
    // The guard's job is to stop fake rows reaching production. Proving the spy
    // was called only proved the call existed; this proves the import fails.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.resetModules();

    await expect(import('@/matchmaking/data/mock-matchmaking')).rejects.toThrow(
      /Mock code executed outside mock mode: (mock-matchmaking|mock-duel)/,
    );
  });
});

describe('mock-matchmaking — MOCK_QUEUE_COUNT constant', () => {
  it('MM.2 — MOCK_QUEUE_COUNT is a positive integer (realistic queue size)', () => {
    expect(typeof MOCK_QUEUE_COUNT).toBe('number');
    expect(Number.isInteger(MOCK_QUEUE_COUNT)).toBe(true);
    expect(MOCK_QUEUE_COUNT).toBeGreaterThan(0);
  });
});
