/**
 * Create Duel Saga — orchestrates the match→createDuel→notify flow with compensation.
 *
 * Refactored from a 333-line monolith into a step-based architecture:
 *   1. notifyPlayers (best-effort)
 *   2. acquireFencingToken (optional)
 *   3. submitCreateDuel (on-chain, with timeout + circuit breaker)
 *   4. fastPathOnReceiptSuccess (optional, trust-chain)
 *
 * On failure: receipt-check guard → compensate (clearDuel, requeue, notify, log).
 * After the irreversible boundary (resolveDuel), compensation is skipped and
 * the saga is marked failed-needs-manual with a DLQ entry.
 *
 * The top-level API is unchanged — all existing tests pass without modification.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { Effect } from 'effect';
import type { Redis } from 'ioredis';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { makeCircuitBreaker } from '../../infra/effect-circuit-breaker.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import { compensate as sagaCompensate } from './create-duel-compensate.js';
import {
  errorMsg,
  isAlreadyProcessed,
  markProcessed,
  removeProcessed,
} from './create-duel-saga-idempotency.js';
import type { DLQStore } from './dlq.js';
import { DLQ_KEY, enqueueDLQ } from './dlq.js';
import { createSagaEngine, type SagaContext, type SagaStep } from './saga-step.js';

// ── Circuit breaker for createDuel on-chain calls ────────────────────

const duelCircuitBreaker = makeCircuitBreaker({
  name: 'createDuel',
  threshold: 3,
  cooldownMs: 30_000,
  halfOpenMax: 1,
});

/** Reset the circuit breaker to CLOSED state. For testing/admin use. */
export function resetDuelCircuitBreaker(): void {
  Effect.runSync(duelCircuitBreaker.reset);
}

// ── Saga context ──────────────────────────────────────────────────────

interface DuelSagaContext extends SagaContext {
  player1: `0x${string}`;
  player2: `0x${string}`;
  gameType: GameType;
  tierId: number;
  txHash?: `0x${string}`;
  fenceTokenValue?: bigint;
  eventKey?: string;
  redis?: Redis;
  error?: string;
}

// ── Saga step definitions ─────────────────────────────────────────────

function createNotifyPendingStep(deps: SagaDeps, _match: MatchResult): SagaStep<DuelSagaContext> {
  return {
    name: 'notifyPlayers:match:pending',
    // Stryker disable next-line BooleanLiteral: canRollback is step metadata — createSagaEngine never reads it
    canRollback: false,
    execute: async (ctx) => {
      try {
        deps.sessions.notifyPlayers([ctx.player1, ctx.player2], {
          type: 'match:pending',
          payload: { gameType: ctx.gameType, tier: ctx.tierId },
        });
      } catch (err) {
        // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('saga:notify:pending_failed', {
          player1: ctx.player1,
          player2: ctx.player2,
          error: errorMsg(err),
        });
      }
    },
  };
}

function createFencingTokenStep(deps: SagaDeps, _match: MatchResult): SagaStep<DuelSagaContext> {
  return {
    name: 'acquireFencingToken',
    // Stryker disable next-line BooleanLiteral: canRollback is step metadata — createSagaEngine never reads it
    canRollback: false,
    execute: async (ctx) => {
      if (deps.fencingToken) {
        ctx.fenceTokenValue = await deps.fencingToken.next(
          `duel:${ctx.player1.toLowerCase()}:${ctx.player2.toLowerCase()}`,
        );
      }
    },
  };
}

function createSubmitDuelStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
  const SAGA_TIMEOUT_MS = deps.config?.sagaTimeoutMs ?? 120_000;
  return {
    name: 'submitCreateDuel',
    // Stryker disable next-line BooleanLiteral: canRollback is step metadata — createSagaEngine never reads it
    canRollback: false,
    execute: async (ctx) => {
      const txHash = await Effect.runPromise(
        duelCircuitBreaker.run(
          Effect.tryPromise({
            try: () =>
              withAbortTimeout(
                deps.duelCreator.createDuel(ctx.player1, ctx.player2, ctx.gameType, ctx.tierId),
                SAGA_TIMEOUT_MS,
              ),
            catch: (e) => e,
          }),
        ) as Effect.Effect<`0x${string}`, unknown, never>,
      );
      ctx.txHash = txHash;
      logger.info('saga:duel:tx_submitted', {
        player1: ctx.player1,
        player2: ctx.player2,
        gameType: ctx.gameType,
        tierId: ctx.tierId,
        fenceToken: ctx.fenceTokenValue?.toString(),
        txHash,
      });
    },
  };
}

function createOnReceiptSuccessStep(
  deps: SagaDeps,
  _match: MatchResult,
): SagaStep<DuelSagaContext> {
  return {
    name: 'onReceiptSuccess',
    // Stryker disable next-line BooleanLiteral: canRollback is step metadata — createSagaEngine never reads it
    canRollback: false,
    execute: async (ctx) => {
      if (ctx.txHash && deps.onReceiptSuccess) {
        try {
          await deps.onReceiptSuccess(ctx.txHash);
        } catch (onErr) {
          // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('saga:on_receipt_success:failed', {
            player1: ctx.player1,
            player2: ctx.player2,
            txHash: ctx.txHash,
            error: errorMsg(onErr),
            note: 'EventProcessor fallback will catch up',
          });
        }
      }
    },
  };
}

// ── Receipt-check helper (extracted from original monolith) ──────────

/**
 * Check on-chain tx receipt before compensating.
 * Returns true if compensation should be skipped (trust-chain).
 */
async function checkReceiptBeforeCompensate(
  txHash: `0x${string}`,
  player1: `0x${string}`,
  player2: `0x${string}`,
  deps: SagaDeps,
): Promise<boolean> {
  if (!txHash || !deps.receiptCheck) return false;

  // Stryker disable next-line CallExpression,BooleanLiteral: log line and telemetry flags; removal alters no behavior
  logger.info('saga:receipt-check', { hasTxHash: true, txHash, hasReceiptCheck: true });

  try {
    const result = await deps.receiptCheck(txHash);
    if (result?.status === 'success') {
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('saga:duel:receipt_success', {
        player1,
        player2,
        txHash,
        note: 'Receipt confirmed on-chain — not compensating, EventProcessor will handle DuelCreated',
      });
      // Stryker disable next-line ConditionalExpression: equivalent — with an absent callback the call throws into the log-only catch below, so the trust-chain skip is identical
      if (deps.onReceiptSuccess) {
        try {
          await deps.onReceiptSuccess(txHash);
        } catch (onErr) {
          // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('saga:on_receipt_success:failed', {
            player1,
            player2,
            txHash,
            error: errorMsg(onErr),
          });
        }
      }
      return true;
    }
  } catch (receiptErr) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.error('saga:duel:receipt_unavailable', {
      player1,
      player2,
      error: errorMsg(receiptErr),
      note: 'RPC unreachable — NOT compensating (trust-chain). Reconciliation will resolve.',
    });
    try {
      // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is caught by the adjacent log-only catch, same trust-chain outcome
      deps.bus?.emit('CompensationEscalation', {
        player: player1,
        error: 'receipt_check_failed_trust_chain',
        step: 'createDuel_receipt_unavailable',
        txHash,
      });
      // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is caught by the adjacent log-only catch, same trust-chain outcome
      deps.bus?.emit('CompensationEscalation', {
        player: player2,
        error: 'receipt_check_failed_trust_chain',
        step: 'createDuel_receipt_unavailable',
        txHash,
      });
    } catch (busErr) {
      // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.warn('saga:bus:escalation_failed', { error: errorMsg(busErr) });
    }
    return true;
  }
  return false;
}

// ── SagaDeps interface ───────────────────────────────────────────────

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
  readonly receiptCheck?: (txHash: string) => Promise<{ status: 'success' | 'failure' } | null>;
  readonly onReceiptSuccess?: (txHash: string) => Promise<void>;
  readonly bus?: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void };
  readonly config?: { sagaTimeoutMs?: number };
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  readonly onRequeuedTimeout?: (
    player: `0x${string}`,
    tierId: number,
    gameType: GameType,
  ) => Promise<void>;
  readonly fencingToken?: FencingToken;
  readonly redis?: Redis;
}

export interface SagaOptions {
  readonly eventKey?: string;
}

export { clearDuelWithRetry, compensate } from './create-duel-compensate.js';
export { generateMatchEventKey, resetProcessedEventKeys } from './create-duel-saga-idempotency.js';

// ── Top-level saga ───────────────────────────────────────────────────

export async function createDuelSaga(
  match: Readonly<MatchResult>,
  gameType: GameType,
  tierId: number,
  deps: Readonly<SagaDeps>,
  options?: Readonly<SagaOptions>,
): Promise<void> {
  const { player1, player2 } = match;

  // Idempotency check
  if (options?.eventKey) {
    try {
      if (await isAlreadyProcessed(options.eventKey, deps.redis)) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.info('saga:duel:dedup', { eventKey: options.eventKey, player1, player2 });
        return;
      }
      await markProcessed(options.eventKey, deps.redis);
    } catch (redisErr) {
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.warn('saga:dedup:redis_error', {
        eventKey: options.eventKey,
        error: errorMsg(redisErr),
      });
      if (await isAlreadyProcessed(options.eventKey)) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.info('saga:duel:dedup_fallback', { eventKey: options.eventKey, player1, player2 });
        return;
      }
      await markProcessed(options.eventKey);
    }
  }

  // Stryker disable next-line CallExpression: log line; removal alters no behavior
  logger.info('saga:duel:start', { player1, player2, gameType, tierId });

  const steps: SagaStep<DuelSagaContext>[] = [
    createNotifyPendingStep(deps, match),
    createFencingTokenStep(deps, match),
    createSubmitDuelStep(deps),
    createOnReceiptSuccessStep(deps, match),
  ];

  const ctx: DuelSagaContext = {
    // Stryker disable next-line UnaryOperator: equivalent — the engine overwrites currentStep with the loop index before any read
    currentStep: -1,
    status: 'running',
    data: {},
    player1,
    player2,
    gameType,
    tierId,
    eventKey: options?.eventKey,
    redis: deps.redis,
  };

  try {
    await createSagaEngine(steps, ctx);
    return; // Success — all steps completed
  } catch (err) {
    ctx.error = err instanceof Error ? err.message : String(err);
  }

  // ── Compensation path ──

  // Remove eventKey from processed set so a retry can proceed
  if (options?.eventKey) {
    try {
      await removeProcessed(options.eventKey, deps.redis);
    } catch (removeErr) {
      // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.warn('saga:dedup:remove_failed', {
        eventKey: options.eventKey,
        error: errorMsg(removeErr),
      });
    }
  }

  const txHash = deps.duelCreator.txHash;
  // Stryker disable next-line ConditionalExpression,BlockStatement: guards a log-only warn; flipping it changes telemetry only
  if (txHash) {
    // Stryker disable next-line CallExpression,LogicalOperator: log line and telemetry fallback; removal alters no behavior
    logger.warn('saga:duel:timeout_possible_success', {
      player1,
      player2,
      txHash,
      error: ctx.error ?? 'unknown',
    });
  }

  // Trust-chain: check receipt before compensating
  if (txHash && (await checkReceiptBeforeCompensate(txHash, player1, player2, deps))) {
    return;
  }

  // ── Irreversible boundary check (R3) ──
  // Stryker disable all: unreachable — no createDuelSaga step declares irreversibleBoundaryIndex, so the flag is never set and every mutant here is equivalent
  // If execution crossed the irreversible boundary (resolveDuel succeeded),
  // do NOT compensate — funds are already on-chain.
  if (ctx._pastIrreversibleBoundary) {
    const sagaId = ctx.sagaId ?? `${player1}:${player2}`;
    logger.error('saga:irreversible_boundary_failure', {
      player1,
      player2,
      error: ctx.error,
      note: 'Post-resolve failure — skipping compensation, enqueuing DLQ',
    });

    // Mark saga state as failed-needs-manual
    ctx.status = 'failed-needs-manual';
    if (ctx.redis) {
      try {
        await ctx.redis.hset(`${DLQ_KEY}:state:${sagaId}`, {
          status: 'failed-needs-manual',
          error: ctx.error ?? '',
        });
      } catch {
        /* best-effort */
      }
    }

    // Enqueue to DLQ for manual resolution
    try {
      await enqueueDLQ(
        deps.redis as DLQStore,
        sagaId,
        ctx.error ?? 'Post-resolve step failed',
        `step-${ctx.currentStep}`,
        { player1, player2, gameType, tierId },
        true, // irreversible
      );
    } catch (dlqErr) {
      logger.error('saga:dlq:enqueue_failed', {
        sagaId,
        error: errorMsg(dlqErr),
        note: 'Irreversible failure — DLQ enqueue also failed',
      });
    }

    // Sentry fatal would be emitted here in production
    return; // Do NOT compensate
  }

  // Stryker restore all
  // Compensate as usual (pre-resolve failures)
  logger.error('saga:duel:failed', { player1, player2, error: ctx.error });
  const result = await sagaCompensate(match, gameType, tierId, deps, ctx.error);
  // D4.2: saga catch-all emits CompensationEscalation with root error.
  // Emit ONLY when the compensation produced no prior escalation of its own
  // (clearDuelWithRetry and the partial-failure path already emitted) —
  // otherwise the same saga failure would trigger duplicate escalations.
  if (result.p1Cleared && result.p2Cleared && !result.escalated && ctx.error) {
    try {
      // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is swallowed by the adjacent empty catch, same outcome
      deps.bus?.emit('CompensationEscalation', {
        player: player1,
        error: ctx.error ?? 'unknown',
        step: 'createDuel_failed',
      });
      // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is swallowed by the adjacent empty catch, same outcome
      deps.bus?.emit('CompensationEscalation', {
        player: player2,
        error: ctx.error ?? 'unknown',
        step: 'createDuel_failed',
      });
    } catch {
      /* best-effort — bus errors must not propagate */
    }
  }
}
