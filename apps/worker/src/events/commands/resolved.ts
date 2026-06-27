/**
 * Command: handleDuelResolved — resolves a duel from on-chain DuelResolved event.
 *
 * Extracted from EventProcessor.handleDuelResolved (CQRS lite).
 * Responsibilities: state mutation + matchmaking clear + bus emit + WS notification.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';
import { notifyDuelResolved } from '../notify-helpers.js';
import type { DuelResolvedArgs } from '../types.js';

export interface DuelResolvedCtx {
  readonly txHash: string;
  readonly logIndex: number;
}

export interface DuelResolvedDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
}

export async function handleDuelResolved(
  args: DuelResolvedArgs,
  ctx: DuelResolvedCtx,
  deps: DuelResolvedDeps,
): Promise<void> {
  const duelId = args.duelId.toString();
  const winner = args.winner.toLowerCase() as `0x${string}`;
  const gameType = args.gameType as GameType;

  logger.info('event:duel_resolved', {
    action: 'duel_resolution',
    duelId,
    winner,
    seed: args.seed.toString(),
    gameType,
    prize: args.prize.toString(),
    fee: args.fee.toString(),
    txHash: ctx.txHash,
  });

  const duel = deps.duelState.getDuel(duelId);
  deps.duelState.resolveDuel(duelId, winner, args.seed);

  if (duel) {
    await deps.matchmaking.clearDuel(duel.player1);
    await deps.matchmaking.clearDuel(duel.player2);

    deps.bus?.emit('DuelResolved', {
      duelId,
      winner,
      loser: duel.player1 === winner ? duel.player2 : duel.player1,
      prize: args.prize.toString(),
      seed: args.seed.toString(),
      gameType,
      txHash: ctx.txHash ?? '',
    });

    notifyDuelResolved(
      duel.player1,
      duel.player2,
      { duelId, seed: args.seed.toString(), winner, gameType },
      { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
    );
  }
}
