/**
 * Operator transaction helpers — fallback resolution, emergency cancel, cancel.
 *
 * Pure functions that accept dependencies explicitly; DuelCreator composes them.
 * Extracted from the main operator to keep each file under 400 lines.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

/** Discriminated result from emergencyCancel — avoids '0x' sentinel ambiguity. */
export type EmergencyCancelResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'too_early' };

interface OperatorDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  account: WalletClient['account'] & {};
}

/** Discriminated result from resolveFallback. */
export type ResolveFallbackResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'too_early' };

/**
 * Resolve a stale instant duel via the on-chain fallback resolver.
 *
 * Used by the DuelReaper when a VRF callback is delayed beyond the
 * fallback window — the operator calls resolveFallback which emits
 * DuelResolvedByFallback (same prize/winner semantics as VRF resolution).
 *
 * @returns Discriminated result — never throws for expected reverts.
 */
export async function resolveFallback(
  deps: OperatorDeps,
  duelId: bigint,
): Promise<ResolveFallbackResult> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `resolveFallback:${duelId.toString()}`;
  const startTime = Date.now();
  const maxAttempts = 3;

  const logFailure = () =>
    wideLogger.operatorTx({
      txId: key,
      action: 'resolveFallback',
      nonce: -1,
      hash: '0x',
      durationMs: Date.now() - startTime,
      success: false,
    });

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const txHash = await nonceQueue.enqueue(key, async (nonce) => {
        const { request } = await publicClient.simulateContract({
          address: cfg.vaultAddress,
          abi: vaultAbi,
          functionName: 'resolveFallback',
          args: [duelId],
          account,
          nonce,
        });
        const hash = await walletClient.writeContract(request);
        logger.info('duel:resolve_fallback_tx_sent', {
          action: 'fallback_resolution',
          txHash: hash,
          duelId: duelId.toString(),
          nonce,
          attempt,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'resolveFallback',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return { status: 'sent', txHash };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      if (message.includes('DuelNotActive')) {
        logger.info('duel:resolve_fallback_not_active', {
          action: 'fallback_resolution',
          duelId: duelId.toString(),
          note: 'Duel already resolved or cancelled on-chain',
        });
        return { status: 'already_handled' };
      }
      if (message.includes('FallbackTooEarly')) {
        logger.info('duel:resolve_fallback_too_early', {
          action: 'fallback_resolution',
          duelId: duelId.toString(),
          note: 'Fallback minimum age not yet reached',
        });
        return { status: 'too_early' };
      }

      const isPermanent = ['AccessControl', 'InsufficientFunds', 'Ownable', 'DuelNotActive'].some(
        (r) => message.includes(r),
      );
      if (isPermanent) {
        logger.error('duel:resolve_fallback_permanent_revert', {
          action: 'fallback_resolution',
          duelId: duelId.toString(),
          error: message,
          attempt,
        });
        logFailure();
        throw err;
      }

      if (attempt < maxAttempts) {
        const delayMs = 1000 * 2 ** (attempt - 1);
        logger.warn('duel:resolve_fallback_retry', {
          action: 'fallback_resolution',
          duelId: duelId.toString(),
          attempt,
          error: message,
          nextRetryMs: delayMs,
        });
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      logger.error('duel:resolve_fallback_failed', {
        action: 'fallback_resolution',
        duelId: duelId.toString(),
        attempts: maxAttempts,
        error: message,
      });
      logFailure();
      throw err;
    }
  }

  throw new Error('resolveFallback: unreachable — retry loop exited without return or throw');
}

/** Revert reasons that will never succeed on retry — stop immediately. */
const PERMANENT_REVERTS = [
  'DuelNotActive',
  'EmergencyCancelTooEarly',
  'AccessControl',
  'InsufficientFunds',
  'Ownable',
];

/**
 * Emergency cancel a duel on-chain. Used by the DuelReaper when a duel
 * exceeds the on-chain EMERGENCY_TIMEOUT block threshold.
 *
 * Handles known revert reasons gracefully:
 * - DuelNotActive → duel already resolved/cancelled
 * - EmergencyCancelTooEarly → not enough blocks elapsed
 *
 * @returns Discriminated result — never throws for expected reverts.
 */
export async function emergencyCancel(
  deps: OperatorDeps,
  duelId: bigint,
): Promise<EmergencyCancelResult> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `emergencyCancel:${duelId.toString()}`;
  const startTime = Date.now();
  const maxAttempts = 3;

  const logFailure = () =>
    wideLogger.operatorTx({
      txId: key,
      action: 'emergencyCancel',
      nonce: -1,
      hash: '0x',
      durationMs: Date.now() - startTime,
      success: false,
    });

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const txHash = await nonceQueue.enqueue(key, async (nonce) => {
        const { request } = await publicClient.simulateContract({
          address: cfg.vaultAddress,
          abi: vaultAbi,
          functionName: 'emergencyCancel',
          args: [duelId],
          account,
          nonce,
        });
        const hash = await walletClient.writeContract(request);
        logger.info('duel:emergency_cancel_tx_sent', {
          action: 'emergency_cancel',
          txHash: hash,
          duelId: duelId.toString(),
          nonce,
          attempt,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'emergencyCancel',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return { status: 'sent', txHash };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      // Discriminated returns for known permanent revert reasons
      if (message.includes('DuelNotActive')) {
        logger.info('duel:emergency_cancel_not_active', {
          action: 'emergency_cancel',
          duelId: duelId.toString(),
          note: 'Duel already resolved or cancelled on-chain',
        });
        return { status: 'already_handled' };
      }
      if (message.includes('EmergencyCancelTooEarly')) {
        logger.info('duel:emergency_cancel_too_early', {
          action: 'emergency_cancel',
          duelId: duelId.toString(),
          note: 'On-chain emergency timeout not yet reached',
        });
        return { status: 'too_early' };
      }

      // Check remaining permanent reverts — no point retrying these
      const isPermanent = PERMANENT_REVERTS.some((r) => message.includes(r));
      if (isPermanent) {
        logger.error('duel:emergency_cancel_permanent_revert', {
          action: 'emergency_cancel',
          duelId: duelId.toString(),
          error: message,
          attempt,
        });
        logFailure();
        throw err;
      }

      // Retry with exponential backoff for transient errors
      if (attempt < maxAttempts) {
        const delayMs = 1000 * 2 ** (attempt - 1); // 1s, 2s
        logger.warn('duel:emergency_cancel_retry', {
          action: 'emergency_cancel',
          duelId: duelId.toString(),
          attempt,
          error: message,
          nextRetryMs: delayMs,
        });
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      // All attempts exhausted
      logger.error('duel:emergency_cancel_failed', {
        action: 'emergency_cancel',
        duelId: duelId.toString(),
        attempts: maxAttempts,
        error: message,
      });
      logFailure();
      throw err;
    }
  }

  // Unreachable — loop always returns or throws. TypeScript enforces coverage.
  throw new Error('emergencyCancel: unreachable — retry loop exited without return or throw');
}

export async function cancelDuel(deps: OperatorDeps, duelId: bigint): Promise<`0x${string}`> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const cancelKey = `cancelDuel:${duelId.toString()}`;

  const txHash = await nonceQueue.enqueue(cancelKey, async (nonce) => {
    const { request } = await publicClient.simulateContract({
      address: cfg.vaultAddress,
      abi: vaultAbi,
      functionName: 'cancelDuel',
      args: [duelId],
      account,
      nonce,
    });

    const hash = await walletClient.writeContract(request);

    logger.info('duel:cancel_tx_sent', {
      action: 'duel_cancellation',
      txHash: hash,
      duelId: duelId.toString(),
      nonce,
    });

    return hash;
  });

  return txHash;
}
