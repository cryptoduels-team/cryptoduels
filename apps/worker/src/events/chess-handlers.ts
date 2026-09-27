/**
 * Chess-specific event handlers extracted from `processor.ts` to keep both
 * modules under the 400 LoC convention.
 *
 * Mirrors `pong-handlers.ts` shape so EventProcessor becomes a pure router:
 *   - `startChessDuel(args, p1, p2, deps)` — on DuelCreated -> init chess game,
 *     emit `chess:game_start` per player (critical, ack-based retry).
 *   - `emitChessResolved(args, p1, p2, winner, deps)` — on SkillDuelResolved ->
 *     emit `chess:game_over` with reason `'checkmate'`.
 *   - `emitChessDrawDecided(args, p1, p2, winner, deps)` — on
 *     SkillDuelDrawDecided -> emit `chess:game_over` with the VRF-decided
 *     winner (the draw was decided on-chain with a real seed).
 *
 * @security Money path. Every emission corresponds to an on-chain event that
 * has already been confirmed by `EventListener`. Server cannot double-pay.
 */

import { generateUlidBranded } from '@cryptoduels/shared/src/lib/ulid.js';
import type { ChessGameManager } from '../chess/game-manager.js';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import type { DuelCreatedArgs, SkillDuelDrawDecidedArgs, SkillDuelResolvedArgs } from './types.js';

interface ChessCreateDeps {
  readonly chessManager: ChessGameManager;
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
}

/**
 * @security Initialises a chess game on the worker side after the on-chain
 * DuelCreated event lands. Per-player `chess:game_start` is critical (ack-based
 * retry via DeliveryManager) so the client always learns its color + clock.
 */
export function startChessDuel(
  args: DuelCreatedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  deps: ChessCreateDeps,
): void {
  const duelId = args.duelId.toString();
  try {
    // Detect if one player is a bot (best-effort: check session presence)
    const isBot = !deps.sessions.get(player1) || !deps.sessions.get(player2);
    const gameState = deps.chessManager.createGame(args.duelId, player1, player2, isBot);

    const p1Start = {
      type: 'chess:game_start' as const,
      correlationId: generateUlidBranded(),
      payload: {
        duelId,
        color: 'white' as const,
        opponentAddress: player2,
        timeMs: gameState.whiteTimeMs,
      },
    };
    const p2Start = {
      type: 'chess:game_start' as const,
      correlationId: generateUlidBranded(),
      payload: {
        duelId,
        color: 'black' as const,
        opponentAddress: player1,
        timeMs: gameState.blackTimeMs,
      },
    };

    if (deps.deliveryManager) {
      deps.deliveryManager.trackCritical(player1, p1Start);
      deps.deliveryManager.trackCritical(player2, p2Start);
    } else {
      deps.sessions.notifyPlayer(player1, p1Start);
      deps.sessions.notifyPlayer(player2, p2Start);
    }

    logger.info('event:skill_game_started', {
      action: 'skill_game_start',
      duelId,
      gameType: 'chess',
      white: player1,
      black: player2,
    });
  } catch (err) {
    // @security FATAL: Skill game init failed — duel exists on-chain but no
    // game was created. cancelDuel requires CANCEL_DELAY blocks, so immediate
    // auto-cancel is not possible. Operator must intervene manually.
    logger.error('event:skill_game_init_failed', {
      action: 'skill_game_init_error',
      duelId,
      player1,
      player2,
      severity: 'FATAL',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

interface ChessResolveDeps {
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
}

/**
 * @security Emits `chess:game_over` to both players AFTER on-chain settlement.
 * Reason is hardcoded `'checkmate'` because the engine has already discarded
 * local context by the time the chain confirms — the frontend treats any
 * `chess:game_over` as terminal, so the field is informational only.
 */
export function emitChessResolved(
  args: SkillDuelResolvedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  winner: `0x${string}`,
  deps: ChessResolveDeps,
): void {
  const duelId = args.duelId.toString();
  const gameOverPayload = {
    duelId,
    winner,
    reason: 'checkmate' as const,
    replayHash: args.replayHash,
  };

  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'chess:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'chess:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'chess:game_over',
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
  }
}

/**
 * @security Chess draw decided on-chain via VRF. The VRF seed is the
 * decision mechanism. Emit `chess:game_over` with the VRF-decided winner
 * so the frontend shows a terminal result with a real seed.
 */
export function emitChessDrawDecided(
  args: SkillDuelDrawDecidedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  winner: `0x${string}`,
  deps: ChessResolveDeps,
): void {
  const duelId = args.duelId.toString();
  const drawPayload = {
    duelId,
    winner,
    reason: 'draw' as const,
    replayHash: args.replayHash,
    seed: args.seed.toString(),
  };

  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'chess:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'chess:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'chess:game_over',
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
  }
}
