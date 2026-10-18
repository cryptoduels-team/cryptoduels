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

/**
 * Create Duel Saga — step definitions.
 *
 * Extracted from create-duel-saga.ts to keep orchestration and step
 * definitions under the 400-line production cap. Pure code motion: behaviour,
 * names, ordering and compensation metadata are unchanged.
 */
import { Effect } from 'effect';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { DuelTxHashError } from '../../duels/creator.js';
import { makeCircuitBreaker } from '../../infra/effect-circuit-breaker.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import { logger, WideEvent } from '../../logger.js';
import { receiptConfirmsNoCompensation } from './create-duel-compensate.js';
import type { DuelSagaContext, SagaDeps } from './create-duel-saga.js';
import { errorMsg } from './create-duel-saga-idempotency.js';
import type { SagaStep } from './saga-step.js';

export function createNotifyPendingStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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

export function createFencingTokenStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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

export function createSubmitDuelStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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

export function createOnReceiptSuccessStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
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
