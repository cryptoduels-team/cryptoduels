/**
 * RED tests — Finding #2: Chess clock double-deduction on invalid moves.
 *
 * Current bug (game-manager.ts:103-121): clock is deducted BEFORE UCI
 * parse (line 124) and chess.js legality check (line 130). An invalid move
 * throws after deduction but BEFORE `state.lastMoveTimestamp = now` (line
 * 142). The next valid move computes elapsed against the stale timestamp,
 * doubling the debit for the gap already charged.
 *
 * Desired behavior: clock and lastMoveTimestamp must remain unchanged when
 * applyMove throws for any invalid/illegal move.
 *
 * chess.js v1.4.0 confirmed:
 *   - `chess.moves({verbose:true})` returns objects with a `lan` field
 *     (e.g., "e2e4") — use this for pre-validation without board mutation.
 *   - `chess.move({from, to})` throws "Invalid move" for illegal inputs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { ChessGameManager } from './game-manager.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const TIME_LIMIT = 60_000; // 60 seconds — easy arithmetic
const MAX_CONCURRENT = 10;

function createManager(onGameEnd = vi.fn().mockResolvedValue(undefined)) {
  return {
    manager: new ChessGameManager(
      { chessTimeLimitMs: TIME_LIMIT, chessMaxConcurrentGames: MAX_CONCURRENT },
      onGameEnd,
    ),
    onGameEnd,
  };
}

// ── Finding #2.1 ──────────────────────────────────────────────────────────────

describe('Chess clock — invalid UCI format does not deduct time', () => {
  let manager: ChessGameManager;
  let t0: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Date.now();
    vi.setSystemTime(t0); // pin t0 so createGame captures it as lastMoveTimestamp
    const ctx = createManager();
    manager = ctx.manager;
    manager.createGame(1n, PLAYER_A, PLAYER_B, false);
  });

  /**
   * RED: current code deducts clock before parsing. After 5s, submitting
   * "garbage" (invalid UCI format) throws but leaves whiteTimeMs at 55000
   * instead of 60000.
   */
  it('CK-1: invalid UCI move does NOT deduct from clock NOR update lastMoveTimestamp', () => {
    vi.setSystemTime(t0 + 5_000);

    expect(() => manager.applyMove(1n, PLAYER_A, 'garbage')).toThrow();

    const state = manager.getGame(1n)!;
    // RED: current code already deducted 5s → whiteTimeMs = 55000
    expect(state.whiteTimeMs).toBe(TIME_LIMIT); // must be unchanged
    expect(state.lastMoveTimestamp).toBe(t0); // must be unchanged
  });
});

// ── Finding #2.2 ──────────────────────────────────────────────────────────────

describe('Chess clock — illegal-but-parseable move does not deduct time', () => {
  let manager: ChessGameManager;
  let t0: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Date.now();
    vi.setSystemTime(t0);
    const ctx = createManager();
    manager = ctx.manager;
    manager.createGame(1n, PLAYER_A, PLAYER_B, false);
  });

  /**
   * RED: "a1a8" is a valid UCI format (4 chars, valid squares) but is
   * an illegal first move. Current code deducts clock before chess.js
   * rejects the move.
   */
  it('CK-2: illegal-but-parseable move (a1a8) does NOT deduct from clock NOR update timestamp', () => {
    vi.setSystemTime(t0 + 5_000);

    expect(() => manager.applyMove(1n, PLAYER_A, 'a1a8')).toThrow();

    const state = manager.getGame(1n)!;
    // RED: current code deducts 5s before legality check → whiteTimeMs = 55000
    expect(state.whiteTimeMs).toBe(TIME_LIMIT);
    expect(state.lastMoveTimestamp).toBe(t0);
  });
});

// ── Finding #2.3 ──────────────────────────────────────────────────────────────

describe('Chess clock — sequence of failed attempts debits only actual elapsed time', () => {
  let manager: ChessGameManager;
  let t0: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Date.now();
    vi.setSystemTime(t0);
    const ctx = createManager();
    manager = ctx.manager;
    manager.createGame(1n, PLAYER_A, PLAYER_B, false);
  });

  /**
   * RED: on current code, each failed attempt deducts from the clock
   * using stale elapsed (since lastMoveTimestamp is never updated on
   * failed moves). By the time a valid move arrives at t0+8000, the
   * clock has already lost 3s + 5s = 8s extra → balance = 60000 - 16000
   * = 44000, not the correct 52000 (60000 - 8000 total elapsed).
   */
  it('CK-3: three failed attempts before valid move debit only 8s total (not 8+5+3)', () => {
    // t0+3000: invalid UCI → must not deduct
    vi.setSystemTime(t0 + 3_000);
    expect(() => manager.applyMove(1n, PLAYER_A, 'garbage')).toThrow();
    expect(manager.getGame(1n)?.whiteTimeMs).toBe(TIME_LIMIT); // RED if 57000

    // t0+5000: illegal parseable → must not deduct
    vi.setSystemTime(t0 + 5_000);
    expect(() => manager.applyMove(1n, PLAYER_A, 'a1a8')).toThrow();
    expect(manager.getGame(1n)?.whiteTimeMs).toBe(TIME_LIMIT); // RED if 55000

    // t0+8000: valid move → deducts 8s from t0 (lastMoveTimestamp still = t0)
    vi.setSystemTime(t0 + 8_000);
    const state = manager.applyMove(1n, PLAYER_A, 'e2e4');

    // Correct: 60000 - 8000 = 52000
    // Current buggy: 60000 - 5000 (first gap) - 5000 (second gap after stale ts) - ...
    expect(state.whiteTimeMs).toBe(TIME_LIMIT - 8_000);
    expect(state.lastMoveTimestamp).toBe(t0 + 8_000);
  });
});

// ── Finding #2.4 — passing baseline ──────────────────────────────────────────

describe('Chess clock — valid move baseline (must stay green)', () => {
  let manager: ChessGameManager;
  let _onGameEnd: ReturnType<typeof vi.fn>;
  let t0: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Date.now();
    vi.setSystemTime(t0);
    const ctx = createManager();
    manager = ctx.manager;
    _onGameEnd = ctx.onGameEnd;
    manager.createGame(1n, PLAYER_A, PLAYER_B, false);
  });

  it('CK-4: valid move within budget debits elapsed and updates lastMoveTimestamp', () => {
    vi.setSystemTime(t0 + 10_000);
    const state = manager.applyMove(1n, PLAYER_A, 'e2e4');

    expect(state.whiteTimeMs).toBe(TIME_LIMIT - 10_000);
    expect(state.lastMoveTimestamp).toBe(t0 + 10_000);
    expect(state.replayLog).toHaveLength(1);
  });
});

// ── Finding #2.5 — timeout baseline (must stay green post-fix) ───────────────

describe('Chess clock — timeout path works after validation (must stay green)', () => {
  let manager: ChessGameManager;
  let onGameEnd: ReturnType<typeof vi.fn>;
  let t0: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t0 = Date.now();
    vi.setSystemTime(t0);
    const ctx = createManager();
    manager = ctx.manager;
    onGameEnd = ctx.onGameEnd;
    manager.createGame(1n, PLAYER_A, PLAYER_B, false);
  });

  /**
   * Baseline: when a valid move arrives after the clock budget is exhausted
   * the timeout path triggers correctly. The move itself must pass parse +
   * legality before the timeout decision, so this test verifies the post-fix
   * order still fires endGameWin.
   */
  it('CK-5: valid move after budget exceeded triggers timeout win for opponent', async () => {
    vi.setSystemTime(t0 + TIME_LIMIT + 1_000); // past white's budget
    manager.applyMove(1n, PLAYER_A, 'e2e4'); // valid move format+legality, but clock expired

    await vi.advanceTimersByTimeAsync(0);

    expect(onGameEnd).toHaveBeenCalledWith(
      expect.objectContaining({
        duelId: 1n,
        winner: PLAYER_B, // black wins — white timed out
        reason: 'timeout',
      }),
    );
  });
});
