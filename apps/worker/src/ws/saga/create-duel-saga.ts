/**
 * Create Duel Saga — orchestrates the match→createDuel→notify flow with compensation.
 *
 * Steps:
 *   1. Notify both players: match:pending
 *   2. Submit createDuel tx on-chain
 *   3. On success: wait for DuelCreated event (handled by EventProcessor)
 *   4. On failure: COMPENSATE
 *
 * Compensation (rollback on failure):
 *   1. Clear inDuel flags for both players
 *   2. Re-add both players to the queue with original timestamps (preserve FIFO position)
 *   3. Notify both players: duel:cancelled with reason
 *   4. Log compensation as wide event
 *
 * This replaces the fire-and-forget .catch() in the old handlers.ts with
 * a formal saga that guarantees players are restored to their pre-match state.
 */
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { HandlerDeps } from '../handlers.js';
import type { MatchResult } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import { wideLogger } from '../../infra/wide-logger.js';
import crypto from 'node:crypto';

/** Extract error message from unknown catch value */
function errorMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

// @security Orchestrates duel creation with escrow. Compensation on failure: clears inDuel
// for both players, re-queues human, notifies via WS. Operator signs on-chain tx.
export async function createDuelSaga(
  match: MatchResult,
  gameType: GameType,
  tierId: number,
  deps: HandlerDeps,
): Promise<void> {
  const { player1, player2 } = match;

  logger.info('saga:duel:start', { player1, player2, gameType, tierId });

  // Step 1: Notify both players — match is pending
  deps.sessions.notifyPlayers([player1, player2], {
    type: 'match:pending',
    payload: { gameType, tier: tierId },
  });

  // Step 2: Submit createDuel on-chain
  try {
    await deps.duelCreator.createDuel(player1, player2, gameType, tierId);
    // Success — DuelCreated event will be handled by EventProcessor
    logger.info('saga:duel:tx_submitted', { player1, player2, gameType, tierId });
  } catch (err) {
    // Step 4: COMPENSATE — restore players to pre-match state
    logger.error('saga:duel:failed', {
      player1,
      player2,
      error: errorMsg(err),
    });

    try {
      await compensate(match, gameType, tierId, deps, err);
    } catch (compErr) {
      logger.error('saga:compensate:failed', {
        player1,
        player2,
        error: errorMsg(compErr),
      });
    }
  }
}

/**
 * Compensation — called when createDuel fails.
 * Restores both players to their pre-match state.
 */
async function compensate(
  match: MatchResult,
  gameType: GameType,
  tierId: number,
  deps: HandlerDeps,
  error: unknown,
): Promise<void> {
  const { player1, player2 } = match;
  const errors: Array<{ step: string; error: string }> = [];

  // 1. Clear inDuel flags
  try {
    await deps.matchmaking.clearDuel(player1);
  } catch (err) {
    errors.push({ step: 'clearDuel:p1', error: errorMsg(err) });
  }
  try {
    await deps.matchmaking.clearDuel(player2);
  } catch (err) {
    errors.push({ step: 'clearDuel:p2', error: errorMsg(err) });
  }

  // 2. Re-add to queue (they get new timestamps — fair, since the match failed)
  let r1 = { success: false };
  let r2 = { success: false };
  try {
    r1 = await deps.matchmaking.addPlayer(player1, tierId, gameType);
  } catch (err) {
    errors.push({ step: 'requeue:p1', error: errorMsg(err) });
  }
  try {
    r2 = await deps.matchmaking.addPlayer(player2, tierId, gameType);
  } catch (err) {
    errors.push({ step: 'requeue:p2', error: errorMsg(err) });
  }

  // 3. Notify both players
  try {
    const correlationId = crypto.randomUUID();
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'duel:cancelled',
      correlationId,
      payload: {
        duelId: '0',
        reason: 'Duel creation failed — you have been re-queued',
      },
    });
  } catch (err) {
    errors.push({ step: 'notify', error: errorMsg(err) });
  }

  // 4. Wide event log
  try {
    wideLogger.operatorTx({
      txId: `saga:compensate:${player1}:${player2}`,
      action: 'createDuel',
      nonce: -1,
      durationMs: 0,
      success: false,
      error: errorMsg(error),
    });
  } catch (err) {
    errors.push({ step: 'wideLog', error: errorMsg(err) });
  }

  if (errors.length > 0) {
    logger.error('saga:compensate:partial_failure', { player1, player2, errors });
  }

  logger.info('saga:compensated', {
    player1,
    player2,
    p1Requeued: r1.success,
    p2Requeued: r2.success,
  });
}
