/**
 * Duel Reaper — detects and cleans up zombie duels stuck in ACTIVE state.
 *
 * Replaces VrfTimeoutMonitor with a unified approach that handles both
 * instant games (VRF-based) and skill games: duels past the on-chain emergency
 * timeout get emergencyCancel() (refund on-chain); duels past the on-chain
 * expiration deadline get expireDuel() (permissionless refund); duels already
 * resolved or cancelled on-chain but stale in-memory get self-healed.
 *
 * Key behaviors:
 * - Per-duel error isolation (one bad duel doesn't block others)
 * - Distinct timeouts for instant vs skill game types
 * - On-chain status verification before any action
 * - WS notification to affected players
 * - Matchmaking state cleanup
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import type { DuelCreator } from './creator.js';
import { attemptEmergencyCancel, attemptExpire } from './duel-reaper-attempts.js';
import {
  EMPTY_BYTES32,
  isSkillGameType,
  maybeLogRefundOverdue,
  maybeLogVrfOverdue,
  readExpirationWindow,
  validateReaperConfig,
} from './duel-reaper-config.js';
import { settleInstantDuel } from './duel-reaper-fallback.js';
import {
  clearMatchmaking as _clearMatchmaking,
  notifyPlayers,
  selfHealExpiredDuel,
} from './duel-reaper-ops.js';
import {
  createRecoveryTracker,
  type RecoveryTracker,
  selfHealResolvedDuel,
} from './self-heal-resolved.js';
import { peekSkillGameType, type SkillGameTypeCache } from './skill-classification.js';
import { SKILL_GAME_TYPE_ABI } from './skill-game-type-abi.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/**
 * Mirror of the contract's `MIN_DUEL_EXPIRATION_BLOCKS` (300 blocks = 10 minutes
 * at the measured 2 s/block). A duel younger than this cannot be refunded under
 * any legal configuration, so the reaper skips the window read entirely.
 */
const EXPIRATION_FLOOR_BLOCKS = 300n;

export class DuelReaper {
  /** Resolution-event recovery budget, scoped to this reaper. */
  private readonly recovery: RecoveryTracker = createRecoveryTracker();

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
      | 'fallbackResolveAfterBlocks'
      | 'vaultAddress'
    > &
      // Optional: the reaper prefers the on-chain duelExpirationBlocks value;
      // this env fallback (0 = disabled) may be omitted by fixtures/tests.
      Pick<Partial<Config>, 'duelExpirationBlocks'>,
    skillTypes?: Pick<SkillGameTypeCache, 'resolve' | 'peek'>,
  ) {
    validateReaperConfig(this.config);
    // Built in the body, not as a field initialiser: with `useDefineForClassFields`
    // the initialisers run before the constructor's parameter properties are
    // assigned, so `this.publicClient` would still be undefined here.
    //
    // When nothing is injected the reaper keeps its previous behaviour — the local
    // list, no chain call — so a reaper built without a source still works and the
    // existing fixtures do not have to know about this. The bootstrap injects the
    // chain-backed cache.
    this.skillTypes = skillTypes ?? {
      // Answered from the local list, synchronously. `peek` is what the tick reads
      // first, so a reaper with no injected source never suspends mid-tick — the
      // behaviour every existing fixture was written against.
      peek: (gameType: number) => isSkillGameType(gameType),
      resolve: async (gameType: number) => ({
        isSkill: isSkillGameType(gameType),
        source: 'fallback' as const,
      }),
    };
  }

  private readonly skillTypes: Pick<SkillGameTypeCache, 'resolve' | 'peek'>;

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

    // The timeout is chosen before the duel is read, so the frozen value is not
    // available yet. Resolve one classification per distinct game type instead of
    // one per duel: at thousands of concurrent duels the difference is a handful of
    // calls versus thousands on every tick.
    const skillByGameType = new Map<number, boolean>();
    for (const gameType of new Set(activeDuels.map((d) => d.gameType))) {
      const known = peekSkillGameType(this.skillTypes, gameType);
      skillByGameType.set(gameType, known ?? (await this.skillTypes.resolve(gameType)).isSkill);
    }

    const now = Date.now();
    const staleDuels = activeDuels.filter((d) => {
      const timeout =
        skillByGameType.get(d.gameType) === true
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

    // Read the block ONCE per tick: with thousands of concurrent duels a
    // per-duel getBlockNumber becomes the dominant RPC cost of the reaper.
    this.windowCache = null;
    const currentBlock = await this.publicClient.getBlockNumber();

    let reaped = 0;
    let errors = 0;

    for (const duel of staleDuels) {
      try {
        const handled = await this.handleStaleDuel(duel, now, currentBlock);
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
  /**
   * The on-chain expiration window, cached for the rest of the tick.
   *
   * WHY cached: the value only changes when an admin calls
   * `setDuelExpirationBlocks`, so reading it per duel is pure waste. 0 means
   * expiration is disabled and the caller must not attempt a refund.
   */
  private windowCache: bigint | null = null;

  /**
   * Window read behind the floor: a duel younger than the on-chain minimum
   * window cannot be refunded under any configuration, so it costs no RPC call.
   */
  private async expirationWindow(): Promise<bigint> {
    if (this.windowCache !== null) return this.windowCache;
    this.windowCache = await readExpirationWindow(
      this.publicClient,
      this.config.vaultAddress as `0x${string}` | undefined,
      this.config.duelExpirationBlocks,
    );
    return this.windowCache;
  }

  private async handleStaleDuel(
    duel: WorkerDuel,
    now: number,
    currentBlock: bigint,
  ): Promise<boolean> {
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
    // The classification frozen on the duel, not the current configuration. A duel
    // created before the field existed carries 0 and falls back to the local list,
    // which is the same answer this reaper used before the freeze existed.
    const skillSnapshot = tuple[DUEL_FIELD.SKILL_AT_MATCH] as number | undefined;
    // Absent (a shorter ABI) and 0 both mean legacy: fall back to the local list
    // exactly as this reaper did before the freeze existed.
    const onChainIsSkill =
      skillSnapshot === 2 ||
      ((skillSnapshot === undefined || skillSnapshot === 0) && isSkillGameType(duel.gameType));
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
      // Tell the players. The EXPIRED branch routes through selfHealExpiredDuel
      // for exactly this reason: a duel that ends in the reaper must reach the
      // client the same way one that ended while we watched. Without this, a
      // missed DuelCancelled event leaves both clients on a live duel screen
      // forever.
      notifyPlayers(this.sessions, duel, duelIdStr, 'emergency');
      await _clearMatchmaking(this.matchmaking, duel.player1, duel.player2, duelIdStr);
      return true;
    }

    if (onChainStatus === ON_CHAIN_STATUS.EXPIRED) {
      // Self-healing: the refund already happened and the event was missed.
      logger.info('reaper:self_heal_expired', {
        action: 'duel:reaper_self_heal',
        duelId: duelIdStr,
        ageMs,
      });
      selfHealExpiredDuel({ duelState: this.duelState, sessions: this.sessions }, duel, duelIdStr);
      await _clearMatchmaking(this.matchmaking, duel.player1, duel.player2, duelIdStr);
      return true;
    }

    if (onChainStatus === ON_CHAIN_STATUS.ACTIVE) {
      const blocksElapsed = currentBlock - createdBlock;

      // ADR-0021 policy: the 10-minute window IS the promise made to the player,
      // so the permissionless refund outranks every other path. Checked first,
      // it is what makes the refund automatic: the fallback settle path below
      // yields with `return false` while it waits for its much longer ladder, so
      // the previous ordering could keep an instant duel past the deadline
      // forever — money stuck with no way out except a manual operator call.
      if (this.config.vaultAddress && blocksElapsed >= EXPIRATION_FLOOR_BLOCKS) {
        const expirationBlocks = await this.expirationWindow();
        if (expirationBlocks > 0n && blocksElapsed >= expirationBlocks) {
          const refunded = await attemptExpire(
            {
              creator: this.creator,
              publicClient: this.publicClient,
              duelState: this.duelState,
              matchmaking: this.matchmaking,
              sessions: this.sessions,
              vaultAddress: this.config.vaultAddress,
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

      // Early signal that the oracle is degraded: a chance duel whose request is
      // still unfilled long before the refund deadline. (With the shipped
      // 300-block window the commit-to-future-block ladder below cannot finish
      // before expiry, so it is a fallback for a longer window, not the fast
      // path this comment once claimed.)
      const vrfHash = tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string;
      if (!onChainIsSkill && vrfHash !== EMPTY_BYTES32) {
        maybeLogVrfOverdue(duelIdStr, blocksElapsed);
      }

      // Instant games with no VRF hash can never resolve — settle via
      // the two-step commit-to-future-block fallback. A matched instant duel
      // always settles; never refunds.
      if (!onChainIsSkill) {
        const selfHealDeps = {
          recovery: this.recovery,
          duelState: this.duelState,
          sessions: this.sessions,
          matchmaking: this.matchmaking,
          publicClient: this.publicClient,
          vaultAddress: this.config.vaultAddress as `0x${string}`,
        };
        // One call owns the whole instant-duel decision (logs included) so the
        // reaper cannot accidentally refund a duel that is still settling.
        const outcome = await settleInstantDuel({
          creator: this.creator,
          publicClient: this.publicClient,
          selfHealDeps,
          duelIdStr,
          gameType: duel.gameType,
          createdAt: duel.createdAt,
          vrfHash: tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string,
          blocksElapsed,
          fallbackResolveAfterBlocks: this.config.fallbackResolveAfterBlocks,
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

      // Check if enough blocks have elapsed for on-chain emergency cancel.
      // Skill games only — for an instant duel this refunds, and the escalated
      // case above logs loudly and waits for the expiration deadline instead.
      if (onChainIsSkill && blocksElapsed >= BigInt(this.config.reaperEmergencyTimeoutBlocks)) {
        const emergencyResult = await attemptEmergencyCancel(
          {
            creator: this.creator,
            publicClient: this.publicClient,
            duelState: this.duelState,
            matchmaking: this.matchmaking,
            sessions: this.sessions,
            vaultAddress: this.config.vaultAddress,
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
}
