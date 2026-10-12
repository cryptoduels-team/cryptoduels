/**
 * Operator transaction helpers — skill resolution, draw-seed workflow.
 *
 * Pure functions that accept dependencies explicitly; DuelCreator composes them.
 * Cancel operations (emergencyCancel, cancelDuel) are extracted to
 * duel-operator-cancel.ts to keep each file under 400 lines.
 * Two-step fallback operations (announceFallback, executeFallback) are
 * extracted to duel-operator-fallback.ts.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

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

// ─── Re-exports — cancel operations live in duel-operator-cancel.ts ──
// ─── Two-step fallback lives in duel-operator-fallback.ts ───────────

export {
  cancelDuel,
  type EmergencyCancelResult,
  emergencyCancel,
} from './duel-operator-cancel.js';

export {
  type AnnounceFallbackResult,
  announceFallback,
  type ExecuteFallbackResult,
  executeFallback,
} from './duel-operator-fallback.js';
