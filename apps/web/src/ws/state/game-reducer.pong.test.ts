/**
 * T25 — pong message handlers in gameReducer.
 *
 * Tests for:
 *   - pong:game_start  → pendingPongGameStart buffering (state machine guards)
 *   - pong:opponent_disconnected → pongOpponentDisconnect (timestamp-based)
 *   - pong:opponent_reconnected → clear pongOpponentDisconnect
 *   - pong:game_over   → clear both pong fields (same duelId)
 *   - RESET_MATCH / duel:force_cancelled / CLEAR_PENDING_PONG_GAME_START clear
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

function wsMsg(payload: ServerMessage) {
  return { type: 'WS_MESSAGE', payload } as const;
}

/** Minimal matched state for a given duelId. */
function matchedState(duelId: string): GameState {
  return {
    ...INITIAL_GAME_STATE,
    matchPhase: 'matched',
    activeDuelId: duelId,
  };
}

const DUEL_ID = 'duel-abc-123';

/** Minimal valid pong:game_start payload. */
const GAME_START_PAYLOAD = {
  duelId: DUEL_ID,
  side: 'left' as const,
  opponentAddress: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
  seed: 42,
  fieldDimensions: { width: 800 as const, height: 500 as const },
  paddleConfig: { width: 10, height: 60, margin: 12, maxSpeed: 400 },
  ballConfig: { size: 8, initialSpeed: 200, maxSpeed: 600, speedIncrement: 20 },
  pointsToWin: 5 as const,
  gameDurationMs: 60_000 as const,
  snapshotRateHz: 30 as const,
  serverTimeMs: 1000,
};

// ---------------------------------------------------------------------------
// pong:game_start
// ---------------------------------------------------------------------------

describe('gameReducer — pong:game_start', () => {
  it('populated all fields when matched + same duelId', () => {
    const state = matchedState(DUEL_ID);
    const next = gameReducer(
      state,
      wsMsg({ type: 'pong:game_start', correlationId: 'c1', payload: GAME_START_PAYLOAD }),
    );
    const p = next.pendingPongGameStart;
    expect(p).not.toBeNull();
    expect(p?.duelId).toBe(DUEL_ID);
    expect(p?.side).toBe('left');
    expect(p?.opponentAddress).toBe('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');
    expect(p?.seed).toBe(42);
    expect(p?.fieldDimensions).toEqual({ width: 800, height: 500 });
    expect(p?.paddleConfig).toEqual({ width: 10, height: 60, margin: 12, maxSpeed: 400 });
    expect(p?.ballConfig).toEqual({
      size: 8,
      initialSpeed: 200,
      maxSpeed: 600,
      speedIncrement: 20,
    });
    expect(p?.pointsToWin).toBe(5);
    expect(p?.gameDurationMs).toBe(60_000);
    expect(p?.snapshotRateHz).toBe(30);
    expect(p?.serverTimeMs).toBe(1000);
  });

  it('ignored when matchPhase is idle', () => {
    const state: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle' };
    const next = gameReducer(
      state,
      wsMsg({ type: 'pong:game_start', correlationId: 'c1', payload: GAME_START_PAYLOAD }),
    );
    expect(next.pendingPongGameStart).toBeNull();
  });

  it('ignored when duelId does not match activeDuelId', () => {
    const state = matchedState('other-duel');
    const next = gameReducer(
      state,
      wsMsg({ type: 'pong:game_start', correlationId: 'c1', payload: GAME_START_PAYLOAD }),
    );
    expect(next.pendingPongGameStart).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// pong:opponent_disconnected
// ---------------------------------------------------------------------------

describe('gameReducer — pong:opponent_disconnected', () => {
  const FAKE_NOW = 1_700_000_000_000;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FAKE_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sets pongOpponentDisconnect to the wire payload (no clock read)', () => {
    const state = matchedState(DUEL_ID);
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:opponent_disconnected',
        correlationId: 'c2',
        payload: { duelId: DUEL_ID, graceMs: 5000 },
      }),
    );
    expect(next.pongOpponentDisconnect).toEqual({ duelId: DUEL_ID, graceMs: 5000 });
  });

  it('second message replaces the stored disconnect payload', () => {
    const state = matchedState(DUEL_ID);
    const first = gameReducer(
      state,
      wsMsg({
        type: 'pong:opponent_disconnected',
        correlationId: 'c2',
        payload: { duelId: DUEL_ID, graceMs: 5000 },
      }),
    );
    const second = gameReducer(
      first,
      wsMsg({
        type: 'pong:opponent_disconnected',
        correlationId: 'c3',
        payload: { duelId: DUEL_ID, graceMs: 5000 },
      }),
    );
    expect(second.pongOpponentDisconnect).toEqual({ duelId: DUEL_ID, graceMs: 5000 });
  });

  it('ignored when activeDuelId does not match', () => {
    const state = matchedState('other-duel');
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:opponent_disconnected',
        correlationId: 'c2',
        payload: { duelId: DUEL_ID, graceMs: 5000 },
      }),
    );
    expect(next.pongOpponentDisconnect).toBeNull();
  });

  it('INV-Determinism — same message reduced twice is deep-equal regardless of wall clock', () => {
    // The reducer must be pure: reducing the same pong:opponent_disconnected at
    // two different wall-clock instants must produce identical state (no Date.now leak).
    const state = matchedState(DUEL_ID);
    const msg = wsMsg({
      type: 'pong:opponent_disconnected',
      correlationId: 'c2',
      payload: { duelId: DUEL_ID, graceMs: 5000 },
    });
    const a = gameReducer(state, msg);
    vi.advanceTimersByTime(5000);
    const b = gameReducer(state, msg);
    expect(b).toEqual(a);
  });
});

// ---------------------------------------------------------------------------
// pong:opponent_reconnected
// ---------------------------------------------------------------------------

describe('gameReducer — pong:opponent_reconnected', () => {
  it('clears pongOpponentDisconnect', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pongOpponentDisconnect: { duelId: DUEL_ID, graceMs: 5000 },
    };
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:opponent_reconnected',
        correlationId: 'c4',
        payload: { duelId: DUEL_ID },
      }),
    );
    expect(next.pongOpponentDisconnect).toBeNull();
  });

  it('ignored when activeDuelId does not match', () => {
    const DISCONNECT = { duelId: DUEL_ID, graceMs: 5000 as const };
    const state: GameState = {
      ...matchedState('other-duel'),
      pongOpponentDisconnect: DISCONNECT,
    };
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:opponent_reconnected',
        correlationId: 'c4',
        payload: { duelId: DUEL_ID },
      }),
    );
    expect(next.pongOpponentDisconnect).toEqual(DISCONNECT);
  });
});

// ---------------------------------------------------------------------------
// pong:game_over clears pong fields
// ---------------------------------------------------------------------------

describe('gameReducer — pong:game_over', () => {
  it('clears pongOpponentDisconnect on same duelId', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pongOpponentDisconnect: { duelId: DUEL_ID, graceMs: 5000 },
    };
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:game_over',
        correlationId: 'c5',
        payload: {
          duelId: DUEL_ID,
          winner: 'p1',
          reason: 'points',
          replayHash: '0xaabbcc' as `0x${string}`,
          finalScore: { p1: 5, p2: 3 },
          finalReason: 'Duelo resuelto en cadena',
        },
      }),
    );
    expect(next.pongOpponentDisconnect).toBeNull();
  });

  it('does NOT regress matchPhase', () => {
    const state = matchedState(DUEL_ID);
    const next = gameReducer(
      state,
      wsMsg({
        type: 'pong:game_over',
        correlationId: 'c5',
        payload: {
          duelId: DUEL_ID,
          winner: 'p1',
          reason: 'points',
          replayHash: '0xaabbcc' as `0x${string}`,
          finalScore: { p1: 5, p2: 3 },
          finalReason: 'Duelo resuelto en cadena',
        },
      }),
    );
    expect(next.matchPhase).toBe('matched');
  });
});

// ---------------------------------------------------------------------------
// RESET_MATCH
// ---------------------------------------------------------------------------

describe('gameReducer — RESET_MATCH clears pong fields', () => {
  it('clears both pong fields', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pendingPongGameStart: GAME_START_PAYLOAD,
      pongOpponentDisconnect: { duelId: DUEL_ID, graceMs: 5000 },
    };
    const next = gameReducer(state, { type: 'RESET_MATCH' });
    expect(next.pendingPongGameStart).toBeNull();
    expect(next.pongOpponentDisconnect).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// duel:force_cancelled
// ---------------------------------------------------------------------------

describe('gameReducer — duel:force_cancelled clears pong fields', () => {
  it('clears both pong fields', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pendingPongGameStart: GAME_START_PAYLOAD,
      pongOpponentDisconnect: { duelId: DUEL_ID, graceMs: 5000 },
    };
    const next = gameReducer(
      state,
      wsMsg({ type: 'duel:force_cancelled', payload: { duelId: DUEL_ID, reason: 'emergency' } }),
    );
    expect(next.pendingPongGameStart).toBeNull();
    expect(next.pongOpponentDisconnect).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// CLEAR_PENDING_PONG_GAME_START
// ---------------------------------------------------------------------------

describe('gameReducer — CLEAR_PENDING_PONG_GAME_START', () => {
  it('clears pendingPongGameStart', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pendingPongGameStart: GAME_START_PAYLOAD,
    };
    const next = gameReducer(state, { type: 'CLEAR_PENDING_PONG_GAME_START' });
    expect(next.pendingPongGameStart).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// duel:force_cancelled — reason 'expired' (ADR-0021)
// ---------------------------------------------------------------------------

describe('gameReducer — duel:force_cancelled accepts reason expired', () => {
  it('clears the active duel for a reason expired payload (ADR-0021)', () => {
    const state: GameState = {
      ...matchedState(DUEL_ID),
      pendingPongGameStart: GAME_START_PAYLOAD,
    };
    const next = gameReducer(
      state,
      wsMsg({ type: 'duel:force_cancelled', payload: { duelId: DUEL_ID, reason: 'expired' } }),
    );
    expect(next.activeDuelId).toBeNull();
    expect(next.matchPhase).toBe('idle');
    expect(next.forceCancelledDuel).toEqual({ duelId: DUEL_ID, reason: 'expired' });
  });

  it('degrades an UNKNOWN reason token to "emergency" (rolling-deploy forward compat)', () => {
    // A newer worker may send a reason token this web build does not know.
    // The player must never be left stuck on the duel screen: fall back to
    // the dominant 'emergency' label instead of dropping the message.
    // NOTE: 'timeout' was removed as a productive wire token.
    const state: GameState = matchedState(DUEL_ID);
    const next = gameReducer(
      state,
      wsMsg({
        type: 'duel:force_cancelled',
        payload: { duelId: DUEL_ID, reason: 'future_token' as never },
      }),
    );
    expect(next.activeDuelId).toBeNull();
    expect(next.forceCancelledDuel).toEqual({ duelId: DUEL_ID, reason: 'emergency' });
  });

  it('still requires a duelId', () => {
    const state: GameState = matchedState(DUEL_ID);
    const next = gameReducer(
      state,
      wsMsg({ type: 'duel:force_cancelled', payload: { duelId: '', reason: 'emergency' } }),
    );
    // Unchanged — invalid payload absorbed.
    expect(next).toBe(state);
  });
});
