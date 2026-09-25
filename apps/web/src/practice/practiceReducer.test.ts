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
  gameOver,
  type PracticeAction,
  practiceReducer,
  resolveInstantGame,
  restart,
  selectGame,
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

  it('PR.9 — coin-flip: outcome follows canonical assignment — (seed >> 8n) % 2n === 0n → player wins', () => {
    // The shared CoinFlipPlugin resolves via getAssignment (face + holder) + resolve.
    // p1 wins when (seed >> 8n) % 2n === 0n, regardless of face value.
    // Even seeds in the 0..511 range → p1 wins; 256..511 → p2 wins.
    const playerWins = [0n, 2n, 512n];
    const playerLoses = [256n, 257n, 768n];
    for (const seed of playerWins) {
      const state = practiceReducer(
        { phase: 'playing', gameId: 'coin-flip' },
        resolveInstantGame(seed),
      );
      expect(state.phase).toBe('result');
      if (state.phase === 'result') {
        expect(state.result.outcome).toBe('win');
      }
    }
    for (const seed of playerLoses) {
      const state = practiceReducer(
        { phase: 'playing', gameId: 'coin-flip' },
        resolveInstantGame(seed),
      );
      expect(state.phase).toBe('result');
      if (state.phase === 'result') {
        expect(state.result.outcome).toBe('loss');
      }
    }
  });

  it('PR.10 — dice: distinctPair assigns distinct rolls 1–6; winner has higher roll', () => {
    // The shared DicePlugin uses distinctPair(seed, 6n) to assign rolls.
    // Both values are in range 1-6 and are always distinct (no tie possible).
    // The player with the higher roll wins.
    // Test seeds that produce different outcomes to verify the rule.
    // seed 0n: pairs=30, n=0, first=0, second=1 → [0,1] → display [1,2] → p2 wins
    // seed 5n: pairs=30, n=5, first=1, second=0 → [1,0] → display [2,1] → p1 wins
    // seed 15n: pairs=30, n=15, first=3, second=0 → [3,0] → display [4,1] → p1 wins
    // seed 25n: pairs=30, n=25, first=5, second=0 → [5,0] → display [6,1] → p1 wins
    for (const [seed, expectedOutcome] of [
      [0n, 'loss'] as const,
      [5n, 'win'] as const,
      [15n, 'win'] as const,
      [25n, 'win'] as const,
    ]) {
      const state = practiceReducer({ phase: 'playing', gameId: 'dice' }, resolveInstantGame(seed));
      expect(state.phase).toBe('result');
      if (state.phase === 'result') {
        expect(state.result.outcome).toBe(expectedOutcome);
        // Values are always in 1..6 and distinct
        const p1 = Number.parseInt(state.result.playerResult, 10);
        const p2 = Number.parseInt(state.result.opponentResult, 10);
        expect(p1).toBeGreaterThanOrEqual(1);
        expect(p1).toBeLessThanOrEqual(6);
        expect(p2).toBeGreaterThanOrEqual(1);
        expect(p2).toBeLessThanOrEqual(6);
        expect(p1).not.toBe(p2);
        // Higher roll always wins
        if (expectedOutcome === 'win') {
          expect(p1).toBeGreaterThan(p2);
        } else {
          expect(p1).toBeLessThan(p2);
        }
      }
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
    const state = practiceReducer({ phase: 'playing', gameId: 'chess' }, resolveInstantGame(0n));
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
