/**
 * Server-side chess bot — picks random legal moves after a delay.
 *
 * Uses crypto.getRandomValues for unbiased move selection.
 * Moves through the same ChessGameManager.applyMove() path as
 * human players — no shortcuts, full validation.
 *
 * Pending timeouts are tracked per duelId for cleanup when the
 * game ends early (resign, checkmate, timeout).
 */

import crypto from 'node:crypto';
import { logger } from '../logger.js';
import type { ChessGameManager } from './game-manager.js';

export type BotMoveCallback = (duelId: bigint, move: string) => void;

export class ChessBot {
  private pending = new Map<bigint, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly manager: ChessGameManager,
    private readonly cfg: {
      chessBotDelayMinMs: number;
      chessBotDelayMaxMs: number;
    },
    private readonly onBotMoved?: BotMoveCallback,
  ) {}

  /** Schedule a bot move for the given game after a random delay. */
  scheduleMove(duelId: bigint, botAddress: `0x${string}`): void {
    // Cancel any existing pending move for this game
    this.cancelPending(duelId);

    const delay = this.randomDelay();
    const timer = setTimeout(() => {
      this.pending.delete(duelId);
      this.executeMove(duelId, botAddress);
    }, delay);

    // Don't keep process alive for bot moves
    timer.unref();
    this.pending.set(duelId, timer);

    logger.debug('chess:bot_move_scheduled', {
      duelId: duelId.toString(),
      delayMs: delay,
    });
  }

  /** Schedule auto-accept draw after 1s. */
  scheduleDrawAccept(duelId: bigint, botAddress: `0x${string}`): void {
    this.cancelPending(duelId);

    const timer = setTimeout(() => {
      this.pending.delete(duelId);
      try {
        this.manager.handleDrawAccept(duelId, botAddress);
      } catch (err) {
        logger.debug('chess:bot_draw_accept_failed', {
          duelId: duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, 1_000);

    timer.unref();
    this.pending.set(duelId, timer);
  }

  /** Cancel pending bot action for a game (game ended early). */
  cancelPending(duelId: bigint): void {
    const timer = this.pending.get(duelId);
    if (timer) {
      clearTimeout(timer);
      this.pending.delete(duelId);
    }
  }

  /** Cancel all pending bot actions — graceful shutdown. */
  shutdown(): void {
    for (const [, timer] of this.pending) {
      clearTimeout(timer);
    }
    this.pending.clear();
    logger.info('chess:bot_shutdown', { pendingCancelled: this.pending.size });
  }

  // ── Private ─────────────────────────────────────────────────────────

  private executeMove(duelId: bigint, botAddress: `0x${string}`): void {
    try {
      const game = this.manager.getGame(duelId);
      if (!game) return; // Game already ended

      const moves = game.chess.moves({ verbose: true });
      if (moves.length === 0) return; // No legal moves (shouldn't happen if game is active)

      // Pick a random move using crypto-safe randomness
      const index = this.cryptoRandomIndex(moves.length);
      const chosen = moves[index];
      if (!chosen) return; // Should not happen — index is within bounds

      // Convert to UCI format
      const uci = chosen.from + chosen.to + (chosen.promotion ?? '');

      this.manager.applyMove(duelId, botAddress, uci);

      logger.debug('chess:bot_moved', {
        duelId: duelId.toString(),
        move: uci,
      });

      // Notify frontend — bot moves bypass WS command handler,
      // so chess:move_made must be sent explicitly
      this.onBotMoved?.(duelId, uci);
    } catch (err) {
      logger.error('chess:bot_move_error', {
        duelId: duelId.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /** Uniform random index in [0, max) using crypto.getRandomValues. */
  private cryptoRandomIndex(max: number): number {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] % max;
  }

  /** Random delay between min and max config values. */
  private randomDelay(): number {
    const range = this.cfg.chessBotDelayMaxMs - this.cfg.chessBotDelayMinMs;
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return this.cfg.chessBotDelayMinMs + (array[0] % (range + 1));
  }
}
