/**
 * Composition root for the HTTP health server and the matchmaking pause controller.
 *
 * Extracted from bootstrap.ts (over the 400-line cap). The pause controller is created
 * here because the health endpoints read its state, but the caller still owns it: the
 * operator-balance monitor pauses and resumes matchmaking through it.
 */

import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { DuelStateManager } from '../duels/state.js';
import { readRecentActivity } from '../infra/activity-feed.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { metrics } from '../infra/metrics.js';
import { redisHealthCheck } from '../infra/redis.js';
import { MatchmakingPauseController } from '../matchmaking/pause-controller.js';
import type { SessionManager } from '../ws/sessions.js';
import { HealthServer } from './server.js';

export interface HealthSubsystem {
  readonly healthServer: HealthServer;
  readonly pauseController: MatchmakingPauseController;
}

export function bootstrapHealthServer(deps: {
  readonly config: Config;
  readonly publicClient: PublicClient;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly duelState: DuelStateManager;
  readonly redis: Redis | null;
}): HealthSubsystem {
  // Declared BEFORE HealthServer: the health endpoints call these getters and
  // healthServer.listen() awaits, releasing the event loop — a probe arriving
  // before initialization would hit a TDZ ReferenceError.
  const pauseController = new MatchmakingPauseController();
  const healthServer = new HealthServer({
    publicClient: deps.publicClient,
    getOnlineCount: () => deps.sessions.onlineCount,
    getQueueDepth: () => deps.matchmaking.getTotalWaiting(),
    getActiveDuels: () => deps.duelState.getActiveDuels().length,
    // Escrow is summed from the live duels the worker already tracks: reading
    // the Vault would be a chain round-trip per ticker refresh for a number the
    // authoritative in-memory state already knows.
    getEscrowUsdc: () => {
      let total = 0n;
      for (const duel of deps.duelState.getActiveDuels()) total += duel.entryAmount;
      return Number(total / 1_000_000n);
    },
    getAvgResolutionMs: () => {
      const snap = metrics.duelResolutionLatency.toJSON();
      return snap.count > 0 ? snap.mean : null;
    },
    checkRedis: deps.redis ? redisHealthCheck : undefined,
    getRecentActivity: deps.redis ? () => readRecentActivity(deps.redis as Redis) : undefined,
    isMatchmakingPaused: () => pauseController.isPaused(),
    getPauseReason: () => pauseController.getReason(),
  });

  return { healthServer, pauseController };
}
