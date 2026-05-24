/**
 * Skill-duel event handlers — `SkillDuelResolved` and `SkillDuelDraw`.
 *
 * Both handlers share the same boilerplate (update DuelStateManager + clear
 * matchmaking + emit DuelResolved/DuelCancelled domain event + notify the
 * generic `duel:resolved`/`duel:cancelled` channel), then route to the
 * game-specific terminal message via `emitChess*`/`emitPong*`.
 *
 * @security Funds path. Routing split per GameType is the post-PR-B critical
 * fix: pre-split a hardcoded `chess:game_over` was emitted for any skill
 * game, leaving Pong clients in a stale UI after their on-chain settlement.
 */

import { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Log } from 'viem';
import type { DuelStateManager } from '../duels/state.js';
import type { GameEndContext, PongGameManager } from '../games/pong/game-manager.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { emitChessDraw, emitChessResolved } from './chess-handlers.js';
import { notifyDuelResolved } from './notify-helpers.js';
import { emitPongDraw, emitPongResolved } from './pong-handlers.js';
import type { SkillDuelDrawArgs, SkillDuelResolvedArgs } from './types.js';

export interface SkillDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
  readonly pongGameManager?: PongGameManager;
  readonly pongEndedGames?: Map<bigint, { reason: GameEndContext['reason'] }>;
}

/**
 * @security Updates local state to match on-chain settlement, emits the
 * cross-game `duel:resolved` ack, and routes to the game-specific terminal
 * message (chess:game_over or pong:game_over).
 */
export async function handleSkillDuelResolvedEvent(
  args: SkillDuelResolvedArgs,
  log: Log,
  gameType: GameType,
  deps: SkillDeps,
): Promise<void> {
  const duelId = args.duelId.toString();
  const winner = args.winner.toLowerCase() as `0x${string}`;

  logger.info('event:skill_duel_resolved', {
    action: 'skill_duel_resolution',
    duelId,
    winner,
    replayHash: args.replayHash,
    gameType,
    prize: args.prize.toString(),
    fee: args.fee.toString(),
    txHash: log.transactionHash,
  });

  const duel = deps.duelState.getDuel(duelId);
  // Resolve with seed=0n since skill games don't use VRF seed
  deps.duelState.resolveDuel(duelId, winner, 0n);

  if (!duel) {
    logger.warn('event:skill_duel_resolved_missing_local_state', {
      duelId,
      winner,
      gameType,
      txHash: log.transactionHash,
    });
    return;
  }

  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  deps.bus?.emit('DuelResolved', {
    duelId,
    winner,
    loser: duel.player1 === winner ? duel.player2 : duel.player1,
    prize: args.prize.toString(),
    seed: '0',
    gameType,
    txHash: log.transactionHash ?? '',
  });

  // duel:resolved expects a seed field — '0' for skill games (no VRF used).
  notifyDuelResolved(
    duel.player1,
    duel.player2,
    { duelId, seed: '0', winner, gameType },
    { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
  );

  // @security CRITICAL split: chess and pong use DIFFERENT terminal messages.
  // The else branch is defense-in-depth: `toGameType` in the processor already
  // filters unknown values, but if a future skill GameType is added to the
  // enum without updating this switch, the player would silently never receive
  // a terminal message — UI would hang on "duel:resolving" forever.
  if (gameType === GameType.CHESS) {
    emitChessResolved(args, duel.player1, duel.player2, winner, {
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
    });
  } else if (gameType === GameType.PONG) {
    emitPongResolved(args, duel.player1, duel.player2, winner, {
      pongManager: deps.pongGameManager,
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
      endedGames: deps.pongEndedGames,
    });
  } else {
    logger.error('event:skill_resolved_unknown_game_type', {
      duelId,
      gameType,
      severity: 'FATAL',
      note: 'on-chain settlement confirmed but no terminal message emitted — add the new GameType to skill-handlers.ts',
    });
  }
}

/**
 * @security Updates local state to match on-chain draw settlement (escrow
 * returned to both players), emits the cross-game `duel:cancelled` ack, and
 * routes to the game-specific terminal message.
 */
export async function handleSkillDuelDrawEvent(
  args: SkillDuelDrawArgs,
  log: Log,
  gameType: GameType,
  deps: SkillDeps,
): Promise<void> {
  const duelId = args.duelId.toString();

  logger.info('event:skill_duel_draw', {
    action: 'skill_duel_draw',
    duelId,
    replayHash: args.replayHash,
    gameType,
    txHash: log.transactionHash,
  });

  const duel = deps.duelState.getDuel(duelId);
  // Cancel — draw = funds returned, not resolved with winner.
  deps.duelState.cancelDuel(duelId);

  if (!duel) {
    logger.warn('event:skill_duel_draw_missing_local_state', {
      duelId,
      gameType,
      txHash: log.transactionHash,
    });
    return;
  }

  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  deps.bus?.emit('DuelCancelled', {
    duelId,
    player: duel.player1,
    txHash: log.transactionHash ?? '',
  });

  // @security Same CRITICAL split as resolved path — chess uses
  // chess:game_over (winner=null + reason=draw), pong uses
  // pong:game_over with Spanish RAE finalReason 'Empate'.
  // Else branch: defense-in-depth for future GameType drift (see resolved path).
  if (gameType === GameType.CHESS) {
    emitChessDraw(args, duel.player1, duel.player2, {
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
    });
  } else if (gameType === GameType.PONG) {
    emitPongDraw(args, duel.player1, duel.player2, {
      pongManager: deps.pongGameManager,
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
      endedGames: deps.pongEndedGames,
    });
  } else {
    logger.error('event:skill_draw_unknown_game_type', {
      duelId,
      gameType,
      severity: 'FATAL',
      note: 'on-chain draw confirmed but no terminal message emitted — add the new GameType to skill-handlers.ts',
    });
  }
}
