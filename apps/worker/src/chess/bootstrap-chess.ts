/**
 * Composition root for the chess subsystem: game manager, bot, clock ticker, orphan
 * handler and the Redis-backed anti-cheat store.
 *
 * Extracted from bootstrap.ts, which wired every domain in one file and sat over the
 * 400-line cap. The startup order inside this factory is the same as before.
 */

import type { Redis } from 'ioredis';
import type { Config } from '../config.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import type { SessionManager } from '../ws/sessions.js';
import { AntiCheatStore, setAntiCheatStore } from './anti-cheat-multigame.js';
import { ChessBot } from './bot.js';
import { ClockTicker } from './clock-ticker.js';
import { wireEngineDetection } from './engine-detection-wiring.js';
import { ChessGameManager } from './game-manager.js';
import { OrphanHandler } from './orphan-handler.js';
import { probeStockfish } from './stockfish-provisioning.js';
import type { ChessGameEndPayload } from './types.js';

export interface ChessSubsystem {
  readonly chessManager: ChessGameManager;
  readonly chessBot: ChessBot;
  readonly clockTicker: ClockTicker;
  readonly orphanHandler: OrphanHandler;
  /** Drain function for engine detection queue — call during shutdown. */
  readonly engineDetectionDrain?: () => Promise<void>;
}

export function bootstrapChess(deps: {
  readonly config: Config;
  readonly bus: TypedEventBus;
  readonly sessions: SessionManager;
  readonly redis: Redis | null;
}): ChessSubsystem {
  const { config, bus, sessions, redis } = deps;

  // D1: Anti-cheat store backed by Redis
  const antiCheatStore = redis ? new AntiCheatStore(redis) : undefined;
  if (antiCheatStore) setAntiCheatStore(antiCheatStore);

  const chessManager = new ChessGameManager(
    {
      chessTimeLimitMs: config.chessTimeLimitMs,
      chessMaxConcurrentGames: config.chessMaxConcurrentGames,
    },
    async (payload: ChessGameEndPayload) => {
      const duelIdStr = payload.duelId.toString();
      bus.emit('ChessGameEnded', {
        duelId: payload.duelId,
        winner: payload.winner,
        reason: payload.reason,
        replayLog: payload.replayLog,
        whiteAddress: payload.whiteAddress,
        blackAddress: payload.blackAddress,
        isBot: payload.isBot,
      });
      logger.info('chess:game_end_callback', {
        action: 'chess_game_end_callback',
        duelId: duelIdStr,
        winner: payload.winner,
        reason: payload.reason,
      });
    },
  );

  const chessBot = new ChessBot(
    chessManager,
    {
      chessBotDelayMinMs: config.chessBotDelayMinMs,
      chessBotDelayMaxMs: config.chessBotDelayMaxMs,
    },
    (duelId, move) => {
      // Bot moves bypass the WS command handler — broadcast chess:move_made.
      // Same status guard as chess-move.ts: if the bot's own clock expired
      // during applyMove, endGameWin sets status to 'resolving' and returns
      // state without applying the move — broadcasting would send a never-
      // applied move to the players (closes deepsec adversarial finding).
      const snapshot = chessManager.getGameSnapshot(duelId);
      if (snapshot?.status !== 'active') return;
      sessions.notifyPlayers([snapshot.whiteAddress, snapshot.blackAddress], {
        type: 'chess:move_made',
        payload: {
          duelId: duelId.toString(),
          move,
          fen: snapshot.fen,
          whiteTimeMs: snapshot.whiteTimeMs,
          blackTimeMs: snapshot.blackTimeMs,
        },
      });
    },
  );

  const clockTicker = new ClockTicker(chessManager);
  clockTicker.start();
  const orphanHandler = new OrphanHandler(chessManager, config.chessDisconnectGraceMs);

  // ── Engine detection provisioning & wiring ─────────────────────────
  // Run at bootstrap, before the queue is enabled.  If the engine is
  // unusable, log one structured warning and keep detection disabled.
  // Never retry in a loop, never block startup for more than 2 seconds.
  const stockfishPath = config.stockfishPath;
  let engineDetectionDrain: (() => Promise<void>) | undefined;

  if (stockfishPath) {
    const probe = probeStockfish(stockfishPath);
    if (probe.usable) {
      logger.info('engine:probe_ok', {
        action: 'engine_probe_ok',
        variant: probe.variant,
        reason: probe.reason,
        stockfishPath,
      });
      // Wire detection to the event bus (fire-and-forget on ChessGameEnded).
      engineDetectionDrain = wireEngineDetection({ config, bus }).drain;
    } else {
      logger.warn('engine:detection_disabled', {
        action: 'engine_detection_disabled',
        reason: probe.unusableReason,
        stockfishPath,
      });
    }
  } else {
    logger.info('engine:detection_disabled', {
      action: 'engine_detection_disabled',
      reason: 'STOCKFISH_PATH is empty',
    });
  }

  return { chessManager, chessBot, clockTicker, orphanHandler, engineDetectionDrain };
}
