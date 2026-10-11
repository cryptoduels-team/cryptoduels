/**
 * Command: handleDuelExpired — expires a duel from on-chain DuelExpired event.
 *
 * Extracted from EventProcessor.handleDuelExpired (CQRS lite).
 * Responsibilities: state mutation + matchmaking clear + bus emit + WS notification.
 * ADR-0021: permissionless on-chain expiration with full refund.
 */

import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';
import { notifyDuelExpired } from '../notify-helpers.js';
import type { DuelExpiredArgs } from '../types.js';

export interface DuelExpiredCtx {
  readonly txHash: string;
  readonly logIndex: number;
}

export interface DuelExpiredDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
}

export async function handleDuelExpired(
  args: Readonly<DuelExpiredArgs>,
  ctx: Readonly<DuelExpiredCtx>,
  deps: Readonly<DuelExpiredDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();

  logger.info('event:duel_expired', {
    action: 'duel_expiration',
    duelId,
    txHash: ctx.txHash,
  });

  const duel = deps.duelState.getDuel(duelId);

  // Unknown duel — nothing to expire or notify. The on-chain event may be a
  // duplicate replay or a duel this worker never tracked. Mirror cancelled.ts:
  // ignore and return.
  if (!duel) {
    logger.info('duel_expired_ignored', {
      action: 'duel_expired_ignored',
      duelId,
      txHash: ctx.txHash,
    });
    return;
  }

  deps.duelState.expireDuel(duelId);

  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  notifyDuelExpired(
    duel.player1,
    duel.player2,
    // Machine token — the web maps it to the user-facing label. Never put
    // human text in a wire reason field (it is a discriminating value).
    { duelId, reason: 'expired' },
    { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
  );

  if (deps.bus) {
    deps.bus.emit('DuelExpired', {
      duelId,
      player: duel.player1,
      txHash: ctx.txHash ?? '',
    });
  }
}
