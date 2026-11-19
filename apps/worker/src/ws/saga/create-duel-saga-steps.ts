/**
 * Create Duel Saga — step definitions.
 *
 * After ADR-0036 (queue-entry-payments T4): the worker no longer signs
 * createDuel. The saga is a notification flow:
 *   1. notifyPlayers (match:pending) — best-effort
 *   2. on-chain inDuel pre-flight check — best-effort guard
 *   3. notify both players to commit (match:commit_required) — best-effort
 *
 * On failure (e.g. PlayerAlreadyInDuelError): compensation runs.
 *
 * Pure code motion relative to create-duel-saga.ts — behaviour, names,
 * ordering and compensation metadata are unchanged.
 */

import { logger } from '../../logger.js';
import type { DuelSagaContext, SagaDeps } from './create-duel-saga.js';
import { errorMsg } from './create-duel-saga-idempotency.js';
import type { SagaStep } from './saga-step.js';

/**
 * Timeout for the match:commit_required notification.
 * Players must call createDuelFromQueue() within this window;
 * the worker does not sign anything — this is a client-side
 * coordination deadline, not an on-chain timeout.
 */
const COMMIT_TIMEOUT_MS = 120_000;

// ── notifyPending — extracted from create-duel-saga.ts (no change) ──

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

// ── notifyCommit — NEW: replaces createSubmitDuelStep ───────────────

/**
 * Notify both players to create the duel themselves via
 * createDuelFromQueue(p1, p2, gameType, tierId).
 *
 * This is best-effort: a failure here does NOT block the saga.
 * The on-chain duel does NOT depend on this notification —
 * either player can submit the transaction as long as both
 * are escrowed in the queue.
 */
export function createNotifyCommitStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
  return {
    name: 'notifyPlayers:match:commit_required',
    canRollback: false,
    execute: async (ctx) => {
      // Absolute server-clock deadline (unix seconds) — the client counts down
      // to it verbatim, no client-clock arithmetic (L20/S20 — clock skew).
      const expiresAt = Math.floor(Date.now() / 1000) + Math.floor(COMMIT_TIMEOUT_MS / 1000);
      // Each player gets the OTHER address as opponent, role=creator.
      // Under ADR-0036 there is no creator/joiner — role is a client tiebreaker.
      const payload1 = {
        role: 'creator' as const,
        opponent: ctx.player2,
        gameType: ctx.gameType,
        tier: ctx.tierId,
        expiresAt,
      };
      try {
        deps.sessions.notifyPlayer(ctx.player1, {
          type: 'match:commit_required',
          payload: payload1,
        });
      } catch (err) {
        // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('saga:notify:commit_failed', {
          player: ctx.player1,
          gameType: ctx.gameType,
          tierId: ctx.tierId,
          error: errorMsg(err),
        });
      }
      const payload2 = {
        role: 'creator' as const,
        opponent: ctx.player1,
        gameType: ctx.gameType,
        tier: ctx.tierId,
        expiresAt,
      };
      try {
        deps.sessions.notifyPlayer(ctx.player2, {
          type: 'match:commit_required',
          payload: payload2,
        });
      } catch (err) {
        // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('saga:notify:commit_failed', {
          player: ctx.player2,
          gameType: ctx.gameType,
          tierId: ctx.tierId,
          error: errorMsg(err),
        });
      }
    },
  };
}
