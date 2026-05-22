/**
 * Tests for shouldRejoinQueue — the reconnect re-announce decision.
 *
 * Regression: after a WebSocket drop + reconnect, the worker removes the player
 * from the matchmaking queue once its grace period elapses. A silent reconnect
 * therefore leaves the client showing "searching" while the server holds no
 * queue entry — the player never matches and, as the socket keeps dropping,
 * sees the "Conectando al servidor…" + re-Sign-in loop. shouldRejoinQueue
 * detects the rising edge back into 'connected' and re-announces the join.
 */

import { describe, expect, it } from 'vitest';
import { shouldRejoinQueue } from './should-rejoin-queue';

describe('shouldRejoinQueue', () => {
  it('re-joins on a reconnect while still searching', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'authenticating',
        state: 'connected',
        hasJoined: true,
        matchPhase: 'searching',
      }),
    ).toBe(true);
  });

  it('re-joins when the rising edge comes straight from reconnecting', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'reconnecting',
        state: 'connected',
        hasJoined: true,
        matchPhase: 'searching',
      }),
    ).toBe(true);
  });

  it('does NOT re-join on the first connect (initial join handles it)', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'authenticating',
        state: 'connected',
        hasJoined: false,
        matchPhase: 'idle',
      }),
    ).toBe(false);
  });

  it('does NOT re-join without a rising edge (already connected)', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'connected',
        state: 'connected',
        hasJoined: true,
        matchPhase: 'searching',
      }),
    ).toBe(false);
  });

  it('does NOT re-join while the socket is not yet connected', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'disconnected',
        state: 'reconnecting',
        hasJoined: true,
        matchPhase: 'searching',
      }),
    ).toBe(false);
  });

  it('does NOT re-join during a pending match (own PENDING_TIMEOUT recovery)', () => {
    expect(
      shouldRejoinQueue({
        prevState: 'reconnecting',
        state: 'connected',
        hasJoined: true,
        matchPhase: 'pending',
      }),
    ).toBe(false);
  });

  it('does NOT re-join once a duel is matched or idle', () => {
    for (const matchPhase of ['matched', 'resolving', 'resolved', 'idle', 'offered'] as const) {
      expect(
        shouldRejoinQueue({
          prevState: 'reconnecting',
          state: 'connected',
          hasJoined: true,
          matchPhase,
        }),
      ).toBe(false);
    }
  });
});
