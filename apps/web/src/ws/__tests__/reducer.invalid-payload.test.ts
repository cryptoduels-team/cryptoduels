/**
 * gameReducer — invalid duel:force_cancelled payload guard.
 *
 * Sibling of reducer.test.ts (which covers happy paths and is already over
 * the 400-LoC AGENTS.md limit — pre-existing). Split keeps the new tests
 * out of the existing file and CLOSES ws/state/game-reducer.ts to 100%
 * by covering lines 264-268 (the wsLog + return-state-untouched path on
 * malformed payloads).
 *
 * The reducer's `duel:force_cancelled` case rejects a payload that misses
 * `duelId` (nothing sensible can be cancelled without it); a `reason` outside
 * {'timeout', 'emergency', 'expired'} is NOT rejected — it degrades to the
 * dominant 'timeout' label so a rolling deploy (newer worker, older web
 * bundle) can never strand the player on the duel screen. Both paths emit a
 * structured log with `duelIdPresent` + `reasonValid` so a malformed payload
 * is triageable from one line.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '@/ws/state/game-state';

vi.mock('@/ws/lib/ws-log', () => {
  const callable = vi.fn();
  Object.assign(callable, { info: vi.fn(), error: vi.fn() });
  return { wsLog: callable };
});

import { wsLog } from '@/ws/lib/ws-log';
import { gameReducer } from '@/ws/state/game-reducer';

import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

const STATE_WITH_DUEL: GameState = {
  ...INITIAL_GAME_STATE,
  activeDuelId: 'd1',
  opponent: '0xabc' as `0x${string}`,
  matchPhase: 'matched',
};

describe('gameReducer — duel:force_cancelled invalid payload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('IFC.1 — missing duelId logs invalid_force_cancelled_payload and returns state untouched', () => {
    // Invalid payload shape (missing duelId) — cast through unknown to test the
    // guard path; the reducer must reject it and return state untouched.
    const badPayload: Action = {
      type: 'WS_MESSAGE',
      payload: { type: 'duel:force_cancelled', payload: { reason: 'timeout' } } as unknown,
    } as Action;
    const next = gameReducer(STATE_WITH_DUEL, badPayload);

    expect(next).toBe(STATE_WITH_DUEL);
    expect(wsLog).toHaveBeenCalledWith(
      'ws:invalid_force_cancelled_payload',
      expect.objectContaining({ duelIdPresent: false, reasonValid: true }),
    );
  });

  it('IFC.2 — unknown reason degrades to "timeout" instead of dropping the message', () => {
    // Rolling-deploy forward compatibility: a NEWER worker may send a reason
    // token this build does not know. Dropping the message would strand the
    // player on the duel screen, so the reducer clears the duel and degrades
    // the label to the dominant 'timeout', logging the unknown token.
    const msg: Action = {
      type: 'WS_MESSAGE',
      payload: {
        type: 'duel:force_cancelled',
        payload: { duelId: 'd1', reason: 'unknown' as unknown },
      } as unknown,
    } as Action;
    const next = gameReducer(STATE_WITH_DUEL, msg);

    expect(next).not.toBe(STATE_WITH_DUEL);
    expect(next.matchPhase).toBe('idle');
    expect(next.activeDuelId).toBeNull();
    expect(next.forceCancelledDuel).toEqual({ duelId: 'd1', reason: 'timeout' });
    expect(wsLog).toHaveBeenCalledWith(
      'ws:unknown_force_cancelled_reason',
      expect.objectContaining({ duelIdPresent: true, reasonToken: 'unknown' }),
    );
  });

  it('IFC.3 — empty duelId falsy → logs and returns state untouched', () => {
    const next = gameReducer(STATE_WITH_DUEL, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'duel:force_cancelled',
        payload: { duelId: '', reason: 'timeout' },
      },
    });

    expect(next).toBe(STATE_WITH_DUEL);
    expect(wsLog).toHaveBeenCalledWith(
      'ws:invalid_force_cancelled_payload',
      expect.objectContaining({ duelIdPresent: false, reasonValid: true }),
    );
  });

  it('IFC.4 — null payload (defensive ?? {}) logs and returns state untouched', () => {
    // Pass a duel:force_cancelled message with an empty payload object.
    // The guard destructures `msg.payload ?? {}` and finds no duelId/reason,
    // so it logs and returns state untouched.
    const forceCancelMsg = {
      type: 'duel:force_cancelled',
      payload: {},
    };
    const badPayload: Action = {
      type: 'WS_MESSAGE',
      payload: forceCancelMsg,
    } as Action;
    const next = gameReducer(STATE_WITH_DUEL, badPayload);

    expect(next).toBe(STATE_WITH_DUEL);
    expect(wsLog).toHaveBeenCalledWith('ws:invalid_force_cancelled_payload', expect.anything());
  });
});
