/**
 * practiceReducer.test.ts — state machine transitions, determinism, invariants.
 *
 * AC#1: choosing → playing → result transitions work correctly.
 * AC#5: No fetch/WS/wagmi calls — pure reducer, no side effects.
 *
 * Seed generation: mocked via cryptoRandomByte (4 bytes → 32-bit bigint).
 * RED phase: practiceReducer.ts does not exist yet.
 */

import { describe, expect, it, vi } from 'vitest';

const { cryptoRandomByteSpy } = vi.hoisted(() => ({
  cryptoRandomByteSpy: vi.fn<[], number>(),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: cryptoRandomByteSpy,
  cryptoRandomInt: vi.fn(),
  cryptoRandomFloat: vi.fn(),
  cryptoRandomSignedFloat: vi.fn(),
}));

// Import AFTER mock registration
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

function mockBytes(...bytes: number[]): void {
  cryptoRandomByteSpy.mockReset();
  for (const b of bytes) {
    cryptoRandomByteSpy.mockReturnValueOnce(b);
  }
}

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
  it('PR.8 — coin-flip: mocked bytes 0,0,0,0 → even seed → player wins CARA', () => {
    // 4 bytes → seed bigint: 0x00000000 = 0n → even → CARA wins
    mockBytes(0, 0, 0, 0);
    const state = practiceReducer(
      { phase: 'playing', gameId: 'coin-flip' },
      resolveInstantGame(),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      // Player is player[0], machine is player[1].
      // Seed 0n is even → CARA wins → player wins.
      expect(state.result.outcome).toBe('win');
      expect(state.result.playerResult).toBe('CARA');
      expect(state.result.opponentResult).toBe('CRUZ');
    }
  });

  it('PR.9 — coin-flip: bytes 1,0,0,0 → odd seed → machine wins', () => {
    // seed = 1n → odd → CRUZ wins → machine (player[1]) wins
    // Player[0] = 'tú' → side CARA → loserId='tú' → loserDisplay='CARA'
    // Player[1] = 'máquina' → side CRUZ → winnerId='máquina' → winnerDisplay='CRUZ'
    // playerResult = loserDisplay = 'CARA' (player's side)
    // opponentResult = winnerDisplay = 'CRUZ' (machine's side)
    mockBytes(1, 0, 0, 0);
    const state = practiceReducer(
      { phase: 'playing', gameId: 'coin-flip' },
      resolveInstantGame(),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      expect(state.result.outcome).toBe('loss');
      expect(state.result.playerResult).toBe('CARA');
      expect(state.result.opponentResult).toBe('CRUZ');
    }
  });

  it('PR.10 — dice: mocked bytes → p1Roll=6 p2Roll=1 → player wins', () => {
    // dice seed extraction: p1Roll = (seed % 6n) + 1n, p2Roll = ((seed >> 8n) % 6n) + 1n
    // We want p1Roll=6 → seed%6 must be 5 → byte0=5
    // We want p2Roll=1 → (seed>>8)%6 must be 0 → byte1=0
    // bytes: [5, 0, 0, 0] → seed = 5n (p1=6, p2=1)
    mockBytes(5, 0, 0, 0);
    const state = practiceReducer(
      { phase: 'playing', gameId: 'dice' },
      resolveInstantGame(),
    );
    expect(state.phase).toBe('result');
    if (state.phase === 'result') {
      expect(state.result.outcome).toBe('win');
      expect(state.result.playerResult).toBe('6');
      expect(state.result.opponentResult).toBe('1');
    }
  });

  it('PR.11 — resolveInstantGame from choosing is a guard no-op', () => {
    const next = practiceReducer(CHOOSING, resolveInstantGame());
    expect(next.phase).toBe('choosing');
  });

  it('PR.12 — resolveInstantGame from result is a guard no-op', () => {
    const result: PracticeState = {
      phase: 'result',
      gameId: 'coin-flip',
      result: { outcome: 'win', playerResult: 'CARA', opponentResult: 'CRUZ' },
    };
    const next = practiceReducer(result, resolveInstantGame());
    expect(next.phase).toBe('result');
  });

  it('PR.13 — resolveInstantGame for chess/pong is a no-op (interactive games)', () => {
    // Interactive games resolve via gameOver() dispatched by the UI component.
    const state = practiceReducer(
      { phase: 'playing', gameId: 'chess' },
      resolveInstantGame(),
    );
    // Should stay in playing — chess is not instant
    expect(state.phase).toBe('playing');
    if (state.phase === 'playing') {
      expect(state.gameId).toBe('chess');
    }
  });
});

// ── Determinism ────────────────────────────────────────────────────────────

describe('practiceReducer — determinism', () => {
  it('PR.14 — same mocked bytes produce same result across calls', () => {
    mockBytes(0, 0, 0, 0);
    const r1 = practiceReducer({ phase: 'playing', gameId: 'coin-flip' }, resolveInstantGame());
    mockBytes(0, 0, 0, 0);
    const r2 = practiceReducer({ phase: 'playing', gameId: 'coin-flip' }, resolveInstantGame());

    expect(r1).toEqual(r2);
  });
});
