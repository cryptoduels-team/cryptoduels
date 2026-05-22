/**
 * derivePhase — unit tests (RED first, TDD).
 *
 * The function is a pure mapping from WebSocket reducer state fields to a
 * UI Phase. Tests cover all Phase values including the new 'matching' phase
 * triggered by matchPhase==='pending'.
 *
 * Tests DP.1-DP.8 must stay green after every future refactor of LiveMatchmaking.
 */

import { describe, expect, it } from 'vitest';
import { derivePhase } from './derive-phase';

describe('derivePhase — phase derivation', () => {
  it('DP.1 — lastError set: returns "error" regardless of matchPhase', () => {
    expect(
      derivePhase({ lastError: 'INTERNAL_ERROR', activeDuelId: null, matchPhase: 'searching' }),
    ).toBe('error');
  });

  it('DP.2 — lastError set overrides activeDuelId+matched (error wins)', () => {
    expect(
      derivePhase({
        lastError: 'QUEUE_FULL',
        activeDuelId: 'duel-123',
        matchPhase: 'matched',
      }),
    ).toBe('error');
  });

  it('DP.3 — activeDuelId + matchPhase="matched": returns "found"', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-123', matchPhase: 'matched' }),
    ).toBe('found');
  });

  it('DP.4 — activeDuelId + matchPhase="resolving": returns "found"', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-abc', matchPhase: 'resolving' }),
    ).toBe('found');
  });

  it('DP.5 — activeDuelId + matchPhase="resolved": returns "found"', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-abc', matchPhase: 'resolved' }),
    ).toBe('found');
  });

  it('DP.6 — matchPhase="offered": returns "offered"', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'offered' }),
    ).toBe('offered');
  });

  it('DP.7 — matchPhase="pending": returns "matching" (NEW — was falling through to "searching")', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'pending' }),
    ).toBe('matching');
  });

  it('DP.8 — matchPhase="searching": returns "searching" (default)', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'searching' }),
    ).toBe('searching');
  });

  it('DP.9 — matchPhase="idle" (no-op state): returns "searching" (default fallthrough)', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'idle' }),
    ).toBe('searching');
  });

  it('DP.10 — activeDuelId present but matchPhase="searching": returns "searching" (not found)', () => {
    // activeDuelId without a post-match phase should not trigger "found"
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-stale', matchPhase: 'searching' }),
    ).toBe('searching');
  });
});
