/**
 * Skill-duel event handlers — `SkillDuelResolved` and `SkillDuelDrawDecided`.
 *
 * Both handlers share the same boilerplate (update DuelStateManager + clear
 * matchmaking + emit DuelResolved domain event + notify the generic
 * `duel:resolved` channel), then route to the game-specific terminal message
 * via `emitChess*`/`emitPong*`.
 *
 * @security Funds path. Routing split per GameType is the post-PR-B critical
 * fix: pre-split a hardcoded `chess:game_over` was emitted for any skill
 * game, leaving Pong clients in a stale UI after their on-chain settlement.
 *
 * SkillDrawDecided is a payout, not a cancellation: the contract already
 * paid the winner (SkillDuelDrawDecided), so the worker resolves locally
 * with the same seed/prize/fee that the chain used.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { Log } from 'viem';
import type { DuelStateManager } from '../duels/state.js';
import type { GameEndContext, PongGameManager } from '../games/pong/game-manager.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { emitChessDrawDecided, emitChessResolved } from './chess-handlers.js';
import { notifyDuelResolved } from './notify-helpers.js';
import { emitPongDrawDecided, emitPongResolved } from './pong-handlers.js';
import type { SkillDuelDrawDecidedArgs, SkillDuelResolvedArgs } from './types.js';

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
  args: Readonly<SkillDuelResolvedArgs>,
  log: Readonly<Log>,
  gameType: GameType,
  deps: Readonly<SkillDeps>,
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
    { duelId, seed: '0', winner, gameType, resolutionSource: 'vrf' },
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
 * @security SkillDuelDrawDecided is a payout — the contract already paid
 * the winner on-chain. We resolve locally with the VRF seed, not cancel.
 * Mirrors the resolved path: resolveDuel, clear matchmaking, emit DuelResolved,
 * notify players, route to game-specific terminal message.
 */
export async function handleSkillDuelDrawDecidedEvent(
  args: Readonly<SkillDuelDrawDecidedArgs>,
  log: Readonly<Log>,
  gameType: GameType,
  deps: Readonly<SkillDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();
  // Derive winner address from the VRF-decided winner index (1 or 2)
  const duel = deps.duelState.getDuel(duelId);
  if (!duel) {
    logger.warn('event:skill_duel_draw_decided_missing_local_state', {
      duelId,
      winnerIndex: args.winner,
      gameType,
      txHash: log.transactionHash,
    });
    return;
  }

  const winnerAddr = args.winner === 1 ? duel.player1 : duel.player2;
  const loserAddr = args.winner === 1 ? duel.player2 : duel.player1;

  logger.info('event:skill_duel_draw_decided', {
    action: 'skill_duel_draw_decided',
    duelId,
    winner: winnerAddr,
    loser: loserAddr,
    replayHash: args.replayHash,
    seed: args.seed.toString(),
    prize: args.prize.toString(),
    fee: args.fee.toString(),
    gameType,
    txHash: log.transactionHash,
  });

  // Resolve — not cancel. The on-chain VRF decided the winner.
  deps.duelState.resolveDuel(duelId, winnerAddr, args.seed);

  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  deps.bus?.emit('DuelResolved', {
    duelId,
    winner: winnerAddr,
    loser: loserAddr,
    prize: args.prize.toString(),
    seed: args.seed.toString(),
    gameType,
    txHash: log.transactionHash ?? '',
  });

  // Real decimal seed from the VRF decision — client can verify.
  notifyDuelResolved(
    duel.player1,
    duel.player2,
    { duelId, seed: args.seed.toString(), winner: winnerAddr, gameType, resolutionSource: 'vrf' },
    { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
  );

  // @security CRITICAL split: chess and pong use DIFFERENT terminal messages.
  if (gameType === GameType.CHESS) {
    emitChessDrawDecided(args, duel.player1, duel.player2, winnerAddr, {
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
    });
  } else if (gameType === GameType.PONG) {
    emitPongDrawDecided(args, duel.player1, duel.player2, winnerAddr, {
      pongManager: deps.pongGameManager,
      sessions: deps.sessions,
      deliveryManager: deps.deliveryManager,
      endedGames: deps.pongEndedGames,
    });
  } else {
    logger.error('event:skill_draw_decided_unknown_game_type', {
      duelId,
      gameType,
      severity: 'FATAL',
      note: 'on-chain draw decided but no terminal message emitted — add the new GameType to skill-handlers.ts',
    });
  }
}
