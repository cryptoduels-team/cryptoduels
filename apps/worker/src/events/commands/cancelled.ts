/**
 * Command: handleDuelCancelled — cancels a duel from on-chain DuelCancelled event.
 *
 * Extracted from EventProcessor.handleDuelCancelled (CQRS lite).
 * Responsibilities: state mutation + matchmaking clear + bus emit + WS notification.
 */

import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';
import { notifyDuelCancelled } from '../notify-helpers.js';
import type { DuelCancelledArgs } from '../types.js';

export interface DuelCancelledCtx {
  readonly txHash: string;
  readonly logIndex: number;
}

export interface DuelCancelledDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
}

export async function handleDuelCancelled(
  args: DuelCancelledArgs,
  ctx: DuelCancelledCtx,
  deps: DuelCancelledDeps,
): Promise<void> {
  const duelId = args.duelId.toString();

  logger.info('event:duel_cancelled', {
    action: 'duel_cancellation',
    duelId,
    txHash: ctx.txHash,
  });

  const duel = deps.duelState.getDuel(duelId);
  deps.duelState.cancelDuel(duelId);

  if (duel) {
    await deps.matchmaking.clearDuel(duel.player1);
    await deps.matchmaking.clearDuel(duel.player2);

    notifyDuelCancelled(
      duel.player1,
      duel.player2,
      { duelId, reason: 'Duelo cancelado en cadena' },
      { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
    );
  }

  deps.bus?.emit('DuelCancelled', {
    duelId,
    player: (duel?.player1 ??
      ('0x0000000000000000000000000000000000000000' as `0x${string}`)) as `0x${string}`,
    txHash: ctx.txHash ?? '',
  });
}
