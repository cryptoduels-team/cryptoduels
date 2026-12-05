/**
 * Background services for the worker bootstrap: matchmaking tick loop, duel
 * reaper and operator balance monitor. Extracted from bootstrap.ts so the
 * composition root stays under the 400-line convention.
 */
import { TIERS } from '@cryptoduels/shared/constants/tiers';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { Config } from './config.js';
import type { DuelCreator } from './duels/creator.js';
import { DuelReaper } from './duels/duel-reaper.js';
import { attemptExpire } from './duels/duel-reaper-attempts.js';
import { OrphanDuelKeeper } from './duels/orphan-duel-keeper.js';
import type { DuelStateManager } from './duels/state.js';
import type { IMatchmakingQueue } from './infra/interfaces.js';
import { logger } from './logger.js';
import type { CollusionDetector } from './matchmaking/collusion-detector.js';
import {
  COLLUSION_REPORT_INTERVAL_MS,
  startCollusionReporting,
} from './matchmaking/collusion-report.js';
import type { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import {
  createPendingMatchSweeper,
  PENDING_SWEEP_INTERVAL_MS,
} from './matchmaking/pending-sweeper.js';

import { PLAYER_KEY_TTL_SECONDS } from './matchmaking/redis-queue-keys.js';
import {
  createMatchmakingTick,
  TICK_INSTANT_SENTINEL,
  type TickQueue,
  type TickRedis,
} from './matchmaking/tick.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import type { NonceQueue } from './operator/nonce-queue.js';
import type { SessionManager } from './ws/sessions.js';

export interface BackgroundServiceHandles {
  duelReaper: DuelReaper;
  /** P-BX collusion review feed (T1/ADR-0043); always present, fail-open. */
  collusionReporter: { stop(): void };
  /** Expires duels the reaper never observed; null when disabled. */
  orphanKeeper: OrphanDuelKeeper | null;
  matchmakingTick: { start(): void; stop(): void } | null;
  /** Stops the abandoned-pairing sweeper; safe to call when it never started. */
  stopPendingSweep: () => void;
  balanceMonitor: OperatorBalanceMonitor;
}

export interface BackgroundServicesDeps {
  redis: Redis | undefined;
  matchmaking: IMatchmakingQueue;
  sessions: SessionManager;
  duelState: DuelStateManager;
  duelCreator: DuelCreator;
  /** Serializes operator-EOA nonces for the orphan keeper's expireDuel sends. */
  nonceQueue: NonceQueue;
  publicClient: ConstructorParameters<typeof DuelReaper>[4];
  operatorAddress: `0x${string}`;
  pauseController: MatchmakingPauseController;
  config: Config;
}

/** Start the long-lived background services and return their stop handles. */
export function startBackgroundServices(deps: BackgroundServicesDeps): BackgroundServiceHandles {
  // Matchmaking tick (heartbeat + position push) — Redis mode only.
  let matchmakingTick: { start(): void; stop(): void } | null = null;
  let pendingSweepInterval: ReturnType<typeof setInterval> | null = null;
  if (deps.redis) {
    const allGames: number[] = [...INSTANT_GAME_TYPES, ...SKILL_GAME_TYPES];
    const tickQueues: TickQueue[] = TIERS.flatMap((tier) => [
      ...allGames.map((gameType) => ({
        gameType,
        tierUsdc: tier.id,
        tryMatch: (gt: number, ti: number) => deps.matchmaking.tryMatch(ti, gt as GameType),
        updateStats: async (_gt: number, _ti: number) => {
          // no-op: queue stats are pushed by StatsBroadcaster (bootstrap) — the tick loop does not need per-tick stats
        },
      })),
      // Senior-gate B1 fix (enterprise-review #1752): the instant bucket
      // (gameType undefined, the instant queue suffix) was never ticked and
      // never swept - a stranded human there had no exit. Sweep-only beat:
      // tryMatch(undefined) evicts expired entries via the sweep notifier.
      {
        gameType: TICK_INSTANT_SENTINEL,
        tierUsdc: tier.id,
        tryMatch: (_gt: number, ti: number) => deps.matchmaking.tryMatch(ti, undefined),
        updateStats: async () => undefined,
      },
    ]);
    matchmakingTick = createMatchmakingTick({
      queues: tickQueues,
      // ioredis zrange has unrelated overloads, so a direct cast does not typecheck.
      redis: deps.redis as unknown as TickRedis,
      sessions: deps.sessions,
    });
    matchmakingTick.start();

    const sweepPending = createPendingMatchSweeper({
      redis: deps.redis as Redis,
      playerKeyTtlSeconds: PLAYER_KEY_TTL_SECONDS,
    });

    // Pending-match sweeper: the pairing marks both players in-duel and writes a
    // proposal. If nobody signs it, this is the only way back to the queue. It
    // runs on the same interval budget as the tick because it is the same loop's
    // responsibility.
    pendingSweepInterval = setInterval(() => {
      void sweepPending().catch((err: unknown) => {
        logger.error('pairing:sweep_interval_failed', { err });
      });
    }, PENDING_SWEEP_INTERVAL_MS);
    pendingSweepInterval.unref?.();
  }

  const duelReaper = new DuelReaper(
    deps.duelState,
    deps.duelCreator,
    deps.matchmaking,
    deps.sessions,
    deps.publicClient,
    deps.config,
    undefined,
    deps.nonceQueue,
  );
  duelReaper.start();

  // The reaper only sees duels whose events this worker observed. This sweeps the
  // chain for the ones it did not — a duel created while the worker was down, or
  // before it pointed at this vault — so a player's money is not left waiting for
  // a human. The standalone keeper service (ADR-0042: own key, own nonce path)
  // is the primary sweeper; this in-worker copy is the rollback and shares the
  // operator wallet — enabled until the keeper is documented healthy (ADR-0042 §3).
  const orphanKeeper = deps.config.orphanKeeperEnabled
    ? new OrphanDuelKeeper({
        publicClient: deps.publicClient,
        duelState: deps.duelState,
        redis: deps.redis ?? null,
        // Inside the worker the reaper's own path is reused, so the in-memory
        // duel state is cleaned up the same way it is everywhere else.
        expire: (duel) =>
          attemptExpire(
            {
              creator: deps.duelCreator,
              publicClient: deps.publicClient,
              duelState: deps.duelState,
              matchmaking: deps.matchmaking,
              sessions: deps.sessions,
              vaultAddress: deps.config.vaultAddress,
              nonceQueue: deps.nonceQueue,
            },
            duel,
            duel.duelId.toString(),
            Date.now(),
          ),
        config: deps.config,
      })
    : null;
  orphanKeeper?.start();

  const balanceMonitor = new OperatorBalanceMonitor(
    deps.publicClient,
    deps.operatorAddress,
    (newTier, prevTier) => {
      if (newTier === 'EMERGENCY') deps.pauseController.pause('OPERATOR_BALANCE_EMERGENCY');
      else if (prevTier === 'EMERGENCY') deps.pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
    },
  );
  balanceMonitor.start();

  // P-BX collusion review feed (T1/ADR-0043): periodic collusion:report with
  // the top repeated pairs — evidence for the human review ladder
  // (docs/runbooks/collusion-review.md). Fail-open: a detector error degrades
  // to a warn log, never a worker failure. Reads the detector owned by the
  // queue the runtime actually paired with, so reports mirror reality.
  const collusionReporter = startCollusionReporting(
    { detector: (deps.matchmaking as unknown as { collusion: CollusionDetector }).collusion },
    COLLUSION_REPORT_INTERVAL_MS,
  );

  const stopPendingSweep = (): void => {
    if (pendingSweepInterval !== null) {
      clearInterval(pendingSweepInterval);
      pendingSweepInterval = null;
    }
  };

  return {
    duelReaper,
    collusionReporter,
    orphanKeeper,
    matchmakingTick,
    balanceMonitor,
    stopPendingSweep,
  };
}
