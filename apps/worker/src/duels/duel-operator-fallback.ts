/**
 * Operator transaction helpers — two-step fallback resolution.
 *
 * Pure functions that accept dependencies explicitly; DuelCreator composes them.
 * Pattern copied verbatim from `emergencyCancel` (same nonce queue, retry, logging).
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

/** Discriminated result from announceFallback. */
export type AnnounceFallbackResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_announced'; revealAt?: bigint }
  | { status: 'too_early' }
  | { status: 'already_handled' }
  | { status: 'not_for_skill_games' };

/** Discriminated result from executeFallback. */
export type ExecuteFallbackResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'not_ready' }
  | { status: 'reveal_expired' };

interface OperatorDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  account: WalletClient['account'] & {};
}

// ── announceFallback ────────────────────────────────────────────────

/**
 * Announce the on-chain commit-to-future-block fallback for a duel.
 *
 * Sets a target block (current + 50) whose hash will be used to compute
 * the duel seed when `executeFallback` is called after that block arrives.
 *
 * @returns Discriminated result — never throws for expected reverts.
 *   - `sent`: tx submitted, wait for receipt and call executeFallback next tick.
 *   - `already_announced`: target exists inside its window (or outside — re-announced).
 *   - `too_early`: duel not old enough yet.
 *   - `already_handled`: duel no longer ACTIVE on-chain.
 *   - `not_for_skill_games`: contract rejected (this is a skill game).
 */
export async function announceFallback(
  deps: OperatorDeps,
  duelId: bigint,
): Promise<AnnounceFallbackResult> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `announceFallback:${duelId.toString()}`;
  const startTime = Date.now();
  const maxAttempts = 3;

  const logFailure = () =>
    wideLogger.operatorTx({
      txId: key,
      action: 'announceFallback',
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
          functionName: 'announceFallback',
          args: [duelId],
          account,
          nonce,
        });
        const hash = await walletClient.writeContract(request);
        logger.info('duel:announce_fallback_tx_sent', {
          action: 'fallback_announce',
          txHash: hash,
          duelId: duelId.toString(),
          nonce,
          attempt,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'announceFallback',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return { status: 'sent', txHash };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      if (message.includes('DuelNotActive')) {
        logger.info('duel:announce_fallback_not_active', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          note: 'Duel already resolved or cancelled on-chain',
        });
        return { status: 'already_handled' };
      }
      if (message.includes('FallbackTooEarly')) {
        logger.debug('duel:announce_fallback_too_early', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          note: 'Fallback minimum age not yet reached',
        });
        return { status: 'too_early' };
      }
      if (message.includes('AlreadyAnnounced')) {
        // Try to read the existing revealAt
        let revealAt: bigint | undefined;
        try {
          revealAt = await publicClient.readContract({
            address: cfg.vaultAddress,
            abi: vaultAbi,
            functionName: 'fallbackRevealAt',
            args: [duelId],
          });
        } catch {
          // If the read fails, return without revealAt — caller will re-announce
          // on the next tick (which will be a no-op if the target is valid).
          revealAt = undefined;
        }
        logger.debug('duel:announce_fallback_already_announced', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          revealAt: revealAt?.toString(),
          note: 'Fallback already announced, will execute on next tick when ready',
        });
        return { status: 'already_announced', revealAt };
      }
      if (message.includes('FallbackNotForSkillGames')) {
        logger.info('duel:announce_fallback_not_skill_game', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          note: 'Skill game type rejected by contract — this path is unreachable for instant games',
        });
        return { status: 'not_for_skill_games' };
      }

      const isPermanent = ['AccessControl', 'InsufficientFunds', 'Ownable', 'DuelNotActive'].some(
        (r) => message.includes(r),
      );
      if (isPermanent) {
        logger.error('duel:announce_fallback_permanent_revert', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          error: message,
          attempt,
        });
        logFailure();
        throw err;
      }

      if (attempt < maxAttempts) {
        const delayMs = 1000 * 2 ** (attempt - 1);
        logger.warn('duel:announce_fallback_retry', {
          action: 'fallback_announce',
          duelId: duelId.toString(),
          attempt,
          error: message,
          nextRetryMs: delayMs,
        });
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      logger.error('duel:announce_fallback_failed', {
        action: 'fallback_announce',
        duelId: duelId.toString(),
        attempts: maxAttempts,
        error: message,
      });
      logFailure();
      throw err;
    }
  }

  throw new Error('announceFallback: unreachable');
}

// ── executeFallback ─────────────────────────────────────────────────

/**
 * Execute the on-chain commit-to-future-block fallback for a duel.
 *
 * Reads blockhash(revealAt), computes the seed, and settles the duel
 * by paying the winner (no refund). The contract emits
 * DuelResolvedByFallback → _resolveDuelWithSeed → _settleDuel.
 *
 * @returns Discriminated result — never throws for expected reverts.
 *   - `sent`: tx submitted, wait for receipt. The caller must reconcile
 *     the result as a RESOLUTION (not a cancellation) after confirmation.
 *   - `already_handled`: duel no longer ACTIVE on-chain.
 *   - `not_ready`: revealAt == 0 (not announced) or block <= revealAt.
 *   - `reveal_expired`: blockhash(revealAt) == 0 (window passed).
 */
export async function executeFallback(
  deps: OperatorDeps,
  duelId: bigint,
): Promise<ExecuteFallbackResult> {
  const { publicClient, walletClient, nonceQueue, cfg, account } = deps;
  const key = `executeFallback:${duelId.toString()}`;
  const startTime = Date.now();
  const maxAttempts = 3;

  const logFailure = () =>
    wideLogger.operatorTx({
      txId: key,
      action: 'executeFallback',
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
          functionName: 'executeFallback',
          args: [duelId],
          account,
          nonce,
        });
        const hash = await walletClient.writeContract(request);
        logger.info('duel:execute_fallback_tx_sent', {
          action: 'fallback_execute',
          txHash: hash,
          duelId: duelId.toString(),
          nonce,
          attempt,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'executeFallback',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return { status: 'sent', txHash };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      if (message.includes('DuelNotActive')) {
        logger.info('duel:execute_fallback_not_active', {
          action: 'fallback_execute',
          duelId: duelId.toString(),
          note: 'Duel already resolved or cancelled on-chain',
        });
        return { status: 'already_handled' };
      }
      // Both FallbackNotAnnounced and FallbackRevealNotReady → wait
      if (message.includes('FallbackNotAnnounced') || message.includes('FallbackRevealNotReady')) {
        logger.debug('duel:execute_fallback_not_ready', {
          action: 'fallback_execute',
          duelId: duelId.toString(),
          note: 'Fallback not ready — announce or wait for reveal block',
        });
        return { status: 'not_ready' };
      }
      if (message.includes('FallbackBlockhashExpired')) {
        logger.debug('duel:execute_fallback_reveal_expired', {
          action: 'fallback_execute',
          duelId: duelId.toString(),
          note: 'Reveal block hash no longer available; next tick will re-announce',
        });
        return { status: 'reveal_expired' };
      }

      const isPermanent = ['AccessControl', 'InsufficientFunds', 'Ownable'].some((r) =>
        message.includes(r),
      );
      if (isPermanent) {
        logger.error('duel:execute_fallback_permanent_revert', {
          action: 'fallback_execute',
          duelId: duelId.toString(),
          error: message,
          attempt,
        });
        logFailure();
        throw err;
      }

      if (attempt < maxAttempts) {
        const delayMs = 1000 * 2 ** (attempt - 1);
        logger.warn('duel:execute_fallback_retry', {
          action: 'fallback_execute',
          duelId: duelId.toString(),
          attempt,
          error: message,
          nextRetryMs: delayMs,
        });
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      logger.error('duel:execute_fallback_failed', {
        action: 'fallback_execute',
        duelId: duelId.toString(),
        attempts: maxAttempts,
        error: message,
      });
      logFailure();
      throw err;
    }
  }

  throw new Error('executeFallback: unreachable');
}
