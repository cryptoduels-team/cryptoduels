/**
 * Operator transaction helpers — skill resolution, emergency cancel, cancel.
 *
 * Pure functions that accept dependencies explicitly; DuelCreator composes them.
 * Extracted from creator.ts to keep each file under 400 lines.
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

export async function resolveSkillDuel(
  deps: OperatorDeps,
  duelId: bigint,
  winner: 1 | 2,
  replayHash: `0x${string}`,
): Promise<`0x${string}`> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `resolveSkillDuel:${duelId.toString()}`;
  const startTime = Date.now();

  try {
    const txHash = await nonceQueue.enqueue(key, async (nonce) => {
      const { request } = await publicClient.simulateContract({
        address: cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'resolveSkillDuel',
        args: [duelId, winner, replayHash],
        account,
        nonce,
      });
      const hash = await walletClient.writeContract(request);
      logger.info('skill:resolve_tx_sent', {
        action: 'skill_resolution',
        txHash: hash,
        duelId: duelId.toString(),
        winner,
        nonce,
      });
      return hash;
    });

    wideLogger.operatorTx({
      txId: key,
      action: 'resolveSkillDuel',
      nonce: -1,
      hash: txHash,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return txHash;
  } catch (err) {
    wideLogger.operatorTx({
      txId: key,
      action: 'resolveSkillDuel',
      nonce: -1,
      hash: '0x',
      durationMs: Date.now() - startTime,
      success: false,
    });
    throw err;
  }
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

// ─── Draw-seed resolution ──────────────────────────────────────────────

/**
 * Request a VRF seed for a drawn skill duel.
 * Uses the same VRF fee estimation cascade as createDuel.
 */
export async function requestDrawSeed(
  deps: OperatorDeps,
  duelId: bigint,
  vrfFee: bigint,
): Promise<`0x${string}`> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `requestDrawSeed:${duelId.toString()}`;
  const startTime = Date.now();

  try {
    const txHash = await nonceQueue.enqueue(key, async (nonce) => {
      const { request } = await publicClient.simulateContract({
        address: cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'requestDuelSeed',
        args: [duelId],
        value: vrfFee,
        account,
        nonce,
      });
      const hash = await walletClient.writeContract(request);
      logger.info('draw-seed:request_tx_sent', {
        action: 'draw_seed_request',
        txHash: hash,
        duelId: duelId.toString(),
        nonce,
      });
      return hash;
    });

    wideLogger.operatorTx({
      txId: key,
      action: 'requestDrawSeed',
      nonce: -1,
      hash: txHash,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return txHash;
  } catch (err) {
    wideLogger.operatorTx({
      txId: key,
      action: 'requestDrawSeed',
      nonce: -1,
      hash: '0x',
      durationMs: Date.now() - startTime,
      success: false,
    });
    throw err;
  }
}

/**
 * Resolve a drawn skill duel using the on-chain VRF seed.
 */
export async function resolveDrawSeed(
  deps: OperatorDeps,
  duelId: bigint,
  replayHash: `0x${string}`,
): Promise<`0x${string}`> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `resolveDrawSeed:${duelId.toString()}`;
  const startTime = Date.now();

  try {
    const txHash = await nonceQueue.enqueue(key, async (nonce) => {
      const { request } = await publicClient.simulateContract({
        address: cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'resolveSkillDraw',
        args: [duelId, replayHash],
        account,
        nonce,
      });
      const hash = await walletClient.writeContract(request);
      logger.info('draw-seed:resolve_tx_sent', {
        action: 'draw_seed_resolve',
        txHash: hash,
        duelId: duelId.toString(),
        nonce,
      });
      return hash;
    });

    wideLogger.operatorTx({
      txId: key,
      action: 'resolveDrawSeed',
      nonce: -1,
      hash: txHash,
      durationMs: Date.now() - startTime,
      success: true,
    });
    return txHash;
  } catch (err) {
    wideLogger.operatorTx({
      txId: key,
      action: 'resolveDrawSeed',
      nonce: -1,
      hash: '0x',
      durationMs: Date.now() - startTime,
      success: false,
    });
    throw err;
  }
}
