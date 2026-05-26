/**
 * ChessGameManager unit tests — server-authoritative game state and clock.
 *
 * Tests cover: game creation, move validation, resign, draw offers,
 * clock ticking, replay hash, and cleanup.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, PLAYER_C } from '../__tests__/factories/constants.js';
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

const TIME_LIMIT = 300_000; // 5 minutes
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

describe('ChessGameManager', () => {
  let manager: ChessGameManager;
  let onGameEnd: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    const ctx = createManager();
    manager = ctx.manager;
    onGameEnd = ctx.onGameEnd;
  });

  // ── Game Creation ──────────────────────────────────────────────────

  describe('createGame', () => {
    it('creates game with correct initial state', () => {
      const state = manager.createGame(1n, PLAYER_A, PLAYER_B, false);

      expect(state.duelId).toBe(1n);
      expect(state.whiteAddress).toBe(PLAYER_A);
      expect(state.blackAddress).toBe(PLAYER_B);
      expect(state.whiteTimeMs).toBe(TIME_LIMIT);
      expect(state.blackTimeMs).toBe(TIME_LIMIT);
      expect(state.status).toBe('active');
      expect(state.replayLog).toEqual([]);
      expect(state.drawOfferedBy).toBeNull();
      // FEN should be the standard starting position
      expect(state.chess.fen()).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    });

    it('rejects duplicate duelId', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      expect(() => manager.createGame(1n, PLAYER_A, PLAYER_B, false)).toThrow(
        'chess:game_already_exists:1',
      );
    });

    it('rejects when max concurrent games reached', () => {
      const limitedManager = new ChessGameManager(
        { chessTimeLimitMs: TIME_LIMIT, chessMaxConcurrentGames: 1 },
        vi.fn().mockResolvedValue(undefined),
      );
      // First game OK
      const addr1 = '0x0000000000000000000000000000000000000001' as `0x${string}`;
      const addr2 = '0x0000000000000000000000000000000000000002' as `0x${string}`;
      limitedManager.createGame(1n, addr1, addr2, false);

      const addr3 = '0x0000000000000000000000000000000000000003' as `0x${string}`;
      const addr4 = '0x0000000000000000000000000000000000000004' as `0x${string}`;
      expect(() => limitedManager.createGame(2n, addr3, addr4, false)).toThrow(
        'chess:max_concurrent_games_reached',
      );
    });

    it('registers both players in playerToGame lookup', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      expect(manager.hasActiveGame(PLAYER_A)).toBe(true);
      expect(manager.hasActiveGame(PLAYER_B)).toBe(true);
      expect(manager.hasActiveGame(PLAYER_C)).toBe(false);
    });
  });

  // ── Apply Move ─────────────────────────────────────────────────────

  describe('applyMove', () => {
    beforeEach(() => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
    });

    it('legal move updates FEN and appends to replay log', () => {
      const state = manager.applyMove(1n, PLAYER_A, 'e2e4');

      // FEN after 1.e4 has the pawn on e4 (4P3 in rank 4)
      expect(state.chess.fen()).toContain('4P3');
      expect(state.replayLog).toHaveLength(1);
      // biome-ignore lint/style/noNonNullAssertion: test — replayLog verified to have length 1 above
      expect(state.replayLog[0]!.move).toBe('e2e4');
    });

    it('throws on wrong player turn', () => {
      // It's white's turn (PLAYER_A), PLAYER_B can't move
      expect(() => manager.applyMove(1n, PLAYER_B, 'e7e5')).toThrow('chess:not_your_turn');
    });

    it('throws on illegal move', () => {
      // e2e5 is not a legal pawn move from starting position
      // Pre-validation via chess.moves({verbose:true}) detects illegality before clock deduction
      expect(() => manager.applyMove(1n, PLAYER_A, 'e2e5')).toThrow('chess:illegal_move:e2e5');
    });

    it('throws on invalid UCI format', () => {
      expect(() => manager.applyMove(1n, PLAYER_A, 'xx')).toThrow('chess:invalid_move_format:xx');
    });

    it('clears pending draw offer when player moves', () => {
      // Offer draw as PLAYER_A (white)
      manager.handleDrawOffer(1n, PLAYER_A);
      // biome-ignore lint/style/noNonNullAssertion: test — game created in beforeEach
      const stateBefore = manager.getGame(1n)!;
      expect(stateBefore.drawOfferedBy).toBe(PLAYER_A);

      // PLAYER_A moves instead of waiting for draw response
      manager.applyMove(1n, PLAYER_A, 'e2e4');
      // biome-ignore lint/style/noNonNullAssertion: test — game created in beforeEach
      const stateAfter = manager.getGame(1n)!;
      expect(stateAfter.drawOfferedBy).toBeNull();
    });

    it('decrements clock for moving player', () => {
      // Advance time by 1 second, then move
      vi.advanceTimersByTime(1_000);
      const state = manager.applyMove(1n, PLAYER_A, 'e2e4');

      // White's clock should be reduced by ~1000ms
      expect(state.whiteTimeMs).toBeLessThan(TIME_LIMIT);
      // Black's clock should be untouched
      expect(state.blackTimeMs).toBe(TIME_LIMIT);
    });

    it('checkmate triggers onGameEnd with correct winner', async () => {
      // Play Fool's mate: 1.f3 e5 2.g4 Qh4#
      manager.applyMove(1n, PLAYER_A, 'f2f3'); // white f3
      manager.applyMove(1n, PLAYER_B, 'e7e5'); // black e5
      manager.applyMove(1n, PLAYER_A, 'g2g4'); // white g4
      manager.applyMove(1n, PLAYER_B, 'd8h4'); // black Qh4# — checkmate!

      // onGameEnd is called asynchronously via Promise
      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: 1n,
          winner: PLAYER_B, // black wins
          reason: 'checkmate',
        }),
      );
    });
  });

  // ── Resign ─────────────────────────────────────────────────────────

  describe('handleResign', () => {
    beforeEach(() => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
    });

    it('resigning player loses, opponent wins', async () => {
      manager.handleResign(1n, PLAYER_A);

      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: 1n,
          winner: PLAYER_B,
          reason: 'resign',
        }),
      );
    });

    it('throws for player not in game', () => {
      expect(() => manager.handleResign(1n, PLAYER_C)).toThrow('chess:player_not_in_game');
    });
  });

  // ── Draw ───────────────────────────────────────────────────────────

  describe('draw handling', () => {
    beforeEach(() => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
    });

    it('first offer sets drawOfferedBy', () => {
      manager.handleDrawOffer(1n, PLAYER_A);
      // biome-ignore lint/style/noNonNullAssertion: test — game created in beforeEach
      const state = manager.getGame(1n)!;
      expect(state.drawOfferedBy).toBe(PLAYER_A);
    });

    it('opponent offering = mutual agreement (draw)', async () => {
      manager.handleDrawOffer(1n, PLAYER_A);
      manager.handleDrawOffer(1n, PLAYER_B); // auto-accept

      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: 1n,
          winner: null,
          reason: 'draw_agreement',
        }),
      );
    });

    it('accept works when offer pending from opponent', async () => {
      manager.handleDrawOffer(1n, PLAYER_A);
      manager.handleDrawAccept(1n, PLAYER_B);

      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: 1n,
          winner: null,
          reason: 'draw_agreement',
        }),
      );
    });

    it('accept throws when no offer pending', () => {
      expect(() => manager.handleDrawAccept(1n, PLAYER_B)).toThrow('chess:no_draw_offer_to_accept');
    });

    it('accept throws when the offerer tries to accept their own offer', () => {
      manager.handleDrawOffer(1n, PLAYER_A);
      expect(() => manager.handleDrawAccept(1n, PLAYER_A)).toThrow('chess:no_draw_offer_to_accept');
    });
  });

  // ── Utilities ──────────────────────────────────────────────────────

  describe('utilities', () => {
    it('tickClocks detects timeout and triggers onGameEnd', async () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);

      // Advance time past the time limit
      vi.advanceTimersByTime(TIME_LIMIT + 1_000);
      manager.tickClocks();

      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          duelId: 1n,
          winner: PLAYER_B, // black wins because white timed out (white to move)
          reason: 'timeout',
        }),
      );
    });

    it('getReplayHash returns deterministic keccak256', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      manager.applyMove(1n, PLAYER_A, 'e2e4');

      const hash1 = manager.getReplayHash(1n);
      const hash2 = manager.getReplayHash(1n);

      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^0x[0-9a-f]{64}$/);
    });

    it('removeGame cleans up playerToGame mapping', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      expect(manager.hasActiveGame(PLAYER_A)).toBe(true);

      manager.removeGame(1n);
      expect(manager.hasActiveGame(PLAYER_A)).toBe(false);
      expect(manager.hasActiveGame(PLAYER_B)).toBe(false);
      expect(manager.getGame(1n)).toBeUndefined();
    });

    it('shutdown clears all games', () => {
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      manager.shutdown();

      expect(manager.getGame(1n)).toBeUndefined();
      expect(manager.hasActiveGame(PLAYER_A)).toBe(false);
      expect(manager.activeGameIds()).toHaveLength(0);
    });

    it('activeGameIds returns all game duelIds', () => {
      const addr1 = '0x0000000000000000000000000000000000000001' as `0x${string}`;
      const addr2 = '0x0000000000000000000000000000000000000002' as `0x${string}`;
      manager.createGame(1n, PLAYER_A, PLAYER_B, false);
      manager.createGame(2n, addr1, addr2, false);

      const ids = manager.activeGameIds();
      expect(ids).toContain(1n);
      expect(ids).toContain(2n);
      expect(ids).toHaveLength(2);
    });
  });
});
