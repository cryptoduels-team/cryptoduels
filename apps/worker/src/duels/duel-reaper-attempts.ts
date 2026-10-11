/**
 * DuelReaper attempt methods — extracted from the main class.
 *
 * attemptResolveFallback / attemptEmergencyCancel / attemptExpire orchestrate
 * on-chain calls, receipt waiting, and in-memory cleanup. Pure functions with
 * deps, extracted to keep DuelReaper under 400 lines.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import { parseAbiItem } from 'viem';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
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
  readonly vaultAddress?: `0x${string}`;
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

/**
 * Recover the real (winner, seed) of an on-chain resolved duel from the
 * DuelResolved event log. Returns undefined when the log cannot be found
 * (provider block-range limits, RPC failure, race) — the caller must then
 * reconcile WITHOUT fabricating a result: funds are already on the winner's
 * balance on-chain (source of truth), and the event replay path backfills
 * in-memory state.
 */
async function resolveWinnerFromLogs(
  publicClient: ReaperAttemptDeps['publicClient'],
  vaultAddress: `0x${string}`,
  duelId: bigint,
  ageMs: number,
): Promise<{ winner: `0x${string}`; seed: bigint } | undefined> {
  try {
    // Bounded window: the duel is at least this old (blocks ≈ ageMs / 2s on
    // Saigon) plus generous margin for reorgs and estimate drift. A 0-from
    // scan would exceed most RPC block-range caps.
    const currentBlock = await publicClient.getBlockNumber();
    const blocksBack = BigInt(Math.floor(ageMs / 2_000) + 5_000);
    const fromBlock = currentBlock > blocksBack ? currentBlock - blocksBack : 0n;
    const logs = await publicClient.getLogs({
      address: vaultAddress,
      event: parseAbiItem(
        'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
      ),
      args: { duelId },
      fromBlock,
      toBlock: 'latest',
    });
    const log = logs.at(-1);
    if (!log) return undefined;
    const { winner, seed } = log.args;
    if (!winner || seed === undefined) return undefined;
    return { winner, seed };
  } catch (err) {
    logger.warn('reaper:resolved_logs_failed', {
      action: 'duel:reaper_self_heal',
      duelId: duelId.toString(),
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}

/**
 * Attempt on-chain expireDuel for a stale duel past its expiration deadline.
 *
 * expireDuel is permissionless — anyone can call it. The reaper uses it as a
 * last resort after emergencyCancel fails or is unavailable, ensuring liveness
 * even when the operator wallet is offline. The refund happens on-chain;
 * this handler only reconciles in-memory state.
 *
 * @returns true if the duel was expired (already handled locally or on-chain);
 *         false if too early or the tx reverted.
 */
export async function attemptExpire(
  deps: ReaperAttemptDeps,
  duel: WorkerDuel,
  duelIdStr: string,
  now: number,
): Promise<boolean> {
  const ageMs = now - duel.createdAt;

  logger.warn('reaper:expire', {
    action: 'duel:reaper_expire',
    duelId: duelIdStr,
    player1: duel.player1,
    player2: duel.player2,
    ageMs,
  });

  try {
    // Call expireDuel on-chain — permissionless, no operator wallet needed.
    if (!deps.vaultAddress) {
      logger.warn('reaper:expire_no_vault_address', { duelId: duelIdStr });
      return false;
    }
    // cast: viem's PublicClient type doesn't include writeContract, but our
    // production publicClient uses the wallet extension.
    await (
      deps.publicClient as unknown as {
        writeContract: (p: {
          address: `0x${string}`;
          abi: readonly unknown[];
          functionName: string;
          args: unknown[];
        }) => Promise<`0x${string}`>;
      }
    ).writeContract({
      address: deps.vaultAddress,
      abi: vaultAbi,
      functionName: 'expireDuel',
      args: [duel.duelId],
    });
  } catch {
    // writeContract already logs errors via viem; the reaper handles failures
    // per-duel. A revert here (e.g. already resolved) means another actor
    // handled it — fall through to the self-heal path below.
    logger.debug('reaper:expire_tx_failed', { duelId: duelIdStr });
  }

  // Check on-chain status — if already expired/resolved/cancelled, self-heal.
  if (!deps.vaultAddress) return false;
  const onChainDuel = await deps.publicClient.readContract({
    address: deps.vaultAddress,
    abi: vaultAbi,
    functionName: 'duels',
    args: [duel.duelId],
  });
  const tuple = onChainDuel as unknown as number[];
  const onChainStatus = Number(tuple[DUEL_FIELD.STATUS]);

  if (onChainStatus === ON_CHAIN_STATUS.EXPIRED) {
    logger.info('reaper:expire_self_heal', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
    });
    await reapDuel(deps.duelState, deps.matchmaking, deps.sessions, duel, duelIdStr, 'expire');
    return true;
  }

  // If someone else resolved/cancelled it while we were trying:
  if (onChainStatus === ON_CHAIN_STATUS.RESOLVED || onChainStatus === ON_CHAIN_STATUS.CANCELLED) {
    logger.info('reaper:expire_already_handled', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
      onChainStatus,
    });
    if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
      // Reconcile with the REAL winner/seed from the DuelResolved log — never
      // fabricate a result: this state feeds the result screen and analytics.
      // (R3 selfheal-fabricated-winner: previously recorded player1 with seed 0.)
      const resolved = deps.vaultAddress
        ? await resolveWinnerFromLogs(
            deps.publicClient,
            deps.vaultAddress,
            duel.duelId,
            now - duel.createdAt,
          )
        : undefined;
      if (resolved) {
        await deps.duelState.resolveDuel(duelIdStr, resolved.winner, resolved.seed);
      } else {
        // Unknown winner — drop matchmaking state (funds are on-chain safe) and
        // leave in-memory reconciliation to the event replay path.
        logger.warn('reaper:resolved_winner_unknown', {
          action: 'duel:reaper_self_heal',
          duelId: duelIdStr,
        });
      }
    } else {
      deps.duelState.cancelDuel(duelIdStr);
    }
    await deps.matchmaking.clearDuel(duel.player1);
    await deps.matchmaking.clearDuel(duel.player2);
    return true;
  }

  // Still ACTIVE on-chain — the expireDuel call reverted (e.g. deadline not met).
  // The caller should check the block-based deadline before invoking this.
  logger.debug('reaper:expire_still_active', { duelId: duelIdStr });
  return false;
}
