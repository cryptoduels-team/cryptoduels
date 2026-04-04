/**
 * Orphan game handler — manages disconnected players in active chess games.
 *
 * When a player disconnects during a chess game, a grace timer starts.
 * If they reconnect before it expires, the timer is cancelled.
 * If not, the disconnected player forfeits (resign via game manager).
 *
 * Special case: if BOTH players disconnect, the game resolves as a draw
 * after the grace period (neither player showed up).
 */

import { logger } from '../logger.js';
import type { ChessGameManager } from './game-manager.js';

interface DisconnectEntry {
  duelId: bigint;
  timer: ReturnType<typeof setTimeout>;
  disconnectedAt: number;
}

export class OrphanHandler {
  private disconnected = new Map<`0x${string}`, DisconnectEntry>();

  constructor(
    private readonly manager: ChessGameManager,
    private readonly graceMs: number,
  ) {}

  /** Track a player disconnect. Starts the grace timer. */
  handleDisconnect(playerAddress: `0x${string}`): void {
    // Already tracked — skip
    if (this.disconnected.has(playerAddress)) return;

    // Find the player's active game via the manager
    // We check both colors across all active games
    let foundDuelId: bigint | null = null;

    for (const duelId of this.manager.activeGameIds()) {
      const game = this.manager.getGame(duelId);
      if (!game) continue;
      if (
        game.whiteAddress === playerAddress ||
        game.blackAddress === playerAddress
      ) {
        foundDuelId = duelId;
        break;
      }
    }

    if (foundDuelId === null) return; // Not in a chess game

    const duelId = foundDuelId;
    const now = Date.now();

    const timer = setTimeout(() => {
      this.disconnected.delete(playerAddress);
      this.handleGraceExpiry(duelId, playerAddress);
    }, this.graceMs);

    // Don't keep process alive for grace timers
    timer.unref();

    this.disconnected.set(playerAddress, {
      duelId,
      timer,
      disconnectedAt: now,
    });

    logger.info('chess:player_disconnected', {
      action: 'chess_disconnect',
      playerAddress,
      duelId: duelId.toString(),
      graceMs: this.graceMs,
    });
  }

  /** Cancel grace timer on reconnect. */
  handleReconnect(playerAddress: `0x${string}`): void {
    const entry = this.disconnected.get(playerAddress);
    if (!entry) return;

    clearTimeout(entry.timer);
    this.disconnected.delete(playerAddress);

    logger.info('chess:player_reconnected', {
      action: 'chess_reconnect',
      playerAddress,
      duelId: entry.duelId.toString(),
      disconnectedMs: Date.now() - entry.disconnectedAt,
    });
  }

  /** Cancel tracking for a specific game (game ended by other means). */
  cancelForGame(duelId: bigint): void {
    for (const [address, entry] of this.disconnected) {
      if (entry.duelId === duelId) {
        clearTimeout(entry.timer);
        this.disconnected.delete(address);
      }
    }
  }

  /** Clean up all timers — graceful shutdown. */
  shutdown(): void {
    for (const [, entry] of this.disconnected) {
      clearTimeout(entry.timer);
    }
    this.disconnected.clear();
    logger.info('chess:orphan_handler_shutdown');
  }

  // ── Private ─────────────────────────────────────────────────────────

  private handleGraceExpiry(
    duelId: bigint,
    disconnectedPlayer: `0x${string}`,
  ): void {
    const game = this.manager.getGame(duelId);
    if (!game) return; // Game already ended

    // Check if the opponent is also disconnected
    const opponent =
      disconnectedPlayer === game.whiteAddress
        ? game.blackAddress
        : game.whiteAddress;

    const opponentAlsoDisconnected = this.disconnected.has(opponent);

    try {
      if (opponentAlsoDisconnected) {
        // Both disconnected — resolve as draw
        logger.info('chess:both_disconnected', {
          action: 'chess_both_disconnected',
          duelId: duelId.toString(),
        });

        // Clean up opponent's timer too
        const opponentEntry = this.disconnected.get(opponent);
        if (opponentEntry) {
          clearTimeout(opponentEntry.timer);
          this.disconnected.delete(opponent);
        }

        // Trigger draw by having both resign — use draw_agreement
        this.manager.handleDrawOffer(duelId, game.whiteAddress);
        // Game may have already ended from the offer auto-accept
        if (this.manager.getGame(duelId)) {
          this.manager.handleDrawAccept(duelId, game.blackAddress);
        }
      } else {
        // Only one player disconnected — they forfeit
        logger.info('chess:grace_expired', {
          action: 'chess_forfeit',
          duelId: duelId.toString(),
          disconnectedPlayer,
        });

        this.manager.handleResign(duelId, disconnectedPlayer);
      }
    } catch (err) {
      logger.error('chess:orphan_grace_expiry_error', {
        duelId: duelId.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
