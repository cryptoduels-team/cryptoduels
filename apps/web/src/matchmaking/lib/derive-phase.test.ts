/**
 * derivePhase — unit tests (RED first, TDD).
 *
 * The function is a pure mapping from WebSocket reducer state fields to a
 * UI Phase. Tests cover all Phase values including the new 'matching' phase
 * triggered by matchPhase==='pending'.
 *
 * Tests DP.1-DP.10 must stay green after every future refactor of LiveMatchmaking.
 */

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { describe, expect, it } from 'vitest';
import { derivePhase, PENDING_TIMEOUT_CODE } from './derive-phase';

describe('derivePhase — phase derivation', () => {
  it('DP.1 — lastError set: returns "error" regardless of matchPhase', () => {
    expect(
      derivePhase({
        lastError: WsErrorCode.INTERNAL_ERROR,
        activeDuelId: null,
        matchPhase: 'searching',
      }),
    ).toBe('error');
  });

  it('DP.2 — activeDuelId present with lastError: activeDuelId wins (not stale error)', () => {
    expect(
      derivePhase({
        lastError: WsErrorCode.RATE_LIMITED,
        activeDuelId: 'duel-123',
        matchPhase: 'matched',
      }),
    ).toBe('found');
  });

  it('DP.3 — activeDuelId + matchPhase="matched": returns "found"', () => {
    expect(derivePhase({ lastError: null, activeDuelId: 'duel-123', matchPhase: 'matched' })).toBe(
      'found',
    );
  });

  it('DP.4 — activeDuelId + matchPhase="resolving": returns "found"', () => {
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-abc', matchPhase: 'resolving' }),
    ).toBe('found');
  });

  it('DP.5 — activeDuelId + matchPhase="resolved": returns "found"', () => {
    expect(derivePhase({ lastError: null, activeDuelId: 'duel-abc', matchPhase: 'resolved' })).toBe(
      'found',
    );
  });

  it('DP.6 — matchPhase="pending": returns "matching"', () => {
    expect(derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'pending' })).toBe(
      'matching',
    );
  });

  it('DP.7 — activeDuelId + matchPhase="pending": returns "matching" (pending not in POST_MATCH_PHASES)', () => {
    // C14 fix: DP.7 was a duplicate of DP.6 testing matchPhase='pending' with null activeDuelId.
    // Now tests the case where activeDuelId is set but matchPhase is 'pending' (not yet post-match).
    expect(derivePhase({ lastError: null, activeDuelId: 'duel-99', matchPhase: 'pending' })).toBe(
      'matching',
    );
  });

  it('DP.8 — matchPhase="searching": returns "searching" (default)', () => {
    expect(derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'searching' })).toBe(
      'searching',
    );
  });

  it('DP.9 — matchPhase="idle" (no-op state): returns "searching" (default fallthrough)', () => {
    expect(derivePhase({ lastError: null, activeDuelId: null, matchPhase: 'idle' })).toBe(
      'searching',
    );
  });

  it('DP.10 — activeDuelId present but matchPhase="searching": returns "searching" (not found)', () => {
    // activeDuelId without a post-match phase should not trigger "found"
    expect(
      derivePhase({ lastError: null, activeDuelId: 'duel-stale', matchPhase: 'searching' }),
    ).toBe('searching');
  });

  it('S4.1 — pending-timeout suppressed when activeDuelId is truthy', () => {
    // When match:found was received (activeDuelId set), a stale pending-timeout
    // error must NOT render "No se pudo emparejar" — the duel exists on-chain.
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: 'duel-42',
        matchPhase: 'matched',
      }),
    ).toBe('found');
  });

  it('S4.2 — pending-timeout fires normally when activeDuelId is null → confirming', () => {
    // Without match:found (activeDuelId null), pending-timeout derives to
    // 'confirming' (not the old 'error' path). The sentinel means the on-chain
    // confirmation is still pending — not a failure.
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: null,
        matchPhase: 'pending',
      }),
    ).toBe('confirming');
  });

  it('S4.3 — empty-string activeDuelId never renders "found" (ghost duel guard) → confirming', () => {
    // A degraded match:found payload (empty duel id) must not navigate to a
    // ghost duel — the truthy guard treats '' like null, so the sentinel
    // derives to 'confirming' instead.
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: '',
        matchPhase: 'matched',
      }),
    ).toBe('confirming');
  });

  // ── confirming phase (Fix 3 — matchmaking feedback hardening) ──────────

  it('DP.11 — PENDING_TIMEOUT_CODE alone → "confirming"', () => {
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: null,
        matchPhase: 'pending',
      }),
    ).toBe('confirming');
  });

  it('DP.12 — PENDING_TIMEOUT_CODE with activeDuelId + post-match: "found" wins', () => {
    // The activeDuelId guard is first in precedence — a real duel exists.
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: 'duel-42',
        matchPhase: 'matched',
      }),
    ).toBe('found');
  });

  it('DP.13 — PENDING_TIMEOUT_CODE with searching phase', () => {
    // Sentinel while still searching (unusual but must not break precedence).
    expect(
      derivePhase({
        lastError: PENDING_TIMEOUT_CODE,
        activeDuelId: null,
        matchPhase: 'searching',
      }),
    ).toBe('confirming');
  });

  it('DP.14 — real error + sentinel: real error wins → "error"', () => {
    // ws.lastError (real server error) takes priority over the sentinel.
    // This tests the precedence: confirming only fires when lastError is
    // exactly PENDING_TIMEOUT_CODE, not when it is any other value.
    expect(
      derivePhase({
        lastError: WsErrorCode.INTERNAL_ERROR,
        activeDuelId: null,
        matchPhase: 'pending',
      }),
    ).toBe('error');
  });

  // ── cancelled phase (ADR-0033, S4) ─────────────────────────────────────

  it('DP.15 — forceCancelledDuelId set: returns "cancelled" over everything', () => {
    // Terminal state: a duel known to be expired/cancelled must show the
    // real outcome, not "searching" (S4).
    expect(
      derivePhase({
        lastError: null,
        activeDuelId: null,
        matchPhase: 'idle',
        forceCancelledDuelId: 'duel-99',
      }),
    ).toBe('cancelled');
  });

  it('DP.16 — forceCancelledDuelId with matchPhase="searching": "cancelled" wins', () => {
    // Regression: without this guard, idle+searching defaults to "searching".
    expect(
      derivePhase({
        lastError: null,
        activeDuelId: null,
        matchPhase: 'searching',
        forceCancelledDuelId: 'duel-99',
      }),
    ).toBe('cancelled');
  });

  it('DP.17 — forceCancelledDuelId with lastError: "cancelled" wins', () => {
    // The force-cancelled state is the ultimate truth — a server error
    // arriving from a stale reconnect must not override it.
    expect(
      derivePhase({
        lastError: WsErrorCode.INTERNAL_ERROR,
        activeDuelId: 'duel-42',
        matchPhase: 'matched',
        forceCancelledDuelId: 'duel-99',
      }),
    ).toBe('cancelled');
  });

  it('DP.18 — no forceCancelledDuelId: returns "searching" (default)', () => {
    // Backward compatibility: omitting the field preserves the old default.
    expect(
      derivePhase({
        lastError: null,
        activeDuelId: null,
        matchPhase: 'idle',
      }),
    ).toBe('searching');
  });
});
