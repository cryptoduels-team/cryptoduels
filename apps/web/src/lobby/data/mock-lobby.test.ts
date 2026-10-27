/**
 * mock-lobby tests — production-leak guard + MOCK_STATS shape contract.
 * The module re-exports MOCK_GAMES + MOCK_TIERS from lobby-types (already
 * tested) and adds MOCK_STATS as a frozen constant. Pattern mirrors the
 * mock-transactions production-leak guard test from PR #343.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { MOCK_STATS } from '@/lobby/data/mock-lobby';

describe('mock-lobby — production-leak guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('ML.1 — importing with mock mode off throws the SECURITY guard', async () => {
    // The guard's job is to stop fake rows reaching production. Proving the spy
    // was called only proved the call existed; this proves the import fails.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.resetModules();

    await expect(import('@/lobby/data/mock-lobby')).rejects.toThrow(
      /Mock code executed outside mock mode: mock-lobby/,
    );
  });
});

describe('mock-lobby — MOCK_STATS shape contract', () => {
  it('ML.2 — MOCK_STATS exposes the expected MockStats keys with non-empty values', () => {
    expect(MOCK_STATS).toMatchObject({
      wins: expect.any(Number),
      losses: expect.any(Number),
      earnings: expect.any(String),
      playersOnline: expect.any(Number),
      avgWaitTime: expect.any(String),
    });
    // Sanity bounds — mock values are realistic ranges, NOT placeholders.
    expect(MOCK_STATS.wins).toBeGreaterThanOrEqual(0);
    expect(MOCK_STATS.losses).toBeGreaterThanOrEqual(0);
    expect(MOCK_STATS.earnings).toMatch(/^\d+(\.\d+)?$/);
    expect(MOCK_STATS.avgWaitTime).toContain('s');
  });
});
