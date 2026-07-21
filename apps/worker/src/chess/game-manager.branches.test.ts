import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, PLAYER_C } from '../__tests__/factories/constants.js';
import { logger } from '../logger.js';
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

const TIME_LIMIT = 300_000;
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

describe('ChessGameManager — branch coverage', () => {
  let manager: ChessGameManager;
  let onGameEnd: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.now());
    vi.mocked(logger.error).mockClear();
    const ctx = createManager();
    manager = ctx.manager;
    onGameEnd = ctx.onGameEnd;
  });

  describe('applyMove — clock exhaustion mid-move', () => {
    it('BC-01 white timeout during own move triggers endGameWin with reason timeout', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      vi.advanceTimersByTime(TIME_LIMIT + 1_000);

      const state = manager.applyMove(1n, PLAYER_A, 'e2e4');

      // The would-be move was NOT recorded — clock fired first
      expect(state.whiteTimeMs).toBe(0);
      expect(state.replayLog).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(0);
      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ duelId: 1n, winner: PLAYER_B, reason: 'timeout' }),
      );
    });

    it('BC-02 black timeout during own move triggers endGameWin with reason timeout', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      manager.applyMove(1n, PLAYER_A, 'e2e4');

      vi.advanceTimersByTime(TIME_LIMIT + 1_000);
      const state = manager.applyMove(1n, PLAYER_B, 'e7e5');

      expect(state.blackTimeMs).toBe(0);
      // Sanity: only the white move was recorded
      expect(state.replayLog).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(0);
      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ duelId: 1n, winner: PLAYER_A, reason: 'timeout' }),
      );
    });
  });

  describe('inactive-game guards', () => {
    it('BC-03 handleResign throws when status is "resolving"', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      manager.getGame(1n)!.status = 'resolving';
      expect(() => manager.handleResign(1n, PLAYER_A)).toThrow(/game_not_active/);
    });

    it('BC-04 handleDrawOffer throws when status is "resolved"', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      manager.getGame(1n)!.status = 'resolved';
      expect(() => manager.handleDrawOffer(1n, PLAYER_A)).toThrow(/game_not_active/);
    });

    it('BC-05 handleDrawOffer throws when caller is not in the game', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      expect(() => manager.handleDrawOffer(1n, PLAYER_C)).toThrow('chess:player_not_in_game');
    });

    it('BC-06 handleDrawAccept throws when status is "resolving"', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      manager.getGame(1n)!.status = 'resolving';
      expect(() => manager.handleDrawAccept(1n, PLAYER_A)).toThrow(/game_not_active/);
    });

    it('BC-07 handleDrawAccept throws when caller is not in the game', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      manager.handleDrawOffer(1n, PLAYER_A);
      expect(() => manager.handleDrawAccept(1n, PLAYER_C)).toThrow('chess:player_not_in_game');
    });
  });

  describe('checkGameEnd — terminal states beyond checkmate', () => {
    it('BC-08 stalemate triggers onGameEnd with reason "stalemate"', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      const state = manager.getGame(1n)!;
      // White Kf7, Qg5, Black Kh8. After Qg5-g6 black king h8 has g8/g7 attacked by Kf7,
      // h7 attacked by Qg6 (diagonal), h8 not in check → stalemate.
      state.chess.load('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1');

      manager.applyMove(1n, PLAYER_A, 'g5g6');
      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ winner: null, reason: 'stalemate' }),
      );
    });

    it('BC-09 insufficient material triggers onGameEnd with reason "insufficient_material"', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      const state = manager.getGame(1n)!;
      // White Kg1, Black Ke8 + queen on h1. White Kxh1 → KvK insufficient material.
      state.chess.load('4k3/8/8/8/8/8/8/6Kq w - - 0 1');

      manager.applyMove(1n, PLAYER_A, 'g1h1');
      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ winner: null, reason: 'insufficient_material' }),
      );
    });

    it('BC-10 threefold repetition triggers onGameEnd with reason "threefold_repetition"', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // Knight shuffle: position repeats every 4 ply → 3rd occurrence after 8 plies
      const moves: Array<[`0x${string}`, string]> = [
        [PLAYER_A, 'g1f3'],
        [PLAYER_B, 'g8f6'],
        [PLAYER_A, 'f3g1'],
        [PLAYER_B, 'f6g8'],
        [PLAYER_A, 'g1f3'],
        [PLAYER_B, 'g8f6'],
        [PLAYER_A, 'f3g1'],
        [PLAYER_B, 'f6g8'],
      ];
      for (const [who, uci] of moves) manager.applyMove(1n, who, uci);

      await vi.advanceTimersByTimeAsync(0);
      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ winner: null, reason: 'threefold_repetition' }),
      );
    });

    it('BC-11 fifty-move rule triggers onGameEnd with reason "fifty_moves"', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      const state = manager.getGame(1n)!;
      // Sufficient material, no stalemate, no repetition. Halfmove=99 → next non-pawn,
      // non-capture move hits 100. Black King e8 can move to f8 freely (Kd6 doesn't reach f8).
      state.chess.load('4k3/8/3K4/8/8/8/4R3/8 b - - 99 60');

      manager.applyMove(1n, PLAYER_B, 'e8f8');
      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({ winner: null, reason: 'fifty_moves' }),
      );
    });
  });

  describe('parseUciMove — edge cases', () => {
    beforeEach(() => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
    });

    it('BC-12 rejects invalid file outside a-h', () => {
      expect(() => manager.applyMove(1n, PLAYER_A, 'z2z4')).toThrow(/invalid_move_format/);
    });

    it('BC-13 rejects length-5 UCI with invalid promotion piece', () => {
      expect(() => manager.applyMove(1n, PLAYER_A, 'e7e8x')).toThrow(/invalid_move_format/);
    });

    it('BC-14 accepts legal promotion (e7e8q) and records UCI in replay log', () => {
      // biome-ignore lint/style/noNonNullAssertion: test — game created in beforeEach
      const state = manager.getGame(1n)!;
      // e8 must be empty for the pawn to promote — place black king elsewhere
      state.chess.load('8/4P3/8/3k4/8/8/8/4K3 w - - 0 1');

      const after = manager.applyMove(1n, PLAYER_A, 'e7e8q');

      expect(after.replayLog).toHaveLength(1);
      // biome-ignore lint/style/noNonNullAssertion: length asserted above
      expect(after.replayLog[0]!.move).toBe('e7e8q');
      // Promoted queen on e8 — FEN rank 8 starts with "4Q3" (e-file white queen)
      expect(after.chess.fen().startsWith('4Q3')).toBe(true);
    });
  });

  describe('tickClocks — skip and error paths', () => {
    it('BC-15 skips games whose status is not "active"', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      manager.getGame(1n)!.status = 'resolving';

      vi.advanceTimersByTime(TIME_LIMIT * 2);
      manager.tickClocks();

      expect(onGameEnd).not.toHaveBeenCalled();
    });

    it('BC-16 catches per-game errors and logs without crashing the loop', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      // biome-ignore lint/style/noNonNullAssertion: test — game created above
      const state = manager.getGame(1n)!;
      vi.spyOn(state.chess, 'turn').mockImplementation(() => {
        throw new Error('synthetic_tick_error');
      });

      expect(() => manager.tickClocks()).not.toThrow();
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'chess:tick_game_error',
        expect.objectContaining({ duelId: '1', error: 'synthetic_tick_error' }),
      );
    });
  });

  describe('getGameSnapshot', () => {
    it('BC-17 returns undefined for unknown duelId', () => {
      expect(manager.getGameSnapshot(999n)).toBeUndefined();
    });
  });

  describe('endGame — onGameEnd rejection', () => {
    it('BC-18 logs error and preserves state when callback rejects', async () => {
      const failing = vi.fn().mockRejectedValue(new Error('persistence_failed'));
      const m = new ChessGameManager(
        { chessTimeLimitMs: TIME_LIMIT, chessMaxConcurrentGames: MAX_CONCURRENT },
        failing,
      );
      m.createGame(1n, PLAYER_A, PLAYER_B, false);
      m.handleResign(1n, PLAYER_A);

      // Flush microtasks for the rejected promise (attempt 1 + retry)
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(0);

      // Retry once before giving up — 2 calls total
      expect(failing).toHaveBeenCalledTimes(2);
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'chess:on_game_end_error',
        expect.objectContaining({ duelId: '1', error: 'persistence_failed' }),
      );
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'chess:on_game_end_retry_failed',
        expect.objectContaining({ duelId: '1', attempt: 2, error: 'persistence_failed' }),
      );
      // State preserved for manual recovery — stuck in 'resolving', game still in map
      expect(m.getGame(1n)).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: asserted above
      expect(m.getGame(1n)!.status).toBe('resolving');
    });
  });
});
