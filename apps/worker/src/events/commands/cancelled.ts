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
  args: Readonly<DuelCancelledArgs>,
  ctx: Readonly<DuelCancelledCtx>,
  deps: Readonly<DuelCancelledDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();

  logger.info('event:duel_cancelled', {
    action: 'duel_cancellation',
    duelId,
    txHash: ctx.txHash,
  });

  const duel = deps.duelState.getDuel(duelId);

  // Unknown duel — nothing to cancel or notify. The on-chain event may be a
  // duplicate replay or a duel this worker never tracked (e.g. created before
  // this instance caught up). cancelDuel below is idempotent, but emitting a
  // domain event with a fabricated player address would poison downstream
  // consumers. Mirror resolved.ts: ignore and return.
  if (!duel) {
    logger.info('duel_cancelled_ignored', {
      action: 'duel_cancelled_ignored',
      duelId,
      txHash: ctx.txHash,
    });
    return;
  }

  deps.duelState.cancelDuel(duelId);

  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  notifyDuelCancelled(
    duel.player1,
    duel.player2,
    { duelId, reason: 'Duelo cancelado en cadena' },
    { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
  );

  deps.bus?.emit('DuelCancelled', {
    duelId,
    player: duel.player1,
    txHash: ctx.txHash ?? '',
  });
}
