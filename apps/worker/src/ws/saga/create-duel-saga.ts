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
import type { Redis } from 'ioredis';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { CircuitBreaker } from '../../infra/circuit-breaker.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import {
  errorMsg,
  isAlreadyProcessed,
  markProcessed,
  removeProcessed,
} from './create-duel-saga-idempotency.js';

// ── Circuit breaker for createDuel on-chain calls ────────────────────

/**
 * Module-level circuit breaker shared by ALL createDuel callers (human WS + bot).
 * Intentional: if the on-chain createDuel call fails repeatedly, we want ALL
 * matchmaking to pause — both bots and humans use the same contract. A bot-only
 * failure (e.g., wallet out of RON) should be handled before it reaches createDuel.
 */
const duelCircuitBreaker = new CircuitBreaker({
  name: 'createDuel',
  failureThreshold: 3,
  resetTimeoutMs: 30_000,
  halfOpenMax: 1,
});

/** Reset the circuit breaker to CLOSED state. For testing/admin use. */
export function resetDuelCircuitBreaker(): void {
  duelCircuitBreaker.reset();
}

/** Minimal deps subset needed by createDuelSaga — allows bot.ts to call the saga without HandlerDeps. */
export interface SagaDeps {
  readonly duelCreator: {
    createDuel(
      p1: `0x${string}`,
      p2: `0x${string}`,
      gameType: GameType,
      tierId: number,
    ): Promise<`0x${string}`>;
    readonly txHash?: `0x${string}`;
  };
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: {
    notifyPlayers(addresses: `0x${string}`[], msg: Record<string, unknown>): void;
  };
  /**
   * Check on-chain receipt for a txHash. Called after createDuel throws
   * but BEFORE compensating. Optional — tests that don't exercise the
   * receipt-check path may omit it.
   *
   * Returns:
   *   { status: 'success' } → tx confirmed on-chain → DO NOT compensate.
   *   { status: 'failure' }  → tx reverted → compensate as usual.
   *   null (throws)          → RPC unavailable → DO NOT compensate (trust-chain).
   */
  readonly receiptCheck?: (txHash: string) => Promise<{ status: 'success' | 'failure' } | null>;
  /**
   * Called after receiptCheck confirms success — lets the caller materialize
   * the DuelCreated immediately (parse from receipt + handleDuelCreated) instead
   * of waiting for the slow EventProcessor. Optional; try/catched — failure
   * never compensates (trust-chain).
   */
  readonly onReceiptSuccess?: (txHash: string) => Promise<void>;
  readonly bus?: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void };
  readonly config?: { sagaTimeoutMs?: number };
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  /** Called after each successful addPlayer in the compensation path to restart the player's max-wait timeout. */
  readonly onRequeuedTimeout?: (
    player: `0x${string}`,
    tierId: number,
    gameType: GameType,
  ) => Promise<void>;
  readonly fencingToken?: FencingToken;
  readonly redis?: Redis;
}

export interface SagaOptions {
  /** Idempotency key — txHash:logIndex from the originating on-chain event. When provided,
   *  the saga skips execution if this key was already processed (deduplication). */
  readonly eventKey?: string;
}

export { generateMatchEventKey, resetProcessedEventKeys } from './create-duel-saga-idempotency.js';
import { compensate as sagaCompensate } from './create-duel-compensate.js';
export { clearDuelWithRetry, compensate } from './create-duel-compensate.js';
// @security Orchestrates duel creation with escrow. Compensation on failure: clears inDuel
// for both players, re-queues human, notifies via WS. Operator signs on-chain tx.
export async function createDuelSaga(
  match: Readonly<MatchResult>,
  gameType: GameType,
  tierId: number,
  deps: Readonly<SagaDeps>,
  options?: Readonly<SagaOptions>,
): Promise<void> {
  const { player1, player2 } = match;

  // Idempotency check — skip if this eventKey was already processed
  // Wrapped in try/catch: Redis SISMEMBER/SADD can reject on transient failure.
  // Fallback to in-memory Set ensures the saga proceeds even if Redis is down.
  if (options?.eventKey) {
    try {
      if (await isAlreadyProcessed(options.eventKey, deps.redis)) {
        logger.info('saga:duel:dedup', { eventKey: options.eventKey, player1, player2 });
        return;
      }
      await markProcessed(options.eventKey, deps.redis);
    } catch (redisErr) {
      logger.warn('saga:dedup:redis_error', {
        eventKey: options.eventKey,
        error: errorMsg(redisErr),
      });
      // Fallback to in-memory check — don't block the saga on Redis failure
      if (await isAlreadyProcessed(options.eventKey)) {
        logger.info('saga:duel:dedup_fallback', { eventKey: options.eventKey, player1, player2 });
        return;
      }
      await markProcessed(options.eventKey);
    }
  }

  logger.info('saga:duel:start', { player1, player2, gameType, tierId });

  // Step 1: Notify both players — match is pending.
  // Wrapped in try/catch: notification is best-effort UX; if the session
  // layer throws (closed sockets, OOM during JSON.stringify, broken impl),
  // the saga MUST continue with createDuel rather than propagate the error
  // to the bot.ts caller. Property test INV-NoCrash pins this contract.
  try {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'match:pending',
      payload: { gameType, tier: tierId },
    });
  } catch (err) {
    logger.warn('saga:notify:pending_failed', {
      player1,
      player2,
      error: errorMsg(err),
    });
  }

  // Step 2: Submit createDuel on-chain (with timeout protection)
  const SAGA_TIMEOUT_MS = deps.config?.sagaTimeoutMs ?? 120_000;
  let fenceTokenValue: bigint | undefined;

  try {
    // Acquire fencing token if available (prevents stale-lock scenarios)
    if (deps.fencingToken) {
      fenceTokenValue = await deps.fencingToken.next(
        `duel:${player1.toLowerCase()}:${player2.toLowerCase()}`,
      );
    }

    // Fail-fast if circuit breaker is open (too many recent failures)
    let txHash: `0x${string}` | undefined;
    await duelCircuitBreaker.execute(async () => {
      txHash = await withAbortTimeout(
        deps.duelCreator.createDuel(player1, player2, gameType, tierId),
        SAGA_TIMEOUT_MS,
      );
    });

    logger.info('saga:duel:tx_submitted', {
      player1,
      player2,
      gameType,
      tierId,
      fenceToken: fenceTokenValue?.toString(),
      txHash,
    });

    // Fast-path: materialize the duel immediately on receipt success when the
    // caller provided onReceiptSuccess (human + bot paths). In the success
    // path createDuel resolved with the txHash up front; parsing the receipt
    // now avoids the ~3.5 min EventProcessor lag. Optional + try/catched —
    // failure never compensates (trust-chain; EventProcessor catches up and
    // the idempotency guard prevents duplication).
    if (txHash && deps.onReceiptSuccess) {
      try {
        await deps.onReceiptSuccess(txHash);
      } catch (onErr) {
        logger.error('saga:on_receipt_success:failed', {
          player1,
          player2,
          txHash,
          error: errorMsg(onErr),
          note: 'EventProcessor fallback will catch up',
        });
      }
    }
  } catch (err) {
    // Step 4: COMPENSATE — restore players to pre-match state
    // Remove eventKey from processed set so a retry with the same eventKey
    // can proceed. The saga failed and compensated — the operation did not
    // complete, so idempotency should not block a legitimate retry.
    // Wrapped in try/catch: Redis SREM can reject on transient failure.
    // Compensation MUST always run — players are in inDuel state.
    if (options?.eventKey) {
      try {
        await removeProcessed(options.eventKey, deps.redis);
      } catch (removeErr) {
        logger.warn('saga:dedup:remove_failed', {
          eventKey: options.eventKey,
          error: errorMsg(removeErr),
        });
      }
    }

    // Receipt-check guard (Decision #1): verify on-chain tx status before
    // compensating. When createDuel throws due to RPC timeout/circuit-breaker
    // the tx may have already been confirmed on-chain. Compensating in that
    // case loses player funds (ALREADY_IN_DUEL on retry).
    // Decision #3: if receiptCheck itself fails (RPC down), DO NOT compensate
    // — trust the chain. A later reconciliation process resolves the state.
    // When receiptCheck is not provided (existing code path), fall back to
    // always-compensating for backward compatibility.
    const txHash = deps.duelCreator.txHash;
    logger.info('saga:receipt-check', {
      hasTxHash: !!txHash,
      txHash,
      hasReceiptCheck: !!deps.receiptCheck,
    });

    // When there is a txHash and the saga failed, log a warning before
    // attempting receipt-check — in case the RPC timeout means the tx
    // already landed on-chain and the receipt-check will confirm it.
    // This preserves diagnostic context that would otherwise be lost.
    if (txHash) {
      logger.warn('saga:duel:timeout_possible_success', {
        player1,
        player2,
        txHash,
        error: errorMsg(err),
      });
    }
    if (txHash && deps.receiptCheck) {
      try {
        const result = await deps.receiptCheck(txHash);
        if (result?.status === 'success') {
          logger.info('saga:duel:receipt_success', {
            player1,
            player2,
            txHash,
            note: 'Receipt confirmed on-chain — not compensating, EventProcessor will handle DuelCreated',
          });
          // Fire the onReceiptSuccess callback so the caller can materialize
          // the duel immediately instead of waiting for the slow EventProcessor.
          if (deps.onReceiptSuccess) {
            try {
              await deps.onReceiptSuccess(txHash);
            } catch (onErr) {
              logger.error('saga:on_receipt_success:failed', {
                player1,
                player2,
                txHash,
                error: errorMsg(onErr),
              });
            }
          }
          return; // NO compensation — trust the chain
        }
      } catch (receiptErr) {
        // RPC unavailable — DO NOT compensate (trust-chain principle).
        // A reconciliation process will resolve the on-chain state.
        logger.error('saga:duel:receipt_unavailable', {
          player1,
          player2,
          error: errorMsg(receiptErr),
          note: 'RPC unreachable — NOT compensating (trust-chain). Reconciliation will resolve.',
        });
        // Emit escalation for monitoring
        try {
          deps.bus?.emit('CompensationEscalation', {
            player: player1,
            error: 'receipt_check_failed_trust_chain',
            step: 'createDuel_receipt_unavailable',
            txHash,
          });
          deps.bus?.emit('CompensationEscalation', {
            player: player2,
            error: 'receipt_check_failed_trust_chain',
            step: 'createDuel_receipt_unavailable',
            txHash,
          });
        } catch (busErr) {
          logger.warn('saga:bus:escalation_failed', {
            error: errorMsg(busErr),
          });
        }
        return; // NOT compensating — trust-chain
      }
    }

    // Receipt is failure (or no txHash) — compensate as usual
    logger.error('saga:duel:failed', {
      player1,
      player2,
      error: errorMsg(err),
    });
    try {
      await sagaCompensate(match, gameType, tierId, deps, err);
    } catch (compErr) {
      logger.error('saga:compensate:failed', {
        player1,
        player2,
        error: errorMsg(compErr),
      });
    }
  }
}