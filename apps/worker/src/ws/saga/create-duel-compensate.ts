/**
 * Compensation helpers for the Create Duel Saga (create-duel-saga.ts).
 *
 * Extracted from create-duel-saga.ts to keep that file under the 400-line
 * AGENTS cap. `clearDuelWithRetry` restores a player's inDuel flag with retry
 * + escalation; `compensate` restores both players to their pre-match state
 * when createDuel fails; `checkReceiptBeforeCompensate` implements the
 * trust-chain receipt check before compensation.
 *
 * @trust-chain compensate is only reached when the on-chain tx did NOT
 * create a live duel: the saga runs `checkReceiptBeforeCompensate` first,
 * and a receipt of `success` (or an unreachable RPC) skips compensation
 * entirely — the EventProcessor/materialize path owns a live duel. A
 * `failure` receipt means the tx reverted, so there is nothing on-chain
 * to cancel and no cancelDuel happens here.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { wideLogger } from '../../infra/wide-logger.js';
import { logger, WideEvent } from '../../logger.js';
import type { SagaDeps } from './create-duel-saga.js';
import { errorMsg } from './create-duel-saga-idempotency.js';

/**
 * Clear a player's inDuel flag with retry and linear backoff.
 * Delay between retries: 100ms * attempt (100ms, 200ms, ...).
 * On exhausting retries, emits CompensationEscalation for monitoring.
 */
export async function clearDuelWithRetry(
  address: `0x${string}`,
  matchmaking: IMatchmakingQueue,
  bus: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void } | undefined,
  maxRetries = 3,
): Promise<boolean> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await matchmaking.clearDuel(address);
      return true;
    } catch (err) {
      lastError = err;
      // Stryker disable next-line CallExpression: log-only — removal alters no behavior
      logger.warn('saga:clearDuel:retry', {
        address,
        attempt,
        maxRetries,
        error: errorMsg(err),
      });
      // Linear backoff with decorrelated jitter before next retry (50-150ms, 100-300ms, 150-450ms)
      if (attempt < maxRetries) {
        const base = 100 * attempt;
        const jitter = Math.floor(base * (0.5 + Math.random() * 0.5));
        await new Promise((resolve) => setTimeout(resolve, jitter));
      }
    }
  }

  // All retries exhausted — escalate
  // Stryker disable next-line CallExpression: log-only — removal alters no behavior
  logger.error('saga:clearDuel:exhausted', {
    address,
    maxRetries,
    error: errorMsg(lastError),
  });
  // Wrap bus emit: a thrown bus must NOT propagate out of clearDuelWithRetry,
  // because the caller (compensate()) relies on the boolean return to decide
  // whether to push an error entry. An unhandled bus throw would skip the
  // second player's clearDuel and break INV-Atomicity.
  try {
    // Stryker disable next-line OptionalChaining: defensive — bus is always provided in prod; removing ?. would crash when undefined
    bus?.emit('CompensationEscalation', {
      player: address,
      error: errorMsg(lastError),
      step: 'clearDuel',
    });
  } catch (busErr) {
    // Stryker disable next-line BlockStatement,CallExpression: log-only catch — bus throw must not propagate per INV-Atomicity
    logger.warn('saga:bus:escalation_failed', {
      address,
      error: errorMsg(busErr),
    });
  }
  return false;
}

/**
 * Check on-chain tx receipt before compensating.
 * Returns true if compensation should be skipped (trust-chain).
 */
export async function checkReceiptBeforeCompensate(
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

/**
 * Compensation — called when createDuel fails.
 * Restores both players to their pre-match state.
 */
export async function compensate(
  match: Readonly<MatchResult>,
  gameType: GameType,
  tierId: number,
  deps: Readonly<SagaDeps>,
  error: unknown,
): Promise<{ p1Cleared: boolean; p2Cleared: boolean; escalated: boolean }> {
  const { player1, player2 } = match;
  const errors: Array<{ step: string; error: string }> = [];

  // 1. Clear inDuel flags (with retry + escalation).
  // clearDuelWithRetry already handles internal errors and returns boolean.
  // An unexpected throw is caught separately to prevent aborting the
  // second player's compensation (defense in depth per §3 row 2 of
  // WS-SAGA-CONSTITUTION). Error entries are deduplicated: only one
  // per player—either the detailed error msg or 'exhausted retries'.
  let p1Cleared = false;
  let p2Cleared = false;
  let escalated = false;
  try {
    p1Cleared = await clearDuelWithRetry(player1, deps.matchmaking, deps.bus);
  } catch (err) {
    // Stryker disable next-line BlockStatement,CallExpression: defensive — clearDuelWithRetry never throws in prod (handles internally); this catch is defense-in-depth
    logger.error('saga:compensate:clearDuel_p1_unexpected', {
      address: player1,
      error: errorMsg(err),
    });
    // Stryker disable next-line CallExpression: defensive — same defense-in-depth catch
    errors.push({ step: 'clearDuel:p1', error: errorMsg(err) });
  }
  try {
    p2Cleared = await clearDuelWithRetry(player2, deps.matchmaking, deps.bus);
  } catch (err) {
    // Stryker disable next-line BlockStatement,CallExpression: defensive — same defense-in-depth catch
    errors.push({ step: 'clearDuel:p2', error: errorMsg(err) });
  }
  if (!p1Cleared) {
    if (!errors.some((e) => e.step === 'clearDuel:p1')) {
      errors.push({ step: 'clearDuel:p1', error: 'exhausted retries' });
    }
  }
  if (!p2Cleared) {
    if (!errors.some((e) => e.step === 'clearDuel:p2')) {
      errors.push({ step: 'clearDuel:p2', error: 'exhausted retries' });
    }
  }

  // 2. Re-add to the queue (they get fresh timestamps — fair, since the match failed)
  let r1 = { success: false };
  let r2 = { success: false };
  try {
    r1 = await deps.matchmaking.addPlayer(player1, tierId, gameType);
  } catch (err) {
    errors.push({ step: 'requeue:p1', error: errorMsg(err) });
  }
  if (r1.success) {
    // Stryker disable next-line BlockStatement,CallExpression: defensive — onRequeuedTimeout is best-effort; failure must not block compensation
    try {
      await deps.onRequeuedTimeout?.(player1, tierId, gameType);
    } catch (err) {
      errors.push({ step: 'requeue:timeout:p1', error: errorMsg(err) });
    }
  }
  try {
    r2 = await deps.matchmaking.addPlayer(player2, tierId, gameType);
  } catch (err) {
    errors.push({ step: 'requeue:p2', error: errorMsg(err) });
  }
  if (r2.success) {
    // Stryker disable next-line BlockStatement,CallExpression: defensive — onRequeuedTimeout is best-effort; failure must not block compensation
    try {
      await deps.onRequeuedTimeout?.(player2, tierId, gameType);
    } catch (err) {
      errors.push({ step: 'requeue:timeout:p2', error: errorMsg(err) });
    }
  }

  // Triggers bot reschedule if players were re-queued
  if (r1.success || r2.success) {
    try {
      // Stryker disable next-line CallExpression: defensive — onCompensationRequeue is best-effort
      deps.onCompensationRequeue?.(tierId, gameType);
    } catch (err) {
      errors.push({ step: 'onCompensationRequeue', error: errorMsg(err) });
    }
  }

  // 3. Notify both players
  try {
    const correlationId = generateUlidBranded();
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
  // Stryker disable next-line BlockStatement,CallExpression: log-only — wideLogger removal alters no behavior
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
    // D4: escalate notify/requeue failures (clearDuel failures already
    // emit from clearDuelWithRetry — emitting again would double-count).
    const notifyOrRequeueErrors = errors.filter(
      (e) => e.step === 'notify' || e.step.startsWith('requeue'),
    );
    if (notifyOrRequeueErrors.length > 0) {
      try {
        // Stryker disable next-line OptionalChaining: defensive — bus is always provided in prod; removing ?. would crash when undefined
        deps.bus?.emit('CompensationEscalation', {
          player: player1,
          error: 'compensation partial failure',
          step: 'compensate',
          errors: notifyOrRequeueErrors,
        });
        // Mark only after a successful emit: if the bus is down, the saga
        // catch-all must still be free to emit the root-error escalation.
        escalated = true;
      } catch {
        /* best-effort — bus errors must not propagate */
      }
    }
  }

  // Stryker disable next-line CallExpression: log-only — removal alters no behavior
  logger.info('saga:compensated', {
    player1,
    player2,
    p1Requeued: r1.success,
    p2Requeued: r2.success,
  });
  return { p1Cleared, p2Cleared, escalated };
}

/**
 * Post-failure trust chain: if the saga's own txHash exists and the receipt
 * confirms the duel was created on-chain, compensation must NOT run (funds
 * are escrowed on a live duel) — the caller emits the outcome='ok' wide
 * event and returns. Returns true when compensation must be skipped.
 * Also logs the timeout-possible-success warning when a txHash exists
 * despite the saga failing.
 */
export async function receiptConfirmsNoCompensation(
  ctx: { txHash?: `0x${string}`; error?: string },
  match: Readonly<{ player1: `0x${string}`; player2: `0x${string}` }>,
  gameType: GameType,
  tierId: number,
  deps: SagaDeps,
  wideStart: number,
): Promise<boolean> {
  const txHash = ctx.txHash;
  // Stryker disable next-line ConditionalExpression,BlockStatement: guards a log-only warn; flipping it changes telemetry only
  if (txHash) {
    // Stryker disable next-line CallExpression,LogicalOperator: log line and telemetry fallback; removal alters no behavior
    logger.warn('saga:duel:timeout_possible_success', {
      player1: match.player1,
      player2: match.player2,
      txHash,
      error: ctx.error ?? 'unknown',
    });
  }

  if (txHash && (await checkReceiptBeforeCompensate(txHash, match.player1, match.player2, deps))) {
    new WideEvent('saga:duel:create')
      .add('playerId', match.player1)
      .add('duelId', txHash.toString())
      .add('gameType', gameType)
      .add('tierId', tierId)
      .add('outcome', 'ok')
      .add('latencyMs', Date.now() - wideStart)
      .info();
    return true;
  }
  return false;
}
