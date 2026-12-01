/**
 * What happens to a duel the worker considers stale.
 *
 * Extracted from DuelReaper: the decision chain is the longest single piece of logic
 * in that class and it changes for its own reasons, while the class is mostly
 * scheduling. Capping the file at a reviewable size is the reason; passing the
 * collaborators explicitly is what keeps it testable without a reaper instance.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import type { DuelCreator } from './creator.js';
import { classifyFromSnapshot, SKILL_SNAPSHOT_UNSET } from './domain/skill-classification.js';
import { attemptEmergencyCancel, attemptExpire } from './duel-reaper-attempts.js';
import {
  EMPTY_BYTES32,
  isSkillGameType,
  maybeLogRefundOverdue,
  maybeLogVrfOverdue,
} from './duel-reaper-config.js';
import { settleInstantDuel } from './duel-reaper-fallback.js';
import {
  clearMatchmaking as _clearMatchmaking,
  notifyPlayers,
  selfHealExpiredDuel,
} from './duel-reaper-ops.js';
import { type RecoveryTracker, selfHealResolvedDuel } from './self-heal-resolved.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/**
 * Mirror of the contract's `MIN_DUEL_EXPIRATION_BLOCKS` (300 blocks = 10 minutes
 * at the measured 2 s/block). A duel younger than this cannot be refunded under any
 * legal configuration, so the reaper skips the window read entirely.
 */
const EXPIRATION_FLOOR_BLOCKS = 300n;

/** The reaper members this decision needs. Passed explicitly rather than via `this`. */
export interface StaleDuelHost {
  readonly creator: DuelCreator;
  readonly publicClient: PublicClient;
  readonly duelState: DuelStateManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: ISessionManager;
  readonly recovery: RecoveryTracker;
  /** Serializes operator-EOA nonces for the expireDuel emergency path. */
  readonly nonceQueue: NonceQueue;
  // Mirrors the reaper's own view: `duelExpirationBlocks` is an env fallback that
  // fixtures and tests may omit, in which case the on-chain window is the only source.
  readonly config: Pick<
    Config,
    'fallbackResolveAfterBlocks' | 'reaperEmergencyTimeoutBlocks' | 'vaultAddress'
  > &
    Pick<Partial<Config>, 'duelExpirationBlocks'>;
  /** Resolves the on-chain refund window, cached by the caller. */
  expirationWindow(): Promise<bigint>;
}

export async function handleStaleDuel(
  host: StaleDuelHost,
  duel: WorkerDuel,
  now: number,
  currentBlock: bigint,
  chainMapping: boolean | undefined,
): Promise<boolean> {
  const duelIdStr = duel.duelId.toString();
  const ageMs = now - duel.createdAt;

  // Read on-chain status to determine correct action
  const onChainDuel = await host.publicClient.readContract({
    address: host.config.vaultAddress as `0x${string}`, // viem requires hex-prefixed type
    abi: vaultAbi,
    functionName: 'duels',
    args: [duel.duelId],
  });

  const tuple = onChainDuel as readonly unknown[]; // viem readContract returns untyped tuple
  // Guard the deepest field this function reads, not the first one it reads.
  // CREATED_BLOCK + 1 accepted a seven-element tuple while the struct has twelve,
  // so a fragment that had drifted shorter would have slipped through and handed
  // us `undefined` where a hash was expected.
  if (!Array.isArray(tuple) || tuple.length < DUEL_FIELD.VRF_REQUEST_HASH + 1) {
    throw new Error(
      `Unexpected duel tuple shape for duelId=${duelIdStr}, length=${(tuple as unknown[])?.length}`,
    );
  }
  const onChainStatus = Number(tuple[DUEL_FIELD.STATUS]);
  // The classification frozen on the duel, not the current configuration. The
  // precedence lives in one place (`classifyFromSnapshot`); duplicating it here is
  // how the worker ended up with four different answers to this same question.
  const skillSnapshot =
    (tuple[DUEL_FIELD.SKILL_AT_MATCH] as number | undefined) ?? SKILL_SNAPSHOT_UNSET;
  const { isSkill: onChainIsSkill } = classifyFromSnapshot(
    skillSnapshot,
    chainMapping,
    isSkillGameType,
    duel.gameType,
  );
  const createdBlock = tuple[DUEL_FIELD.CREATED_BLOCK] as bigint; // viem tuple field is bigint

  if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
    // Self-healing: DuelResolved event was missed. Reconcile with the REAL
    // outcome (fetched from the event log) and notify players — a zero-winner
    // heal here poisons the state and drops the later real event.
    return await selfHealResolvedDuel(
      {
        duelState: host.duelState,
        sessions: host.sessions,
        matchmaking: host.matchmaking,
        publicClient: host.publicClient,
        vaultAddress: host.config.vaultAddress as `0x${string}`, // viem requires hex-prefixed type
      },
      duel,
      duelIdStr,
      ageMs,
      createdBlock,
    );
  }

  if (onChainStatus === ON_CHAIN_STATUS.CANCELLED) {
    // Self-healing: DuelCancelled event was missed
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('reaper:self_heal_cancelled', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
      ageMs,
    });
    host.duelState.cancelDuel(duelIdStr);
    // Tell the players. The EXPIRED branch routes through selfHealExpiredDuel
    // for exactly this reason: a duel that ends in the reaper must reach the
    // client the same way one that ended while we watched. Without this, a
    // missed DuelCancelled event leaves both clients on a live duel screen
    // forever.
    notifyPlayers(host.sessions, duel, duelIdStr, 'emergency');
    await _clearMatchmaking(host.matchmaking, duel.player1, duel.player2, duelIdStr);
    return true;
  }

  if (onChainStatus === ON_CHAIN_STATUS.EXPIRED) {
    // Self-healing: the refund already happened and the event was missed.
    logger.info('reaper:self_heal_expired', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
      ageMs,
    });
    selfHealExpiredDuel({ duelState: host.duelState, sessions: host.sessions }, duel, duelIdStr);
    await _clearMatchmaking(host.matchmaking, duel.player1, duel.player2, duelIdStr);
    return true;
  }

  if (onChainStatus === ON_CHAIN_STATUS.ACTIVE) {
    const blocksElapsed = currentBlock - createdBlock;

    // ADR-0033: one settle ladder per class of duel, and the ladder owns the duel.
    //
    // Chance duels settle first and refund only when the ladder is structurally
    // unavailable (`escalate`). Before ADR-0033 the refund was checked first, so at
    // the production window (announce 300, execute +50, expiration 300) the refund
    // always won by 50 blocks: duel 10 on Saigon expired at +322 with zero
    // FallbackAnnounced events, and every chance duel silently refunded instead of
    // resolving. `escalate` still reaches the refund below, past the real on-chain
    // deadline — the ladder is the owner, not a lock.
    if (!onChainIsSkill) {
      // Early signal that the oracle is degraded: the request is still unfilled and
      // the ladder is about to settle around it. Emitted BEFORE the ladder so a
      // working fallback never hides a broken oracle (ADR-0033 keeps the oracle
      // visible as a signal even after demoting it to a dependency).
      const ladderVrfHash = tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string;
      if (ladderVrfHash !== EMPTY_BYTES32) {
        maybeLogVrfOverdue(duelIdStr, blocksElapsed);
      }

      const selfHealDeps = {
        recovery: host.recovery,
        duelState: host.duelState,
        sessions: host.sessions,
        matchmaking: host.matchmaking,
        publicClient: host.publicClient,
        vaultAddress: host.config.vaultAddress as `0x${string}`,
      };
      // One call owns the whole instant-duel decision (logs included) so the
      // reaper cannot accidentally refund a duel that is still settling.
      const outcome = await settleInstantDuel({
        creator: host.creator,
        publicClient: host.publicClient,
        selfHealDeps,
        duelIdStr,
        gameType: duel.gameType,
        createdAt: duel.createdAt,
        vrfHash: tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string,
        blocksElapsed,
        fallbackResolveAfterBlocks: host.config.fallbackResolveAfterBlocks,
        ageMs,
        player1: duel.player1,
        player2: duel.player2,
      });
      if (outcome === 'wait') return false;
      if (outcome === 'resolve') {
        // Settlement confirmed on-chain: reconcile as a RESOLUTION so players
        // get duel:resolved with resolutionSource 'fallback', never a cancel.
        // The return value is the reconciliation verdict — a retry pending on
        // the event log is NOT a reaped duel, and counting it as one inflates
        // the scan_complete stats that operators use to spot trouble.
        return await selfHealResolvedDuel(
          selfHealDeps,
          duel,
          duelIdStr,
          now - duel.createdAt,
          createdBlock,
        );
      }
      // 'escalate' — the settle path is structurally unavailable. The only
      // contract-sanctioned exit left is the permissionless expiration refund
      // below, and only past its real on-chain deadline.
    }

    // ADR-0021 policy: the refund window IS the promise made to the player, so for
    // a duel the ladder cannot settle (skill duels, and chance duels that escalated)
    // it outranks every other path. Checked first for those classes, it is what
    // makes the refund automatic: the fallback settle path above yields with
    // `return false` while it waits for its ladder, so restoring the old ordering
    // for chance duels would keep a refundable duel past the deadline forever.
    if (host.config.vaultAddress && blocksElapsed >= EXPIRATION_FLOOR_BLOCKS) {
      const expirationBlocks = await host.expirationWindow();
      if (expirationBlocks > 0n && blocksElapsed >= expirationBlocks) {
        const refunded = await attemptExpire(
          {
            creator: host.creator,
            publicClient: host.publicClient,
            duelState: host.duelState,
            matchmaking: host.matchmaking,
            sessions: host.sessions,
            vaultAddress: host.config.vaultAddress,
            nonceQueue: host.nonceQueue,
          },
          duel,
          duelIdStr,
          now,
        );
        // The promise is automatic money back. If it cannot be delivered the
        // player's funds stay locked, which is an incident, not a warning.
        if (!refunded) maybeLogRefundOverdue(duelIdStr, blocksElapsed, expirationBlocks);
        return refunded;
      }
    }

    // Check if enough blocks have elapsed for on-chain emergency cancel.
    // Skill games only — for an instant duel this refunds, and the escalated
    // case above logs loudly and waits for the expiration deadline instead.
    if (onChainIsSkill && blocksElapsed >= BigInt(host.config.reaperEmergencyTimeoutBlocks)) {
      const emergencyResult = await attemptEmergencyCancel(
        {
          creator: host.creator,
          publicClient: host.publicClient,
          duelState: host.duelState,
          matchmaking: host.matchmaking,
          sessions: host.sessions,
          vaultAddress: host.config.vaultAddress,
          nonceQueue: host.nonceQueue,
        },
        duel,
        duelIdStr,
        now,
      );
      if (emergencyResult) return true;
      // Emergency cancel failed or was too early — fall through to expireDuel
    }

    // Soft timeout: not enough blocks yet, keep in active list for retry
    logger.warn('reaper:soft_timeout_pending', {
      action: 'duel:reaper_pending',
      duelId: duelIdStr,
      player1: duel.player1,
      player2: duel.player2,
      ageMs,
      blocksElapsed: blocksElapsed.toString(),
      blocksNeeded: host.config.reaperEmergencyTimeoutBlocks,
      msg: 'Duel stale but emergency cancel not yet eligible, will retry',
    });
    // Do NOT cancel in-memory, do NOT notify players — duel stays active for next tick
    return false;
  }

  // PENDING or unknown status — skip
  logger.error('reaper:unexpected_status', {
    action: 'duel:reaper_error',
    duelId: duelIdStr,
    rawStatus: onChainStatus,
  });
  return false;
}
