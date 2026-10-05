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

import type { GameType } from '@cryptoduels/shared/types/duel';
import { Effect } from 'effect';
import type { Redis } from 'ioredis';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { DuelTxHashError } from '../../duels/creator.js';
import { makeCircuitBreaker } from '../../infra/effect-circuit-breaker.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { logger, WideEvent } from '../../logger.js';
import {
  checkReceiptBeforeCompensate,
  compensate as sagaCompensate,
} from './create-duel-compensate.js';
import {
  errorMsg,
  isAlreadyProcessed,
  markProcessed,
  removeProcessed,
} from './create-duel-saga-idempotency.js';
import type { DLQStore } from './dlq.js';
import { DLQ_KEY, enqueueDLQ } from './dlq.js';
import { createSagaEngine, type SagaContext, type SagaStep } from './saga-step.js';

// ── On-chain inDuel pre-flight check ─────────────────────────────────

function createOnChainInDuelCheckStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
  return {
    name: 'checkOnChainInDuel',
    canRollback: false,
    execute: async (ctx) => {
      if (!deps.onChainDuelCheck) return; // best-effort, not a hard failure
      try {
        const player1InDuel = await deps.onChainDuelCheck(ctx.player1);
        const player2InDuel = await deps.onChainDuelCheck(ctx.player2);
        if (player1InDuel || player2InDuel) {
          throw new PlayerAlreadyInDuelError(
            player1InDuel ? ctx.player1 : ctx.player2,
            player2InDuel ? ctx.player2 : ctx.player1,
          );
        }
      } catch (err) {
        if (err instanceof PlayerAlreadyInDuelError) throw err; // real violation
        // RPC error or other transient: best-effort, log and proceed
        logger.warn('saga:inDuel_check_failed', {
          player1: ctx.player1,
          player2: ctx.player2,
          error: err instanceof Error ? err.message : String(err),
          note: 'continuing without on-chain inDuel check',
        });
      }
    },
  };
}

class PlayerAlreadyInDuelError extends Error {
  constructor(
    public readonly inDuelPlayer: `0x${string}`,
    public readonly otherPlayer: `0x${string}`,
  ) {
    super('Player already in duel');
  }
}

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

function createNotifyPendingStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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

function createFencingTokenStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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
  const VRF_TIMEOUT_MS = deps.config?.vrfTimeoutMs ?? 300_000;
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
                VRF_TIMEOUT_MS,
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

function createOnReceiptSuccessStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
  return {
    name: 'onReceiptSuccess',
    // Stryker disable next-line BooleanLiteral: canRollback is step metadata — createSagaEngine never reads it
    canRollback: false,
    execute: async (ctx) => {
      if (ctx.txHash && deps.onReceiptSuccess) {
        try {
          await deps.onReceiptSuccess(ctx.txHash);
        } catch (onErr) {
          // Log-only catch: a throwing onReceiptSuccess is a seam-contract
          // violation — production materializeDuelFromReceipt degrades
          // internally (its own catch keeps EventProcessor as the recovery
          // path and delivers the match:found fallback itself). Never
          // compensate here: the receipt is `success`, the duel is live.
          // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('saga:on_receipt_success:failed', {
            player1: ctx.player1,
            player2: ctx.player2,
            txHash: ctx.txHash,
            error: errorMsg(onErr),
            note: 'EventProcessor remains authoritative for the live duel',
          });
        }
      }
    },
  };
}

// ── Receipt-check helper (extracted to create-duel-compensate.ts) ────

// ── SagaDeps interface ───────────────────────────────────────────────

export interface SagaDeps {
  /** On-chain inDuel check — reads vault.inDuel(player) before createDuel tx. */
  readonly onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
  readonly duelCreator: {
    createDuel(
      p1: `0x${string}`,
      p2: `0x${string}`,
      gameType: GameType,
      tierId: number,
    ): Promise<`0x${string}`>;
    cancelDuel?(duelId: bigint): Promise<`0x${string}`>;
  };
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: {
    notifyPlayers(addresses: `0x${string}`[], msg: Record<string, unknown>): void;
    notifyPlayer(address: `0x${string}`, msg: Record<string, unknown>): boolean;
  };
  readonly receiptCheck?: (txHash: string) => Promise<{ status: 'success' | 'failure' } | null>;
  readonly onReceiptSuccess?: (txHash: string) => Promise<void>;
  readonly bus?: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void };
  readonly config?: {
    vrfTimeoutMs?: number;
  };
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
export { PlayerAlreadyInDuelError };

// ── Top-level saga ───────────────────────────────────────────────────

export async function createDuelSaga(
  match: Readonly<MatchResult>,
  gameType: GameType,
  tierId: number,
  deps: Readonly<SagaDeps>,
  options?: Readonly<SagaOptions>,
): Promise<void> {
  const { player1, player2 } = match;
  const _wideStart = Date.now();

  // Idempotency check
  if (options?.eventKey) {
    try {
      if (await isAlreadyProcessed(options.eventKey, deps.redis)) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.info('saga:duel:dedup', { eventKey: options.eventKey, player1, player2 });
        new WideEvent('saga:duel:create')
          .add('event', 'saga:duel:create')
          .add('playerId', player1)
          .add('gameType', gameType)
          .add('tierId', tierId)
          .add('outcome', 'rejected')
          .add('errorCode', 'DUPLICATE_EVENT_KEY')
          .add('latencyMs', Date.now() - _wideStart)
          .info();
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
        new WideEvent('saga:duel:create')
          .add('event', 'saga:duel:create')
          .add('playerId', player1)
          .add('gameType', gameType)
          .add('tierId', tierId)
          .add('outcome', 'rejected')
          .add('errorCode', 'DUPLICATE_EVENT_KEY')
          .add('latencyMs', Date.now() - _wideStart)
          .info();
        return;
      }
      await markProcessed(options.eventKey);
    }
  }

  // Stryker disable next-line CallExpression: log line; removal alters no behavior
  logger.info('saga:duel:start', { player1, player2, gameType, tierId });

  const steps: SagaStep<DuelSagaContext>[] = [
    createNotifyPendingStep(deps),
    createOnChainInDuelCheckStep(deps),
    createFencingTokenStep(deps),
    createSubmitDuelStep(deps),
    createOnReceiptSuccessStep(deps),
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
    new WideEvent('saga:duel:create')
      .add('event', 'saga:duel:create')
      .add('playerId', player1)
      .add('duelId', ctx.txHash?.toString())
      .add('gameType', gameType)
      .add('tierId', tierId)
      .add('outcome', 'ok')
      .add('latencyMs', Date.now() - _wideStart)
      .info();
    return; // Success — all steps completed
  } catch (err) {
    ctx.error = err instanceof Error ? err.message : String(err);
    if (err instanceof DuelTxHashError) {
      ctx.txHash = err.txHash;
    }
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

  // Prefer the saga's own txHash (ctx — set by submitCreateDuel from the
  // createDuel return, or captured from DuelTxHashError in the catch block).
  const txHash = ctx.txHash;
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
    new WideEvent('saga:duel:create')
      .add('event', 'saga:duel:create')
      .add('playerId', player1)
      .add('duelId', txHash.toString())
      .add('gameType', gameType)
      .add('tierId', tierId)
      .add('outcome', 'ok')
      .add('latencyMs', Date.now() - _wideStart)
      .info();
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
    new WideEvent('saga:duel:create')
      .add('event', 'saga:duel:create')
      .add('playerId', player1)
      .add('duelId', txHash?.toString())
      .add('gameType', gameType)
      .add('tierId', tierId)
      .add('outcome', 'error')
      .add('errorCode', ctx.error ?? 'irreversible_boundary_failure')
      .add('latencyMs', Date.now() - _wideStart)
      .error();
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
    } catch (emitErr) {
      // Stryker disable next-line CallExpression: log-only — bus throw must not propagate per INV-Atomicity
      logger.error('saga:compensation_escalation:emit_failed', {
        player1,
        player2,
        error: errorMsg(emitErr),
        note: 'best-effort emit — escalation lost',
      });
    }
  }

  // ── Wide event (canonical log line) ─────────────────────────────
  new WideEvent('saga:duel:create')
    .add('event', 'saga:duel:create')
    .add('playerId', player1)
    .add('duelId', ctx.txHash?.toString())
    .add('gameType', gameType)
    .add('tierId', tierId)
    .add('outcome', 'error')
    .add('errorCode', ctx.error ?? 'compensation_failed')
    .add('latencyMs', Date.now() - _wideStart)
    .error();
}
