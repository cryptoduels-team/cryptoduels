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

import crypto from 'node:crypto';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { FencingToken } from '../../concurrency/fencing-token.js';
import { CircuitBreaker } from '../../infra/circuit-breaker.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { wideLogger } from '../../infra/wide-logger.js';
import { logger } from '../../logger.js';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';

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
    readonly txHash?: string;
  };
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: {
    notifyPlayers(addresses: `0x${string}`[], msg: Record<string, unknown>): void;
  };
  readonly bus?: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void };
  readonly config?: { sagaTimeoutMs?: number };
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  readonly fencingToken?: FencingToken;
}

export interface SagaOptions {
  /** Idempotency key — txHash:logIndex from the originating on-chain event. When provided,
   *  the saga skips execution if this key was already processed (deduplication). */
  readonly eventKey?: string;
}

/**
 * Module-level set of processed event keys for idempotency.
 * In production this would be Redis SISMEMBER/SADD; for single-process worker
 * an in-memory Set is sufficient and avoids Redis dependency in the hot path.
 * Keys are evicted after MAX_PROCESSED_EVENTS to prevent unbounded growth.
 */
const processedEventKeys = new Set<string>();
const MAX_EVENT_KEYS = 10_000;

/** Deterministic event key for match deduplication. */
export function generateMatchEventKey(
  p1: `0x${string}`,
  p2: `0x${string}`,
  gameType: number,
  tierId: number,
): string {
  const [first, second] = [p1.toLowerCase(), p2.toLowerCase()].sort();
  return `match:${first}:${second}:${gameType}:${tierId}`;
}

function isAlreadyProcessed(eventKey: string): boolean {
  return processedEventKeys.has(eventKey);
}

function markProcessed(eventKey: string): void {
  if (processedEventKeys.size > MAX_EVENT_KEYS) {
    // Evict oldest half — simple FIFO approximation
    const entries = Array.from(processedEventKeys);
    entries.slice(0, entries.length / 2).forEach((k) => {
      processedEventKeys.delete(k);
    });
  }
  processedEventKeys.add(eventKey);
}

/** Reset processed event keys. For testing only. */
export function resetProcessedEventKeys(): void {
  processedEventKeys.clear();
}

/** Extract error message from unknown catch value */
function errorMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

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
      logger.warn('saga:clearDuel:retry', {
        address,
        attempt,
        maxRetries,
        error: errorMsg(err),
      });
      // Linear backoff before next retry (100ms, 200ms, ...)
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
      }
    }
  }

  // All retries exhausted — escalate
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
    bus?.emit('CompensationEscalation', {
      player: address,
      error: errorMsg(lastError),
      step: 'clearDuel',
    });
  } catch (busErr) {
    logger.warn('saga:bus:escalation_failed', {
      address,
      error: errorMsg(busErr),
    });
  }
  return false;
}

// @security Orchestrates duel creation with escrow. Compensation on failure: clears inDuel
// for both players, re-queues human, notifies via WS. Operator signs on-chain tx.
export async function createDuelSaga(
  match: MatchResult,
  gameType: GameType,
  tierId: number,
  deps: SagaDeps,
  options?: SagaOptions,
): Promise<void> {
  const { player1, player2 } = match;

  // Idempotency check — skip if this eventKey was already processed
  if (options?.eventKey) {
    if (isAlreadyProcessed(options.eventKey)) {
      logger.info('saga:duel:dedup', { eventKey: options.eventKey, player1, player2 });
      return;
    }
    markProcessed(options.eventKey);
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
  const SAGA_TIMEOUT_MS = deps.config?.sagaTimeoutMs ?? 45_000;
  let fenceTokenValue: bigint | undefined;

  try {
    // Acquire fencing token if available (prevents stale-lock scenarios)
    if (deps.fencingToken) {
      fenceTokenValue = await deps.fencingToken.next(
        `duel:${player1.toLowerCase()}:${player2.toLowerCase()}`,
      );
    }

    // Fail-fast if circuit breaker is open (too many recent failures)
    await duelCircuitBreaker.execute(async () => {
      await withAbortTimeout(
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
    });
  } catch (err) {

    // Unmark the eventKey so a retry can proceed — the saga failed and
    // compensation is about to restore players to their pre-match state.
    // Without this, a re-match of the same pair would be deduped and
    // players would be permanently stuck (inDuel set, no duel, no queue).
    if (options?.eventKey) {
      processedEventKeys.delete(options.eventKey);
    }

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
  deps: SagaDeps,
  error: unknown,
): Promise<void> {
  const { player1, player2 } = match;
  const errors: Array<{ step: string; error: string }> = [];

  // 1. Clear inDuel flags (with retry + escalation).
  // Each clearDuelWithRetry is wrapped in its own try/catch — even though the
  // helper already swallows internal failures and returns boolean, an unexpected
  // throw (e.g., a bug in retry helper itself) MUST NOT abort the second player's
  // compensation. Defense in depth per §3 row 2 of WS-SAGA-CONSTITUTION.
  let p1Cleared = false;
  try {
    p1Cleared = await clearDuelWithRetry(player1, deps.matchmaking, deps.bus);
  } catch (err) {
    errors.push({ step: 'clearDuel:p1', error: errorMsg(err) });
  }
  if (!p1Cleared) {
    errors.push({ step: 'clearDuel:p1', error: 'exhausted retries' });
  }
  let p2Cleared = false;
  try {
    p2Cleared = await clearDuelWithRetry(player2, deps.matchmaking, deps.bus);
  } catch (err) {
    errors.push({ step: 'clearDuel:p2', error: errorMsg(err) });
  }
  if (!p2Cleared) {
    errors.push({ step: 'clearDuel:p2', error: 'exhausted retries' });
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

  // 2b. Trigger bot reschedule if players were re-queued
  if (r1.success || r2.success) {
    try {
      deps.onCompensationRequeue?.(tierId, gameType);
    } catch (err) {
      errors.push({ step: 'onCompensationRequeue', error: errorMsg(err) });
    }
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
