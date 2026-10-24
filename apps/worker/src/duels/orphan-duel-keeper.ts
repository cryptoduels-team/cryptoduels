/**
 * Orphan duel keeper — expires on-chain duels this worker never observed.
 *
 * The reaper works from `duelState.getActiveDuels()`, which holds only the duels
 * whose events the worker actually saw. A duel created while the worker was down,
 * or created before the worker pointed at the current vault, is invisible to it.
 * The contract lets anyone call `expireDuel` after the window and pays a bounty
 * for it, but nothing was ever scheduled to make that call, so the player's money
 * waited for a human. One duel sat ACTIVE for 27 330 blocks (~15 h) with 10 USDC
 * escrowed before somebody noticed by hand.
 *
 * So this sweeps the chain instead of trusting memory: read the duel counter, walk
 * the most recent few, and expire the ones past the window that the reaper does not
 * already own.
 *
 * Why it lives inside the worker and not in its own service: expiring needs the
 * operator wallet, the Redis-backed nonce queue and the RPC circuit breaker, all of
 * which the worker already owns. A second process would have to duplicate nonce
 * management and would race this one for nonces — the classic way to get two
 * transactions with the same nonce and one of them silently dropped.
 *
 * The honest limit, written down rather than hidden: if the worker is down, so is
 * the keeper. It solves duels the worker never saw while it was up; it does not
 * solve "the worker has been down for a day". That needs a process outside the
 * worker, and it is recorded as open work rather than pretended away.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import { readExpirationWindow } from './duel-reaper-config.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/** The keeper's own view of the world. Everything it touches is injected. */
export interface OrphanKeeperDeps {
  readonly publicClient: Pick<PublicClient, 'readContract' | 'getBlockNumber'>;
  /** Used only to ask whether the reaper already owns a duel. */
  readonly duelState: Pick<DuelStateManager, 'hasDuel'>;
  /** Null means single-instance: the lock degrades to nothing, which is valid. */
  readonly redis: Pick<Redis, 'set' | 'del'> | null;
  /**
   * How to expire one duel. The keeper decides which duels; the caller owns the
   * transaction, because that is what differs between running inside the worker
   * (which also has to clean up its in-memory state) and running as its own small
   * service with its own key (which only talks to the chain).
   */
  readonly expire: (duel: WorkerDuel) => Promise<boolean>;
  readonly config: OrphanKeeperConfig;
}

export interface OrphanKeeperConfig {
  readonly vaultAddress?: `0x${string}`;
  readonly orphanKeeperIntervalMs: number;
  readonly orphanKeeperScanWindow: number;
  /** Env fallback only; the on-chain value wins when it is readable. */
  readonly duelExpirationBlocks?: number;
  /**
   * Default true: the timer does not keep the process alive, which is what a
   * worker wants. Set false when the keeper IS the process.
   */
  readonly unrefTimer?: boolean;
}

/** Tally for one cycle. Operators read this to tell "quiet" from "broken". */
export interface OrphanSweepResult {
  readonly scanned: number;
  readonly expired: number;
  readonly skipped: number;
  readonly errors: number;
}

/** How long an instance's claim on a duel lives before another may retry it. */
const LOCK_TTL_SECONDS = 300;

/** Prefix kept next to the other matchmaking keys; greppable during an incident. */
const LOCK_PREFIX = 'cryptoduels:keeper:orphan:';

/**
 * Errors that mean "somebody else already did this", never "something broke".
 *
 * A loser in a race is not a fault: the reaper, another instance or a player's own
 * transaction can close the duel between our read and our write. Counting those as
 * errors would turn healthy concurrency into a false alarm, and false alarms are
 * how real ones stop being read.
 */
function isBenignRace(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const m = err.message;
  return (
    m.includes('DuelNotActive') ||
    m.includes('DuelExpiredTooEarly') ||
    m.includes('AlreadyExpired') ||
    m.includes('DuelNotExpirable')
  );
}

function toWorkerDuel(
  duelId: bigint,
  tuple: readonly unknown[],
  blocksElapsed: bigint,
  now: number,
): WorkerDuel {
  // The duel is not in memory, so `createdAt` cannot be known — the chain gives a
  // block, not a timestamp. 2 s per block is the measured Saigon average. This value
  // only feeds log lines and the bounty-vs-age arithmetic never reads it.
  const ageMs = Number(blocksElapsed) * 2_000;
  return {
    duelId,
    player1: tuple[DUEL_FIELD.PLAYER1] as `0x${string}`,
    player2: tuple[DUEL_FIELD.PLAYER2] as `0x${string}`,
    gameType: Number(tuple[DUEL_FIELD.GAME_TYPE]) as WorkerDuel['gameType'],
    tierId: Number(tuple[DUEL_FIELD.TIER]),
    entryAmount: tuple[DUEL_FIELD.AMOUNT] as bigint,
    status: 'active' as WorkerDuel['status'],
    seed: null,
    winner: null,
    createdAt: now - ageMs,
    resolvedAt: null,
  };
}

export class OrphanDuelKeeper {
  private interval: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  private windowCache: bigint | null = null;
  private warnedNoLock = false;

  constructor(private readonly deps: OrphanKeeperDeps) {}

  /** Start the periodic sweep. Idempotent. */
  start(): void {
    if (this.interval) return;
    this.interval = setInterval(() => void this.tick(), this.deps.config.orphanKeeperIntervalMs);
    // Whether this timer counts as a reason to keep the process alive is not a
    // detail, it decides whether the process survives at all.
    //
    // Inside the worker: unref it. The WebSocket server is already holding the
    // process open, and a timer nobody waits on should never be the reason a
    // deploy does not shut down.
    //
    // Standalone: do NOT unref. A keeper with no server beside it has nothing else
    // keeping Node alive, so an unref'd timer lets the process exit the instant it
    // starts — the container came up, logged nothing and died, which took a while
    // to diagnose because it looks exactly like a crash.
    if (this.deps.config.unrefTimer !== false) {
      this.interval.unref();
    }
    logger.info('keeper:orphan:started', {
      intervalMs: this.deps.config.orphanKeeperIntervalMs,
      scanWindow: this.deps.config.orphanKeeperScanWindow,
      hasLock: this.deps.redis !== null,
      keepsProcessAlive: this.deps.config.unrefTimer === false,
    });
  }

  /** Stop the periodic sweep. Idempotent. */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      logger.info('keeper:orphan:stopped');
    }
  }

  /** One cycle. Public so a test can drive it without timers. */
  async tick(): Promise<void> {
    // A slow RPC must not stack cycles on top of each other: two overlapping
    // sweeps would double the reads and both try to expire the same duel.
    if (this.checking) return;
    this.checking = true;
    try {
      const result = await this.sweep();
      if (result.scanned > 0) {
        logger.info('keeper:orphan:scan_complete', {
          scanned: result.scanned,
          expired: result.expired,
          skipped: result.skipped,
          errors: result.errors,
        });
      }
    } catch (err) {
      logger.error('keeper:orphan:tick_error', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.checking = false;
    }
  }

  private async expirationWindow(): Promise<bigint> {
    if (this.windowCache !== null) return this.windowCache;
    this.windowCache = await readExpirationWindow(
      this.deps.publicClient as Pick<PublicClient, 'readContract'>,
      this.deps.config.vaultAddress,
      this.deps.config.duelExpirationBlocks,
    );
    return this.windowCache;
  }

  /** Walk the most recent duels and expire the orphaned ones. */
  async sweep(): Promise<OrphanSweepResult> {
    let scanned = 0;
    let expired = 0;
    let skipped = 0;
    let errors = 0;

    const { vaultAddress } = this.deps.config;
    if (!vaultAddress) {
      // Nothing to sweep without a vault; say so once a cycle rather than silently.
      logger.warn('keeper:orphan:no_vault_address');
      return { scanned, expired, skipped, errors };
    }

    const counter = (await this.deps.publicClient.readContract({
      address: vaultAddress,
      abi: vaultAbi,
      functionName: 'duelCounter',
      args: [],
    })) as bigint;

    if (counter === 0n) return { scanned, expired, skipped, errors };

    const window = await this.expirationWindow();
    if (window === 0n) {
      // A zero window means expiry is disabled on this vault. Sweeping would be
      // wasted reads, and calling expireDuel would revert every time.
      return { scanned, expired, skipped, errors };
    }

    const currentBlock = await this.deps.publicClient.getBlockNumber();
    const limit = BigInt(this.deps.config.orphanKeeperScanWindow);
    const oldest = counter > limit ? counter - limit : 0n;
    const now = Date.now();

    for (let id = counter; id > oldest; id--) {
      scanned++;
      try {
        const outcome = await this.inspectAndExpire(id, currentBlock, window, now);
        if (outcome === 'expired') expired++;
        else skipped++;
      } catch (err) {
        if (isBenignRace(err)) {
          // Somebody else closed it first. Not an error, not a skip we owe an
          // explanation for.
          skipped++;
          logger.debug('keeper:orphan:benign_race', {
            duelId: id.toString(),
            reason: err instanceof Error ? err.message.slice(0, 80) : String(err),
          });
        } else {
          // One duel failing must never abort the sweep: the next duel may be the
          // one with a player's money in it.
          errors++;
          logger.warn('keeper:orphan:duel_error', {
            duelId: id.toString(),
            error: err instanceof Error ? err.message.slice(0, 200) : String(err),
          });
        }
      }
    }

    return { scanned, expired, skipped, errors };
  }

  private async inspectAndExpire(
    duelId: bigint,
    currentBlock: bigint,
    window: bigint,
    now: number,
  ): Promise<'expired' | 'skipped'> {
    // The reaper owns anything it can see. Handling it here as well would mean two
    // callers racing for the same expiry and one of them paying gas for a revert.
    if (this.deps.duelState.hasDuel(duelId)) return 'skipped';

    const tuple = (await this.deps.publicClient.readContract({
      address: this.deps.config.vaultAddress as `0x${string}`,
      abi: vaultAbi,
      functionName: 'duels',
      args: [duelId],
    })) as readonly unknown[];

    // Guard the deepest field this function reads, not the first one. A tuple that
    // drifts shorter would otherwise hand us `undefined` where a block number was
    // expected, and the age check below would compare against NaN.
    if (!Array.isArray(tuple) || tuple.length < DUEL_FIELD.VRF_REQUEST_HASH + 1) {
      throw new Error(`Unexpected duel tuple shape for duelId=${duelId}, length=${tuple?.length}`);
    }

    const status = Number(tuple[DUEL_FIELD.STATUS]);
    if (status !== ON_CHAIN_STATUS.ACTIVE) return 'skipped';

    const createdBlock = tuple[DUEL_FIELD.CREATED_BLOCK] as bigint;
    const blocksElapsed = currentBlock - createdBlock;
    // The contract is the authority on when a duel may be expired. Reading it here
    // is cheaper than discovering it through a revert.
    if (blocksElapsed < window) return 'skipped';

    const claimed = await this.claim(duelId);
    if (!claimed) return 'skipped';

    try {
      const duel = toWorkerDuel(duelId, tuple, blocksElapsed, now);
      const refunded = await this.deps.expire(duel);
      return refunded ? 'expired' : 'skipped';
    } finally {
      // Always release: a crash between claim and release must not park the duel
      // for the whole TTL when nobody else is working on it.
      await this.release(duelId);
    }
  }

  /**
   * Take this instance's claim on a duel.
   *
   * Returns true when the caller may proceed. With no Redis there is nothing to
   * arbitrate with, so a single-instance deployment proceeds — and is told once,
   * loudly, that it is assuming it is alone.
   */
  private async claim(duelId: bigint): Promise<boolean> {
    const { redis } = this.deps;
    if (!redis) {
      if (!this.warnedNoLock) {
        this.warnedNoLock = true;
        logger.warn('keeper:orphan:no_lock', {
          note: 'No Redis: assuming a single instance. A second instance would race this one.',
        });
      }
      return true;
    }
    const key = `${LOCK_PREFIX}${duelId.toString()}`;
    const got = await redis.set(key, '1', 'EX', LOCK_TTL_SECONDS, 'NX');
    return got === 'OK';
  }

  private async release(duelId: bigint): Promise<void> {
    const { redis } = this.deps;
    if (!redis) return;
    try {
      await redis.del(`${LOCK_PREFIX}${duelId.toString()}`);
    } catch (err) {
      // A lock we fail to release expires on its own. Failing the sweep over it
      // would be worse than waiting out the TTL.
      logger.debug('keeper:orphan:release_failed', {
        duelId: duelId.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
