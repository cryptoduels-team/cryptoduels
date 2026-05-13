/**
 * mock-lobby tests — production-leak guard + MOCK_STATS shape contract.
 * The module re-exports MOCK_GAMES + MOCK_TIERS from lobby-types (already
 * tested) and adds MOCK_STATS as a frozen constant. Pattern mirrors the
 * mock-transactions production-leak guard test from PR #343.
 */

import { describe, expect, it, vi } from 'vitest';

const { mockAssertMockMode } = vi.hoisted(() => ({ mockAssertMockMode: vi.fn() }));
vi.mock('@/shared/lib/env', () => ({
  assertMockMode: mockAssertMockMode,
  IS_MOCK_MODE: true,
}));

// eslint-disable-next-line import/order
import { MOCK_STATS } from '@/lobby/data/mock-lobby';

describe('mock-lobby — production-leak guard regression', () => {
  it('ML.1 — assertMockMode("mock-lobby") is invoked at module load', () => {
    // The guard fires at module top-level when the SUT is imported. Asserting
    // by argument-name makes the test robust to other modules sharing the spy
    // across import graphs (the env mock is file-scoped via vi.hoisted).
    const callArgs = mockAssertMockMode.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('mock-lobby');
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
