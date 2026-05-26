/**
 * Chess game manager — server-authoritative game state and clock.
 *
 * Owns all active chess games: validates moves via chess.js, manages
 * per-player clocks, maintains the replay log, and triggers resolution
 * callbacks on game end. The client NEVER decides the outcome.
 *
 * Key invariants:
 * - Max concurrent games enforced at creation
 * - Only the active player can move (turn check)
 * - Clock deduction is server-side only
 * - Replay log is append-only with server timestamps
 * - Game end triggers onGameEnd callback exactly once
 */

import { Chess } from 'chess.js';
import { keccak256, toBytes } from 'viem';
import { logger } from '../logger.js';
import type {
  ChessGameResult,
  ChessGameSnapshot,
  ChessGameState,
  DrawReason,
  ReplayEntry,
  WinReason,
} from './types.js';

export class ChessGameManager {
  private games = new Map<bigint, ChessGameState>();
  /** Reverse lookup: player address → duelId for active game check. */
  private playerToGame = new Map<`0x${string}`, bigint>();

  constructor(
    private readonly cfg: {
      chessTimeLimitMs: number;
      chessMaxConcurrentGames: number;
    },
    private readonly onGameEnd: (result: ChessGameResult) => Promise<void>,
  ) {}

  /** Create a new game. player1 = white, player2 = black. */
  createGame(
    duelId: bigint,
    player1: `0x${string}`,
    player2: `0x${string}`,
    isBot: boolean,
  ): ChessGameState {
    if (this.games.size >= this.cfg.chessMaxConcurrentGames) {
      throw new Error('chess:max_concurrent_games_reached');
    }

    if (this.games.has(duelId)) {
      throw new Error(`chess:game_already_exists:${duelId}`);
    }

    const now = Date.now();
    const state: ChessGameState = {
      duelId,
      chess: new Chess(),
      whiteAddress: player1,
      blackAddress: player2,
      whiteTimeMs: this.cfg.chessTimeLimitMs,
      blackTimeMs: this.cfg.chessTimeLimitMs,
      lastMoveTimestamp: now,
      replayLog: [],
      drawOfferedBy: null,
      startedAt: now,
      isBot,
      status: 'active',
    };

    this.games.set(duelId, state);
    this.playerToGame.set(player1, duelId);
    this.playerToGame.set(player2, duelId);

    logger.info('chess:game_created', {
      action: 'chess_game_created',
      duelId: duelId.toString(),
      white: player1,
      black: player2,
      timeLimitMs: this.cfg.chessTimeLimitMs,
      isBot,
    });

    return state;
  }

  /** Apply a move. Validates turn, legality, and clock. Returns updated state. */
  applyMove(duelId: bigint, playerAddress: `0x${string}`, moveStr: string): ChessGameState {
    const state = this.getGameOrThrow(duelId);

    if (state.status !== 'active') {
      throw new Error(`chess:game_not_active:${duelId}:${state.status}`);
    }

    const isWhiteTurn = state.chess.turn() === 'w';
    const expectedPlayer = isWhiteTurn ? state.whiteAddress : state.blackAddress;

    if (playerAddress !== expectedPlayer) {
      throw new Error('chess:not_your_turn');
    }

    // Step 1: Parse UCI move BEFORE touching the clock (e.g., "e2e4" → { from: "e2", to: "e4" })
    const parsed = this.parseUciMove(moveStr);
    if (!parsed) {
      throw new Error(`chess:invalid_move_format:${moveStr}`);
    }

    // Step 2: Check legality without mutating board state — find matching lan entry
    const legalMoves = state.chess.moves({ verbose: true });
    const parsedLan = parsed.from + parsed.to + (parsed.promotion ?? '');
    const isLegal = legalMoves.some((m) => m.lan === parsedLan);
    if (!isLegal) {
      throw new Error(`chess:illegal_move:${moveStr}`);
    }

    // Step 3: Deduct elapsed time from the moving player's clock
    const now = Date.now();
    const elapsed = now - state.lastMoveTimestamp;

    if (isWhiteTurn) {
      state.whiteTimeMs -= elapsed;
      if (state.whiteTimeMs <= 0) {
        state.whiteTimeMs = 0;
        this.endGameWin(duelId, state.blackAddress, 'timeout');
        return state;
      }
    } else {
      state.blackTimeMs -= elapsed;
      if (state.blackTimeMs <= 0) {
        state.blackTimeMs = 0;
        this.endGameWin(duelId, state.whiteAddress, 'timeout');
        return state;
      }
    }

    // Step 4: Apply via chess.js — move is guaranteed legal at this point
    const result = state.chess.move(parsed);
    if (!result) {
      throw new Error(`chess:illegal_move:${moveStr}`);
    }

    // Record in replay log
    const entry: ReplayEntry = {
      move: moveStr,
      fen: state.chess.fen(),
      timestamp: now,
    };
    state.replayLog.push(entry);
    state.lastMoveTimestamp = now;

    // Clear any draw offer on a new move
    state.drawOfferedBy = null;

    // Check for game-ending conditions
    this.checkGameEnd(duelId, state);

    return state;
  }

  /** Handle resign — the resigning player loses. */
  handleResign(duelId: bigint, playerAddress: `0x${string}`): void {
    const state = this.getGameOrThrow(duelId);
    if (state.status !== 'active') {
      throw new Error(`chess:game_not_active:${duelId}:${state.status}`);
    }
    this.validatePlayerInGame(state, playerAddress);

    const winner = playerAddress === state.whiteAddress ? state.blackAddress : state.whiteAddress;

    logger.info('chess:resign', {
      action: 'chess_resign',
      duelId: duelId.toString(),
      resignedBy: playerAddress,
      winner,
    });

    this.endGameWin(duelId, winner, 'resign');
  }

  /** Offer a draw. If opponent already offered, this accepts it. */
  handleDrawOffer(duelId: bigint, playerAddress: `0x${string}`): void {
    const state = this.getGameOrThrow(duelId);
    if (state.status !== 'active') {
      throw new Error(`chess:game_not_active:${duelId}:${state.status}`);
    }
    this.validatePlayerInGame(state, playerAddress);

    // If the OTHER player already offered → auto-accept
    if (state.drawOfferedBy && state.drawOfferedBy !== playerAddress) {
      this.endGameDraw(duelId, 'draw_agreement');
      return;
    }

    state.drawOfferedBy = playerAddress;
    logger.debug('chess:draw_offered', {
      duelId: duelId.toString(),
      offeredBy: playerAddress,
    });
  }

  /** Accept a draw offer. Only valid if opponent offered. */
  handleDrawAccept(duelId: bigint, playerAddress: `0x${string}`): void {
    const state = this.getGameOrThrow(duelId);
    if (state.status !== 'active') {
      throw new Error(`chess:game_not_active:${duelId}:${state.status}`);
    }
    this.validatePlayerInGame(state, playerAddress);

    if (!state.drawOfferedBy || state.drawOfferedBy === playerAddress) {
      throw new Error('chess:no_draw_offer_to_accept');
    }

    this.endGameDraw(duelId, 'draw_agreement');
  }

  /** Get game state (mutable — internal use or when mutation is needed). */
  getGame(duelId: bigint): ChessGameState | undefined {
    return this.games.get(duelId);
  }

  /** Get a read-only snapshot of game state for WS command handlers. */
  getGameSnapshot(duelId: bigint): ChessGameSnapshot | undefined {
    const state = this.games.get(duelId);
    if (!state) return undefined;
    return {
      duelId: state.duelId,
      whiteAddress: state.whiteAddress,
      blackAddress: state.blackAddress,
      fen: state.chess.fen(),
      whiteTimeMs: state.whiteTimeMs,
      blackTimeMs: state.blackTimeMs,
      turn: state.chess.turn(),
      drawOfferedBy: state.drawOfferedBy,
      isBot: state.isBot,
      status: state.status,
    };
  }

  /** Check if a player is currently in an active chess game. */
  hasActiveGame(playerAddress: `0x${string}`): boolean {
    return this.playerToGame.has(playerAddress);
  }

  /** Remove game after resolution is fully processed. */
  removeGame(duelId: bigint): void {
    const state = this.games.get(duelId);
    if (state) {
      this.playerToGame.delete(state.whiteAddress);
      this.playerToGame.delete(state.blackAddress);
      this.games.delete(duelId);
    }
  }

  /** Get keccak256 hash of the replay log for on-chain verification. */
  getReplayHash(duelId: bigint): `0x${string}` {
    const state = this.getGameOrThrow(duelId);
    const serialized = JSON.stringify(state.replayLog);
    return keccak256(toBytes(serialized));
  }

  /**
   * Tick all clocks — called by ClockTicker every second.
   * Deducts elapsed time from the active player and triggers timeout if <= 0.
   */
  tickClocks(): void {
    const now = Date.now();

    for (const [duelId, state] of this.games) {
      try {
        // Skip games that are already resolving/resolved
        if (state.status !== 'active') continue;

        const elapsed = now - state.lastMoveTimestamp;
        const isWhiteTurn = state.chess.turn() === 'w';

        if (isWhiteTurn) {
          const remaining = state.whiteTimeMs - elapsed;
          if (remaining <= 0) {
            state.whiteTimeMs = 0;
            this.endGameWin(duelId, state.blackAddress, 'timeout');
          }
        } else {
          const remaining = state.blackTimeMs - elapsed;
          if (remaining <= 0) {
            state.blackTimeMs = 0;
            this.endGameWin(duelId, state.whiteAddress, 'timeout');
          }
        }
      } catch (err) {
        logger.error('chess:tick_game_error', {
          duelId: duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /** Get all active game duelIds. */
  activeGameIds(): bigint[] {
    return [...this.games.keys()];
  }

  /** Cleanup all games — for graceful shutdown. */
  shutdown(): void {
    logger.info('chess:shutdown', { activeGames: this.games.size });
    this.games.clear();
    this.playerToGame.clear();
  }

  // ── Private helpers ─────────────────────────────────────────────────

  private getGameOrThrow(duelId: bigint): ChessGameState {
    const state = this.games.get(duelId);
    if (!state) {
      throw new Error(`chess:game_not_found:${duelId}`);
    }
    return state;
  }

  private validatePlayerInGame(state: ChessGameState, playerAddress: `0x${string}`): void {
    if (playerAddress !== state.whiteAddress && playerAddress !== state.blackAddress) {
      throw new Error('chess:player_not_in_game');
    }
  }

  /** Parse UCI move string (e.g., "e2e4") into chess.js move object. */
  private parseUciMove(uci: string): { from: string; to: string; promotion?: string } | null {
    if (uci.length < 4 || uci.length > 5) return null;

    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length === 5 ? uci[4] : undefined;

    // Basic validation: squares must be a-h + 1-8
    const squareRe = /^[a-h][1-8]$/;
    if (!squareRe.test(from) || !squareRe.test(to)) return null;
    if (promotion && !/^[qrbn]$/.test(promotion)) return null;

    return { from, to, promotion };
  }

  /** Check all game-ending conditions after a move. */
  private checkGameEnd(duelId: bigint, state: ChessGameState): void {
    const chess = state.chess;

    if (chess.isCheckmate()) {
      // The player who just moved wins (opponent is checkmated)
      const winner = chess.turn() === 'w' ? state.blackAddress : state.whiteAddress;
      this.endGameWin(duelId, winner, 'checkmate');
    } else if (chess.isStalemate()) {
      this.endGameDraw(duelId, 'stalemate');
    } else if (chess.isInsufficientMaterial()) {
      this.endGameDraw(duelId, 'insufficient_material');
    } else if (chess.isThreefoldRepetition()) {
      this.endGameDraw(duelId, 'threefold_repetition');
    } else if (chess.isDraw()) {
      // isDraw() catches 50-move rule and other auto-draw conditions
      this.endGameDraw(duelId, 'fifty_moves');
    }
  }

  /** End a game with a winner and fire the resolution callback. */
  private endGameWin(duelId: bigint, winner: `0x${string}`, reason: WinReason): void {
    this.endGame(duelId, { duelId, winner, reason, replayLog: [] });
  }

  /** End a game as a draw and fire the resolution callback. */
  private endGameDraw(duelId: bigint, reason: DrawReason): void {
    this.endGame(duelId, { duelId, winner: null, reason, replayLog: [] });
  }

  /** End a game and fire the resolution callback. */
  private endGame(duelId: bigint, partialResult: ChessGameResult): void {
    const state = this.games.get(duelId);
    if (!state) return; // Already ended (guard against double-fire)
    if (state.status === 'resolving' || state.status === 'resolved') return; // Already resolving

    const result: ChessGameResult = {
      ...partialResult,
      replayLog: [...state.replayLog],
    } as ChessGameResult;

    logger.info('chess:game_ended', {
      action: 'chess_game_ended',
      duelId: duelId.toString(),
      winner: partialResult.winner,
      reason: partialResult.reason,
      moveCount: state.replayLog.length,
      durationMs: Date.now() - state.startedAt,
    });

    // Mark as resolving to prevent re-entry, but keep state for retry on failure
    state.status = 'resolving';

    this.onGameEnd(result)
      .then(() => {
        state.status = 'resolved';
        this.removeGame(duelId);
      })
      .catch((err) => {
        logger.error('chess:on_game_end_error', {
          duelId: duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
        // Game state preserved for manual recovery / retry
      });
  }
}
