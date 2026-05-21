/**
 * practiceReducer.test.ts — state machine transitions, determinism, invariants.
 *
 * AC#1: choosing → playing → result transitions work correctly.
 * AC#5: No fetch/WS/wagmi calls — pure reducer, no side effects.
 *
 * The reducer no longer imports cryptoRandomByte (H1 fix — seed lives in the
 * hook). Tests pass the seed directly via resolveInstantGame(seed). No mocking
 * of the random module is needed here.
 */

import { describe, expect, it } from 'vitest';

// Import AFTER no mock registration needed — reducer is now fully pure
import {
  practiceReducer,
  selectGame,
  resolveInstantGame,
  gameOver,
  restart,
  type PracticeAction,
} from './practiceReducer';
import type { PracticeState } from './types';

// ── Helpers ────────────────────────────────────────────────────────────────

const CHOOSING: PracticeState = { phase: 'choosing' };

// ── Phase transitions ──────────────────────────────────────────────────────

describe('practiceReducer — phase transitions', () => {
  it('PR.1 — initial state is choosing', () => {
    // Reducer called with undefined acts like init
    const state = practiceReducer(undefined, { type: '__INIT__' } as unknown as PracticeAction);
    expect(state.phase).toBe('choosing');
  });

  it('PR.2 — selectGame: choosing → playing with gameId', () => {
    const next = practiceReducer(CHOOSING, selectGame('coin-flip'));
    expect(next.phase).toBe('playing');
    if (next.phase === 'playing') {
      expect(next.gameId).toBe('coin-flip');
    }
  });

  it('PR.3 — selectGame is idempotent: already playing → stays playing (same game)', () => {
    const playing: PracticeState = { phase: 'playing', gameId: 'dice' };
    const next = practiceReducer(playing, selectGame('dice'));
    expect(next.phase).toBe('playing');
    if (next.phase === 'playing') {
      expect(next.gameId).toBe('dice');
    }
  });

  it('PR.4 — gameOver: playing → result', () => {
    const playing: PracticeState = { phase: 'playing', gameId: 'coin-flip' };
    const result = { outcome: 'win' as const, playerResult: 'CARA', opponentResult: 'CRUZ' };
    const next = practiceReducer(playing, gameOver(result));
    expect(next.phase).toBe('result');
    if (next.phase === 'result') {
      expect(next.result.outcome).toBe('win');
      expect(next.result.playerResult).toBe('CARA');
    }
  });

  it('PR.5 — restart: result → choosing', () => {
    const result: PracticeState = {
      phase: 'result',
      gameId: 'dice',
      result: { outcome: 'loss', playerResult: '2', opponentResult: '5' },
    };
    const next = practiceReducer(result, restart());
    expect(next.phase).toBe('choosing');
  });

  it('PR.6 — restart from choosing is a no-op (stays choosing)', () => {
    const next = practiceReducer(CHOOSING, restart());
    expect(next.phase).toBe('choosing');
  });

  it('PR.7 — impossible: gameOver from choosing → stays choosing (guard)', () => {
    const result = { outcome: 'win' as const, playerResult: 'x', opponentResult: 'y' };
    const next = practiceReducer(CHOOSING, gameOver(result));
    expect(next.phase).toBe('choosing');
  });

  it('PR.15 — SELECT_GAME from result is a no-op (spec: result exits only via restart)', () => {
    // Verifies the explicit guard added for M1.
    // Result state must be returned by reference (identity) — no new object.
    const resultState: PracticeState = {
      phase: 'result',
      gameId: 'coin-flip',
      result: { outcome: 'win', playerResult: 'CARA', opponentResult: 'CRUZ' },
    };
    const next = practiceReducer(resultState, selectGame('dice'));
    expect(next).toBe(resultState);
  });
});

// ── Instant game resolution ────────────────────────────────────────────────

describe('practiceReducer — resolveInstantGame', () => {
  it('PR.8 — coin-flip: seed 0n → even → player wins CARA', () => {
    // Seed 0n is even → CARA wins → player (player[0]) wins
    const state = practiceReducer(
      { phase: 'playing', gameId: 'coin-flip' },
      resolveInstantGame(0n),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      expect(state.result.outcome).toBe('win');
      expect(state.result.playerResult).toBe('CARA');
      expect(state.result.opponentResult).toBe('CRUZ');
    }
  });

  it('PR.9 — coin-flip: seed 1n → odd → machine wins', () => {
    // Seed 1n is odd → CRUZ wins → machine (player[1]) wins → player loses
    // Player's side is CARA (loserDisplay), machine's side is CRUZ (winnerDisplay)
    const state = practiceReducer(
      { phase: 'playing', gameId: 'coin-flip' },
      resolveInstantGame(1n),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      expect(state.result.outcome).toBe('loss');
      expect(state.result.playerResult).toBe('CARA');
      expect(state.result.opponentResult).toBe('CRUZ');
    }
  });

  it('PR.10 — dice: seed 5n → p1Roll=6 p2Roll=1 → player wins', () => {
    // dice: p1Roll = (seed % 6n) + 1n = 5n%6n+1n = 6; p2Roll = ((seed>>8n)%6n)+1n = 0+1 = 1
    const state = practiceReducer(
      { phase: 'playing', gameId: 'dice' },
      resolveInstantGame(5n),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      expect(state.result.outcome).toBe('win');
      expect(state.result.playerResult).toBe('6');
      expect(state.result.opponentResult).toBe('1');
    }
  });

  it('PR.11 — resolveInstantGame from choosing is a guard no-op', () => {
    const next = practiceReducer(CHOOSING, resolveInstantGame(0n));
    expect(next.phase).toBe('choosing');
  });

  it('PR.12 — resolveInstantGame from result is a guard no-op', () => {
    const result: PracticeState = {
      phase: 'result',
      gameId: 'coin-flip',
      result: { outcome: 'win', playerResult: 'CARA', opponentResult: 'CRUZ' },
    };
    const next = practiceReducer(result, resolveInstantGame(0n));
    expect(next.phase).toBe('result');
  });

  it('PR.13 — resolveInstantGame for chess/pong is a no-op (interactive games)', () => {
    // Interactive games resolve via gameOver() dispatched by the UI component.
    const state = practiceReducer(
      { phase: 'playing', gameId: 'chess' },
      resolveInstantGame(0n),
    );
    // Should stay in playing — chess is not instant
    expect(state.phase).toBe('playing');
    if (state.phase === 'playing') {
      expect(state.gameId).toBe('chess');
    }
  });
});

// ── Determinism / purity ────────────────────────────────────────────────────

describe('practiceReducer — determinism and purity', () => {
  it('PR.14 — same seed produces same result across two calls (pure + deterministic)', () => {
    const action = resolveInstantGame(0n);
    const state: PracticeState = { phase: 'playing', gameId: 'coin-flip' };

    const r1 = practiceReducer(state, action);
    const r2 = practiceReducer(state, action);

    // Deep equality — same output for same inputs, no hidden state
    expect(r1).toEqual(r2);
  });

  it('PR.16 — reducer produces identical output when called twice with same args (React Strict Mode)', () => {
    // React Strict Mode invokes reducers twice in development to detect impurity.
    // With seed outside the reducer, both invocations must produce the same state.
    const state: PracticeState = { phase: 'playing', gameId: 'dice' };
    const action = resolveInstantGame(42n);

    const first = practiceReducer(state, action);
    const second = practiceReducer(state, action);

    expect(first).toEqual(second);
    // Ensure it actually resolved (not a no-op)
    expect(first.phase).toBe('result');
  });
});
