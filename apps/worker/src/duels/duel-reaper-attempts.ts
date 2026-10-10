/**
 * DuelReaper attempt methods — extracted from the main class.
 *
 * attemptResolveFallback / attemptEmergencyCancel orchestrate operator calls,
 * receipt waiting, and in-memory cleanup. Pure functions with deps, extracted
 * to keep DuelReaper under 400 lines.
 */

import type { PublicClient } from 'viem';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { DuelCreator, EmergencyCancelResult, ResolveFallbackResult } from './creator.js';
import { reapDuel } from './duel-reaper-ops.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/** Dependencies required by reaper attempt methods. */
export interface ReaperAttemptDeps {
  readonly creator: DuelCreator;
  readonly publicClient: PublicClient;
  readonly duelState: DuelStateManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: ISessionManager;
}

/**
 * Attempt on-chain fallback resolution for a stale instant duel.
 *
 * A matched instant duel always settles — never refunds. The operator
 * calls resolveFallback() which emits DuelResolvedByFallback, the same
 * prize/winner semantics as VRF resolution but initiated by the worker
 * when the VRF callback is delayed.
 */
export async function attemptResolveFallback(
  deps: ReaperAttemptDeps,
  duel: WorkerDuel,
  duelIdStr: string,
  now: number,
): Promise<boolean> {
  const ageMs = now - duel.createdAt;

  logger.warn('reaper:resolve_fallback', {
    action: 'duel:reaper_fallback_resolve',
    duelId: duelIdStr,
    player1: duel.player1,
    player2: duel.player2,
    ageMs,
  });

  const result: ResolveFallbackResult = await deps.creator.resolveFallback(duel.duelId);

  if (result.status === 'too_early') {
    // On-chain fallback minimum age not yet reached — retry next tick
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.debug('reaper:resolve_fallback_too_early', { duelId: duelIdStr });
    return false;
  }

  if (result.status === 'already_handled') {
    // Duel already resolved/cancelled on-chain — self-heal in-memory
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('reaper:resolve_fallback_already_handled', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
    });
    await reapDuel(
      deps.duelState,
      deps.matchmaking,
      deps.sessions,
      duel,
      duelIdStr,
      'fallback_resolved',
    );
    return true;
  }

  // status === 'sent' — wait for on-chain confirmation before updating in-memory state
  // Stryker disable next-line CallExpression: log line; removal alters no behavior
  logger.info('reaper:resolve_fallback_sent', {
    action: 'duel:reaper_fallback_resolve',
    duelId: duelIdStr,
    txHash: result.txHash,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({
    hash: result.txHash as `0x${string}`,
    timeout: 30_000,
  });

  if (receipt.status !== 'success') {
    logger.error('reaper:resolve_fallback_reverted', {
      action: 'duel:reaper_reverted',
      duelId: duelIdStr,
      txHash: result.txHash,
      blockNumber: receipt.blockNumber.toString(),
    });
    return false;
  }

  // NOW safe to update in-memory state
  await reapDuel(
    deps.duelState,
    deps.matchmaking,
    deps.sessions,
    duel,
    duelIdStr,
    'fallback_resolved',
  );
  return true;
}

/**
 * Attempt emergency cancel for a stale duel.
 *
 * Orchestrates the full cancel lifecycle: call on-chain, handle result
 * status (too_early / already_handled / sent), wait for receipt, and reap.
 * This is the shared path for skill-game timeouts and the generic
 * emergency block-based timeout (security valve).
 */
export async function attemptEmergencyCancel(
  deps: ReaperAttemptDeps,
  duel: WorkerDuel,
  duelIdStr: string,
  now: number,
): Promise<boolean> {
  const ageMs = now - duel.createdAt;

  logger.warn('reaper:emergency_cancel', {
    action: 'duel:reaper_cancel',
    duelId: duelIdStr,
    player1: duel.player1,
    player2: duel.player2,
    ageMs,
  });

  const result: EmergencyCancelResult = await deps.creator.emergencyCancel(duel.duelId);

  if (result.status === 'too_early') {
    // On-chain emergency timeout not yet reached — retry next tick
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.debug('reaper:emergency_cancel_too_early', { duelId: duelIdStr });
    return false;
  }

  if (result.status === 'already_handled') {
    // Duel already resolved/cancelled on-chain — self-heal in-memory
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('reaper:emergency_cancel_already_resolved', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
    });
    await reapDuel(deps.duelState, deps.matchmaking, deps.sessions, duel, duelIdStr, 'emergency');
    return true;
  }

  // status === 'sent' — wait for on-chain confirmation before updating in-memory state
  // Stryker disable next-line CallExpression: log line; removal alters no behavior
  logger.info('reaper:emergency_cancel_sent', {
    action: 'duel:reaper_cancel',
    duelId: duelIdStr,
    txHash: result.txHash,
  });
  const receipt = await deps.publicClient.waitForTransactionReceipt({
    hash: result.txHash as `0x${string}`,
    timeout: 30_000,
  });

  if (receipt.status !== 'success') {
    logger.error('reaper:emergency_cancel_reverted', {
      action: 'duel:reaper_reverted',
      duelId: duelIdStr,
      txHash: result.txHash,
      blockNumber: receipt.blockNumber.toString(),
    });
    return false;
  }

  // NOW safe to update in-memory state
  await reapDuel(deps.duelState, deps.matchmaking, deps.sessions, duel, duelIdStr, 'emergency');
  return true;
}
