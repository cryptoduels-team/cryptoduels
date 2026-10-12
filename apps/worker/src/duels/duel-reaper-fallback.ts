/**
 * Two-step fallback settle step for the reaper.
 *
 * Driven entirely by the chain — reads `fallbackRevealAt(duelId)` and
 * `getBlockNumber()` every tick, then dispatches to `announceFallback` or
 * `executeFallback` as appropriate.
 *
 * Contract semantics: announce sets fallbackRevealAt = block + 50; execute needs
 * block > revealAt and a live blockhash(revealAt); an expired blockhash makes the
 * next tick re-announce a fresh target.
 *
 * Outcome routing: execute confirmed -> {kind:'resolve'} (the reaper reconciles
 * through selfHealResolvedDuel, i.e. duel:resolved with resolutionSource
 * 'fallback', never a cancel/refund); announce confirmed -> next tick executes;
 * everything else -> 'wait'.
 */

import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { DuelCreator } from './creator.js';
import { EMPTY_BYTES32 } from './duel-reaper-config.js';
import type { selfHealResolvedDuel } from './self-heal-resolved.js';

export interface FallbackSettleDeps {
  readonly creator: DuelCreator;
  readonly publicClient: PublicClient;
  readonly selfHealDeps: Parameters<typeof selfHealResolvedDuel>[0];
  readonly duelIdStr: string;
  readonly gameType: number;
  readonly createdAt: number;
}

/**
 * Outcome of one settle attempt. `resolve` (executeFallback confirmed) and
 * `escalate` (another contract path owns the duel) are terminal; `wait` yields
 * to the next tick, which re-reads the chain.
 */
export type SettleResult =
  | { kind: 'wait'; log: string }
  | { kind: 'escalate' }
  /** executeFallback confirmed — caller must reconcile via selfHealResolvedDuel. */
  | { kind: 'resolve'; txHash: string };

/**
 * Per-tick, idempotent two-step settle step for an instant duel.
 *
 * Driven by the chain: reads fallbackRevealAt and blockNumber, then
 * dispatches to announce or execute as appropriate.
 *
 * Returns:
 *   - `{kind:'wait'}` — tx submitted or too early / not ready; yield.
 *   - `{kind:'escalate'}` — skill game (not for skill games); caller
 *     must fall through to the cancel/expire ladder.
 *   - `{kind:'resolve'; txHash}` — executeFallback sent + confirmed.
 *     The caller MUST reconcile via selfHealResolvedDuel immediately.
 */
export async function settleFallbackStep(deps: FallbackSettleDeps): Promise<SettleResult> {
  const { publicClient, selfHealDeps, duelIdStr } = deps;

  // Skill duels are gated out by the caller; if one reached here, the contract's
  // FallbackNotForSkillGames revert surfaces as 'escalate'.

  // Read chain state
  let revealAt: bigint;
  try {
    revealAt = await publicClient.readContract({
      address: selfHealDeps.vaultAddress,
      abi: vaultAbi,
      functionName: 'fallbackRevealAt',
      args: [BigInt(duelIdStr)],
    });
  } catch (err) {
    // Fail-closed: treat an unreadable mapping as "not announced" and let the
    // contract arbitrate on the next attempt (it reverts AlreadyAnnounced while a
    // window is live). Never silent — a broken RPC read must be visible.
    logger.warn('reaper:fallback_reveal_read_failed', {
      action: 'duel:reaper_fallback',
      duelId: duelIdStr,
      error: err instanceof Error ? err.message : String(err),
      note: 'Could not read fallbackRevealAt — attempting announce anyway',
    });
    revealAt = 0n;
  }

  let blockNumber: bigint;
  try {
    blockNumber = await publicClient.getBlockNumber();
  } catch {
    // RPC failure — wait and retry next tick.
    logger.warn('reaper:getBlockNumber_failed', {
      action: 'duel:reaper_fallback',
      duelId: duelIdStr,
      note: 'Could not read block number, will retry next tick',
    });
    return { kind: 'wait', log: 'reaper:get_block_failed' };
  }

  // Phase 1: revealAt == 0 -> announce
  if (revealAt === 0n) {
    return await handleAnnounce(deps);
  }

  // Phase 2: revealAt != 0 -> check if execute is possible
  if (blockNumber <= revealAt) {
    // Reveal block not yet reached
    logger.debug('reaper:fallback_reveal_pending', {
      action: 'duel:reaper_fallback',
      duelId: duelIdStr,
      revealAt: revealAt.toString(),
      currentBlock: blockNumber.toString(),
      blocksRemaining: (revealAt - blockNumber).toString(),
    });
    return { kind: 'wait', log: 'reaper:fallback_reveal_pending' };
  }

  // blockNumber > revealAt -> attempt execute
  return await handleExecute(deps);
}

// ── instant-duel settle orchestration ───────────────────────────────

export interface InstantSettleDeps extends FallbackSettleDeps {
  readonly vrfHash: string;
  readonly blocksElapsed: bigint;
  readonly fallbackResolveAfterBlocks: number;
  readonly ageMs: number;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
}

/** Terminal routing of one instant-duel settle attempt. */
export type InstantSettleOutcome = 'handled' | 'resolve' | 'wait' | 'escalate';

/**
 * Settle orchestration for an instant duel — the single owner of the product rule.
 *
 * A matched instant duel ALWAYS settles and is never refunded: `emergencyCancel`
 * refunds, so it stays reserved for skill duels, and the only refund an instant
 * duel can reach is the permissionless `expireDuel` past its on-chain deadline
 * (`duelExpirationBlocks`), applied by the caller only on 'escalate'. An announce
 * lands 50 blocks before its own reveal while the emergency timeout sits inside
 * that window — hence the caller must never refund a 'wait'.
 */
export async function settleInstantDuel(deps: InstantSettleDeps): Promise<InstantSettleOutcome> {
  const { duelIdStr, gameType, vrfHash, blocksElapsed, fallbackResolveAfterBlocks, ageMs } = deps;
  const { player1, player2 } = deps;

  // An empty request hash means the oracle can never settle this duel; otherwise
  // the fallback becomes eligible once the VRF callback window has elapsed.
  const triggerFallback =
    vrfHash === EMPTY_BYTES32 || blocksElapsed >= BigInt(fallbackResolveAfterBlocks);

  if (vrfHash === EMPTY_BYTES32) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('reaper:vrf_game_no_vrf_hash', {
      action: 'duel:reaper_fallback_resolve',
      duelId: duelIdStr,
      gameType,
      player1,
      player2,
      ageMs,
    });
  }

  if (blocksElapsed >= BigInt(fallbackResolveAfterBlocks)) {
    // VRF callback timeout — the fallback is the fast path that breaks the
    // "Resolviendo on-chain…" frontend loop instead of waiting out the expiry.
    logger.warn('reaper:vrf_callback_timeout', {
      action: 'duel:reaper_fallback_resolve',
      duelId: duelIdStr,
      gameType,
      player1,
      player2,
      ageMs,
      blocksElapsed: blocksElapsed.toString(),
      fallbackBlocks: fallbackResolveAfterBlocks,
    });
  }

  if (!triggerFallback) {
    // Too young to settle: wait. The caller must not cancel or refund here.
    logger.warn('reaper:soft_timeout_pending', {
      action: 'duel:reaper_pending',
      duelId: duelIdStr,
      player1,
      player2,
      ageMs,
      blocksElapsed: blocksElapsed.toString(),
      blocksNeeded: fallbackResolveAfterBlocks,
      msg: 'Instant duel stale but not yet eligible for fallback settlement, will retry',
    });
    return 'wait';
  }

  const settle = await settleFallbackStep(deps);
  if (settle.kind === 'resolve') return 'resolve';
  if (settle.kind === 'wait') {
    // Yield to the next tick; the chain state (fallbackRevealAt) drives progress.
    logger.debug('reaper:fallback_wait', {
      action: 'duel:reaper_fallback',
      duelId: duelIdStr,
      settleLog: settle.log,
    });
    return 'wait';
  }

  // 'escalate' — settlement is structurally unavailable. Log loudly: the only
  // remaining contract-sanctioned exit is the permissionless expiration refund.
  logger.error('reaper:settle_unavailable', {
    action: 'duel:reaper_settle_unavailable',
    duelId: duelIdStr,
    gameType,
    ageMs,
    msg: 'Instant duel cannot settle via fallback — waiting for the on-chain expiration deadline',
  });
  return 'escalate';
}

// ── announce handling ───────────────────────────────────────────────

async function handleAnnounce(deps: FallbackSettleDeps): Promise<SettleResult> {
  const { creator, selfHealDeps, duelIdStr, gameType, createdAt } = deps;
  const now = Date.now();

  const result = await creator.announceFallback(BigInt(duelIdStr));

  switch (result.status) {
    case 'sent':
      // Wait for receipt (30s timeout). On success, next tick will execute.
      try {
        const receipt = await selfHealDeps.publicClient.waitForTransactionReceipt({
          hash: result.txHash as `0x${string}`,
          timeout: 30_000,
        });
        if (receipt.status === 'success') {
          logger.info('reaper:fallback_announced', {
            action: 'duel:reaper_fallback',
            duelId: duelIdStr,
            txHash: result.txHash,
            note: 'Announced — next tick will execute at reveal block',
            ageMs: now - createdAt,
          });
        } else {
          logger.error('reaper:fallback_announce_reverted', {
            action: 'duel:reaper_fallback',
            duelId: duelIdStr,
            txHash: result.txHash,
            note: 'Announce reverted — will retry next tick',
          });
        }
      } catch {
        logger.warn('reaper:fallback_announce_receipt_timeout', {
          action: 'duel:reaper_fallback',
          duelId: duelIdStr,
          txHash: result.txHash,
          note: 'Receipt timeout — will retry next tick',
        });
      }
      return { kind: 'wait', log: 'reaper:fallback_announced' };

    case 'too_early':
      // Not old enough yet — wait.
      return { kind: 'wait', log: 'reaper:fallback_too_early' };

    case 'already_announced': {
      // Target already set (or was re-announced on a previous tick).
      // Next tick will try execute. Log the revealAt for observability.
      if (result.revealAt) {
        logger.debug('reaper:fallback_already_announced', {
          action: 'duel:reaper_fallback',
          duelId: duelIdStr,
          revealAt: result.revealAt.toString(),
        });
      }
      return { kind: 'wait', log: 'reaper:fallback_already_announced' };
    }

    case 'already_handled':
      // The duel left ACTIVE between our status read and this call. Do NOT mutate
      // in-memory state here: the next tick re-reads the on-chain status and
      // reconciles through the correct self-heal branch (RESOLVED -> notify the
      // real result; CANCELLED/EXPIRED -> clear + refund). Blindly cancelling
      // could swallow a resolved duel's notification.
      logger.info('reaper:fallback_already_handled', {
        action: 'duel:reaper_self_heal',
        duelId: duelIdStr,
        note: 'Duel is no longer ACTIVE — next tick reconciles from the chain',
      });
      return { kind: 'wait', log: 'reaper:fallback_already_handled' };

    case 'not_for_skill_games':
      // Should not happen for instant games, but handle gracefully.
      logger.error('reaper:fallback_not_for_skill_games', {
        action: 'duel:reaper_fallback',
        duelId: duelIdStr,
        gameType,
        note: 'Contract rejected for skill game — escalate to cancel/expire',
      });
      return { kind: 'escalate' };

    default: {
      // Exhaustive check — TypeScript ensures this is unreachable.
      return { kind: 'wait', log: 'reaper:fallback_unexpected_announce_status' };
    }
  }
}

// ── execute handling ────────────────────────────────────────────────

async function handleExecute(deps: FallbackSettleDeps): Promise<SettleResult> {
  const { creator, selfHealDeps, duelIdStr, createdAt } = deps;
  const now = Date.now();

  const result = await creator.executeFallback(BigInt(duelIdStr));

  switch (result.status) {
    case 'sent':
      // Wait for receipt to confirm the duel was resolved on-chain.
      try {
        const receipt = await selfHealDeps.publicClient.waitForTransactionReceipt({
          hash: result.txHash as `0x${string}`,
          timeout: 30_000,
        });
        if (receipt.status === 'success') {
          // On-chain resolution confirmed — return txHash so the reaper
          // can reconcile via selfHealResolvedDuel (sends duel:resolved with
          // resolutionSource: 'fallback' instead of duel:force_cancelled).
          logger.info('reaper:fallback_execute_sent', {
            action: 'duel:reaper_fallback',
            duelId: duelIdStr,
            txHash: result.txHash,
            note: 'Execute submitted — reaper will reconcile as resolution',
            ageMs: now - createdAt,
          });
          return { kind: 'resolve', txHash: result.txHash };
        } else {
          logger.error('reaper:fallback_execute_reverted', {
            action: 'duel:reaper_fallback',
            duelId: duelIdStr,
            txHash: result.txHash,
            note: 'Execute reverted — next tick retries; an expired reveal re-announces',
          });
          // A reverted execute leaves `fallbackRevealAt` set and the duel NOT
          // resolved, so the next tick retries execute. If the hash window has
          // passed by then, that retry reports reveal_expired and re-announces.
          return { kind: 'wait', log: 'reaper:fallback_execute_reverted' };
        }
      } catch {
        logger.warn('reaper:fallback_execute_receipt_timeout', {
          action: 'duel:reaper_fallback',
          duelId: duelIdStr,
          txHash: result.txHash,
          note: 'Receipt timeout — will check on-chain status next tick',
        });
        return { kind: 'wait', log: 'reaper:fallback_execute_receipt_timeout' };
      }

    case 'already_handled':
      // Same reasoning as the announce path: reconcile from the chain on the next
      // tick instead of mutating in-memory state from a stale status read.
      logger.info('reaper:fallback_execute_already_handled', {
        action: 'duel:reaper_self_heal',
        duelId: duelIdStr,
        note: 'Duel is no longer ACTIVE — next tick reconciles from the chain',
      });
      return { kind: 'wait', log: 'reaper:fallback_execute_already_handled' };

    case 'not_ready':
      // The contract still sees an announcement that cannot be executed yet
      // (missing, or its reveal block not reached). The next tick re-reads
      // fallbackRevealAt, so a reveal that has since passed re-announces.
      logger.debug('reaper:fallback_not_ready', {
        action: 'duel:reaper_fallback',
        duelId: duelIdStr,
        note: 'Fallback not ready — next tick re-reads the on-chain announcement',
      });
      return { kind: 'wait', log: 'reaper:fallback_not_ready' };

    case 'reveal_expired':
      // blockhash(revealAt) is gone, so this announcement can never be executed.
      // Re-announce now instead of waiting: waiting would loop
      // execute -> expired -> wait forever and strand the duel, because the
      // announce path is never reached again while revealAt stays non-zero.
      // The contract only refuses a second announce while the previous window is
      // still live (AlreadyAnnounced), so this either arms a fresh target or
      // reports already_announced/too_early and we wait.
      logger.warn('reaper:fallback_reveal_expired', {
        action: 'duel:reaper_fallback',
        duelId: duelIdStr,
        note: 'Reveal block hash expired — re-announcing a fresh target',
      });
      return await handleAnnounce(deps);

    default: {
      return { kind: 'wait', log: 'reaper:fallback_unexpected_execute_status' };
    }
  }
}
