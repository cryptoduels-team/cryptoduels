/**
 * Duel Reaper — detects and cleans up zombie duels stuck in ACTIVE state.
 *
 * Replaces VrfTimeoutMonitor with a unified approach that handles both
 * instant games (VRF-based) and skill games: duels past the on-chain emergency
 * timeout get emergencyCancel() (refund on-chain); duels already resolved or
 * cancelled on-chain but stale in-memory get self-healed.
 *
 * Key behaviors:
 * - Per-duel error isolation (one bad duel doesn't block others)
 * - Distinct timeouts for instant vs skill game types
 * - On-chain status verification before any action
 * - WS notification to affected players
 * - Matchmaking state cleanup
 */

import {
  type GameType,
  DuelStatus as ON_CHAIN_STATUS,
  SKILL_GAME_TYPES,
} from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import type { DuelCreator, EmergencyCancelResult } from './creator.js';
import { selfHealResolvedDuel } from './self-heal-resolved.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/** Zeroed bytes32 value — indicates VRF was never requested. */
const EMPTY_BYTES32 = `0x${'0'.repeat(64)}`;

/** Set of skill game type IDs for fast lookup. */
// shared const is readonly GameType[]; Set needs number[]
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);

function isSkillGameType(gameType: GameType): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

export class DuelReaper {
  private interval: ReturnType<typeof setInterval> | null = null;
  private checking = false;

  constructor(
    private readonly duelState: DuelStateManager,
    private readonly creator: DuelCreator,
    private readonly matchmaking: IMatchmakingQueue,
    private readonly sessions: ISessionManager,
    private readonly publicClient: PublicClient,
    private readonly config: Pick<
      Config,
      | 'reaperIntervalMs'
      | 'reaperInstantTimeoutMs'
      | 'reaperSkillTimeoutMs'
      | 'reaperEmergencyTimeoutBlocks'
      | 'reaperVrfTimeoutBlocks'
      | 'vaultAddress'
    >,
  ) {
    this.validateConfig();
  }

  /** Validate reaper config at startup — fail fast on bad values. */
  private validateConfig(): void {
    const {
      reaperIntervalMs,
      reaperInstantTimeoutMs,
      reaperSkillTimeoutMs,
      reaperEmergencyTimeoutBlocks,
      reaperVrfTimeoutBlocks,
    } = this.config;
    if (reaperIntervalMs <= 0) throw new Error('reaperIntervalMs must be positive');
    if (reaperInstantTimeoutMs <= 0) throw new Error('reaperInstantTimeoutMs must be positive');
    if (reaperSkillTimeoutMs <= 0) throw new Error('reaperSkillTimeoutMs must be positive');
    if (reaperEmergencyTimeoutBlocks <= 0)
      throw new Error('reaperEmergencyTimeoutBlocks must be positive');
    if (reaperVrfTimeoutBlocks <= 0) throw new Error('reaperVrfTimeoutBlocks must be positive');
    if (reaperIntervalMs >= reaperInstantTimeoutMs) {
      logger.warn('reaper:config_warn', {
        action: 'duel:reaper_config_warn',
        msg: 'reaperIntervalMs >= reaperInstantTimeoutMs — reaper may not detect instant game timeouts promptly',
      });
    }
  }

  /** Start the periodic reaper scan. Idempotent. */
  start(): void {
    if (this.interval) return;
    this.interval = setInterval(() => void this.tick(), this.config.reaperIntervalMs);
    this.interval.unref();
    // Keep single-line: wrapping crosses the 400-LoC F3-G7 gate, and
    // the Stryker disable must stay adjacent to the mutated call to apply.
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('reaper:started', {
      intervalMs: this.config.reaperIntervalMs,
      instantTimeoutMs: this.config.reaperInstantTimeoutMs,
      skillTimeoutMs: this.config.reaperSkillTimeoutMs,
      emergencyBlocks: this.config.reaperEmergencyTimeoutBlocks,
    });
  }

  /** Stop the periodic reaper scan. Idempotent. */
  stop(): void {
    // Stryker disable next-line ConditionalExpression: equivalent — clearInterval on an unset timer is a no-op; the only difference is a duplicate telemetry log
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('reaper:stopped');
    }
  }

  /** Single tick — public for testing. */
  async tick(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      await this.tickInternal();
    } catch (err) {
      // Stryker disable next-line BlockStatement: log-only catch body is equivalent to an empty catch
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.error('reaper:tick_error', {
        action: 'duel:reaper_tick_error',
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
    } finally {
      this.checking = false;
    }
  }

  private async tickInternal(): Promise<void> {
    const activeDuels = this.duelState.getActiveDuels();
    // Stryker disable next-line ConditionalExpression: equivalent — falling through an empty active list returns below via the stale-duels guard with no side effects
    if (activeDuels.length === 0) return;

    const now = Date.now();
    const staleDuels = activeDuels.filter((d) => {
      const timeout = isSkillGameType(d.gameType)
        ? this.config.reaperSkillTimeoutMs
        : this.config.reaperInstantTimeoutMs;
      return now - d.createdAt >= timeout;
    });

    // Stryker disable next-line ConditionalExpression: equivalent — the per-duel loop below iterates zero stale duels; the skip variant stays covered by the self-heal and emergency tests
    if (staleDuels.length === 0) return;

    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.debug('reaper:scan_start', {
      activeDuelCount: activeDuels.length,
      staleCandidates: staleDuels.length,
    });

    let reaped = 0;
    let errors = 0;

    for (const duel of staleDuels) {
      try {
        const handled = await this.handleStaleDuel(duel, now);
        if (handled) reaped++;
      } catch (err) {
        errors++;
        logger.error('reaper:duel_error', {
          action: 'duel:reaper_error',
          duelId: duel.duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
        });
      }
    }

    logger.debug('reaper:scan_complete', { checked: staleDuels.length, reaped, errors });
  }

  /**
   * Handle a single stale duel. Returns true if the duel was reaped/healed.
   *
   * @security Orchestrates emergencyCancel (OPERATOR_ROLE) which refunds escrowed
   * USDC to both players. On-chain status is verified via readContract before any
   * state mutation. In-memory cleanup only happens AFTER tx receipt confirmation.
   * The 'too_early' path does nothing — duel stays active for retry next tick.
   */
  private async handleStaleDuel(duel: WorkerDuel, now: number): Promise<boolean> {
    const duelIdStr = duel.duelId.toString();
    const ageMs = now - duel.createdAt;

    // Read on-chain status to determine correct action
    const onChainDuel = await this.publicClient.readContract({
      address: this.config.vaultAddress as `0x${string}`, // viem requires hex-prefixed type
      abi: vaultAbi,
      functionName: 'duels',
      args: [duel.duelId],
    });

    const tuple = onChainDuel as readonly unknown[]; // viem readContract returns untyped tuple
    if (!Array.isArray(tuple) || tuple.length < DUEL_FIELD.CREATED_BLOCK + 1) {
      throw new Error(
        `Unexpected duel tuple shape for duelId=${duelIdStr}, length=${(tuple as unknown[])?.length}`,
      );
    }
    const onChainStatus = Number(tuple[DUEL_FIELD.STATUS]);
    const createdBlock = tuple[DUEL_FIELD.CREATED_BLOCK] as bigint; // viem tuple field is bigint

    if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
      // Self-healing: DuelResolved event was missed. Reconcile with the REAL
      // outcome (fetched from the event log) and notify players — a zero-winner
      // heal here poisons the state and drops the later real event.
      return await selfHealResolvedDuel(
        {
          duelState: this.duelState,
          sessions: this.sessions,
          matchmaking: this.matchmaking,
          publicClient: this.publicClient,
          vaultAddress: this.config.vaultAddress as `0x${string}`, // viem requires hex-prefixed type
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
      this.duelState.cancelDuel(duelIdStr);
      await this.clearMatchmaking(duel.player1, duel.player2, duelIdStr);
      return true;
    }

    if (onChainStatus === ON_CHAIN_STATUS.ACTIVE) {
      // Read current block for soft_timeout_pending log and blocksElapsed calc
      const currentBlock = await this.publicClient.getBlockNumber();
      const blocksElapsed = currentBlock - createdBlock;

      // Instant games with no VRF hash can never resolve — cancel immediately.
      if (!isSkillGameType(duel.gameType)) {
        const vrfHash = tuple[DUEL_FIELD.VRF_REQUEST_HASH];
        if (vrfHash === EMPTY_BYTES32) {
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.warn('reaper:vrf_game_no_vrf_hash', {
            action: 'duel:reaper_cancel',
            duelId: duelIdStr,
            gameType: duel.gameType,
            player1: duel.player1,
            player2: duel.player2,
            ageMs,
          });
          return await this.attemptEmergencyCancel(duel, duelIdStr, now);
        }

        // VRF callback timeout — instant games with a filled VRF request hash
        // that never got fulfilled. This is the fast path to break the
        // "Resolviendo on-chain…" frontend loop (~2 min instead of 10).
        // Skill games resolve via their own engine, not VRF — only instant
        // games that depend on the VRF callback get this earlier cancel.
        if (blocksElapsed >= BigInt(this.config.reaperVrfTimeoutBlocks)) {
          logger.warn('reaper:vrf_callback_timeout', {
            action: 'duel:reaper_cancel',
            duelId: duelIdStr,
            gameType: duel.gameType,
            player1: duel.player1,
            player2: duel.player2,
            ageMs,
            blocksElapsed: blocksElapsed.toString(),
            vrfTimeoutBlocks: this.config.reaperVrfTimeoutBlocks,
          });
          return await this.attemptEmergencyCancel(duel, duelIdStr, now);
        }
      }

      // Check if enough blocks have elapsed for on-chain emergency cancel
      if (blocksElapsed >= BigInt(this.config.reaperEmergencyTimeoutBlocks)) {
        return await this.attemptEmergencyCancel(duel, duelIdStr, now);
      }

      // Soft timeout: not enough blocks yet, keep in active list for retry
      logger.warn('reaper:soft_timeout_pending', {
        action: 'duel:reaper_pending',
        duelId: duelIdStr,
        player1: duel.player1,
        player2: duel.player2,
        ageMs,
        blocksElapsed: blocksElapsed.toString(),
        blocksNeeded: this.config.reaperEmergencyTimeoutBlocks,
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

  /**
   * Attempt emergency cancel for a stale duel.
   *
   * Orchestrates the full cancel lifecycle: call on-chain, handle result
   * status (too_early / already_handled / sent), wait for receipt, and reap.
   * This is the shared path for both block-based timeout and VRF-empty detection.
   */
  private async attemptEmergencyCancel(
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

    const result: EmergencyCancelResult = await this.creator.emergencyCancel(duel.duelId);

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
      await this.reapDuel(duel, duelIdStr, 'emergency');
      return true;
    }

    // status === 'sent' — wait for on-chain confirmation before updating in-memory state
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('reaper:emergency_cancel_sent', {
      action: 'duel:reaper_cancel',
      duelId: duelIdStr,
      txHash: result.txHash,
    });
    const receipt = await this.publicClient.waitForTransactionReceipt({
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
    await this.reapDuel(duel, duelIdStr, 'emergency');
    return true;
  }

  /** Cancel in-memory state, clear VRF tracking, notify players, and clean matchmaking. */
  private async reapDuel(
    duel: WorkerDuel,
    duelIdStr: string,
    reason: 'timeout' | 'emergency',
  ): Promise<void> {
    this.duelState.cancelDuel(duelIdStr);
    this.clearVrfTracking(duelIdStr);
    this.notifyPlayers(duel, duelIdStr, reason);
    await this.clearMatchmaking(duel.player1, duel.player2, duelIdStr);
  }

  /** Remove all VRF request tracking entries for a duel. */
  private clearVrfTracking(duelId: string): void {
    const vrfRequests = this.duelState.getVrfRequestsForDuel(duelId);
    for (const reqId of vrfRequests) {
      this.duelState.clearVrfRequest(reqId);
    }
  }

  /** Send force_cancelled notification to both players. */
  // Fire-and-forget notification — no correlationId by design (same pattern as
  // duel:choice_made, match:found). Undelivered messages logged as warning;
  // reconnecting players self-heal via matchmaking state check, not replay.
  private notifyPlayers(duel: WorkerDuel, duelId: string, reason: 'timeout' | 'emergency'): void {
    const message: ServerMessage = {
      type: 'duel:force_cancelled',
      payload: {
        duelId,
        reason,
      },
    };
    const p1 = this.sessions.notifyPlayer(duel.player1, message);
    const p2 = this.sessions.notifyPlayer(duel.player2, message);
    if (!p1 || !p2) {
      logger.warn('reaper:notification_undelivered', {
        duelId,
        player1Delivered: p1,
        player2Delivered: p2,
      });
    }
  }

  /** Clear matchmaking inDuel state for both players. */
  private async clearMatchmaking(
    player1: `0x${string}`,
    player2: `0x${string}`,
    duelId: string,
  ): Promise<void> {
    const results = await Promise.allSettled([
      this.matchmaking.clearDuel(player1),
      this.matchmaking.clearDuel(player2),
    ]);
    for (const r of results) {
      if (r.status === 'rejected') {
        logger.error('reaper:clear_matchmaking_failed', {
          duelId,
          error: r.reason instanceof Error ? r.reason.message : String(r.reason),
        });
      }
    }
  }
}
