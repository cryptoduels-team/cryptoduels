/**
 * mock-matchmaking tests — production-leak guard + constant exposure.
 * Same pattern as mock-lobby (PR #351 ML.1-ML.2).
 */

import { describe, expect, it, vi } from 'vitest';

const { mockAssertMockMode } = vi.hoisted(() => ({ mockAssertMockMode: vi.fn() }));
vi.mock('@/shared/lib/env', () => ({
  assertMockMode: mockAssertMockMode,
  IS_MOCK_MODE: true,
}));

// eslint-disable-next-line import/order
import { MOCK_QUEUE_COUNT } from '@/matchmaking/data/mock-matchmaking';

describe('mock-matchmaking — production-leak guard regression', () => {
  it('MM.1 — assertMockMode("mock-matchmaking") invoked at module load', () => {
    const callArgs = mockAssertMockMode.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('mock-matchmaking');
  });
});

describe('mock-matchmaking — MOCK_QUEUE_COUNT constant', () => {
  it('MM.2 — MOCK_QUEUE_COUNT is a positive integer (realistic queue size)', () => {
    expect(typeof MOCK_QUEUE_COUNT).toBe('number');
    expect(Number.isInteger(MOCK_QUEUE_COUNT)).toBe(true);
    expect(MOCK_QUEUE_COUNT).toBeGreaterThan(0);
  });
});
