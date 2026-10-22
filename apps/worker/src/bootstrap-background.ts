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
import type { DuelStateManager } from './duels/state.js';
import type { IMatchmakingQueue } from './infra/interfaces.js';
import { logger } from './logger.js';
import type { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import {
  createPendingMatchSweeper,
  PENDING_SWEEP_INTERVAL_MS,
} from './matchmaking/pending-sweeper.js';
import { expireStaleQueueEntries } from './matchmaking/queue-timeout.js';
import { PLAYER_KEY_TTL_SECONDS } from './matchmaking/redis-queue-keys.js';
import { requeueAtScore } from './matchmaking/requeue-at-score.js';
import { createMatchmakingTick, type TickQueue, type TickRedis } from './matchmaking/tick.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import type { SessionManager } from './ws/sessions.js';

export interface BackgroundServiceHandles {
  duelReaper: DuelReaper;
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
    const tickQueues: TickQueue[] = TIERS.flatMap((tier) =>
      allGames.map((gameType) => ({
        gameType,
        tierUsdc: tier.id,
        expireStale: (gt: number, ti: number) =>
          expireStaleQueueEntries(deps.redis as Redis, gt as GameType, ti),
        tryMatch: (gt: number, ti: number) => deps.matchmaking.tryMatch(ti, gt as GameType),
        updateStats: async (_gt: number, _ti: number) => {
          // no-op: queue stats are pushed by StatsBroadcaster (bootstrap) — the tick loop does not need per-tick stats
        },
      })),
    );
    matchmakingTick = createMatchmakingTick({
      queues: tickQueues,
      redis: deps.redis as unknown as TickRedis,
      sessions: deps.sessions,
    });
    matchmakingTick.start();

    const sweepPending = createPendingMatchSweeper({
      redis: deps.redis as Redis,
      requeueAtScore: async ({ address, tierId, gameType, score }) => {
        await requeueAtScore(deps.redis as Redis, {
          address,
          tierId,
          gameType,
          score,
          playerKeyTtlSeconds: PLAYER_KEY_TTL_SECONDS,
        });
      },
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
  );
  duelReaper.start();

  const balanceMonitor = new OperatorBalanceMonitor(
    deps.publicClient,
    deps.operatorAddress,
    (newTier, prevTier) => {
      if (newTier === 'EMERGENCY') deps.pauseController.pause('OPERATOR_BALANCE_EMERGENCY');
      else if (prevTier === 'EMERGENCY') deps.pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
    },
  );
  balanceMonitor.start();

  const stopPendingSweep = (): void => {
    if (pendingSweepInterval !== null) {
      clearInterval(pendingSweepInterval);
      pendingSweepInterval = null;
    }
  };

  return { duelReaper, matchmakingTick, balanceMonitor, stopPendingSweep };
}
