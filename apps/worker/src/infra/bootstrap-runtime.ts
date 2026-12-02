/**
 * Shared worker infrastructure: the pieces every subsystem hangs off.
 *
 * Extracted from `bootstrap.ts`, which had grown past the 400-line cap. What lives here
 * is one decision repeated: each dependency picks its Redis-backed implementation when a
 * client exists and its in-memory twin when it does not. Keeping them together is what
 * makes "what changed when Redis is absent" a single readable table instead of six
 * scattered ternaries.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { FencingToken } from '../concurrency/fencing-token.js';
import { logger } from '../logger.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { RedisMatchmakingQueue } from '../matchmaking/redis-queue.js';
import { CompensationMonitor } from '../monitoring/compensation-monitor.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { VolumeCap } from '../operator/volume-cap.js';
import { RedisRatingStore } from '../rating/rating-engine.js';
import { startDlqMonitor } from '../ws/saga/dlq.js';
import { RedisCheckpointStore } from './checkpoint-store.js';
import { TypedEventBus } from './event-bus.js';
import type { ICheckpointStore, IMatchmakingQueue } from './interfaces.js';
import { InMemoryCheckpointStore } from './interfaces.js';
import { PlayerMutex } from './player-mutex.js';

export interface WorkerRuntime {
  readonly fencingToken: FencingToken | undefined;
  readonly bus: TypedEventBus;
  readonly checkpointStore: ICheckpointStore;
  readonly matchmaking: IMatchmakingQueue;
  readonly ratingStore: RedisRatingStore | undefined;
  readonly playerMutex: PlayerMutex | null;
  readonly compensationMonitor: CompensationMonitor;
  readonly stopDlqMonitor: (() => void) | undefined;
}

/**
 * Builds every Redis-optional dependency and arms the operator spend cap.
 *
 * `NonceQueue` is created before Redis exists, so the cap cannot be injected at
 * construction time — this is the first moment it can be.
 */
export function createWorkerRuntime(deps: {
  readonly redis: Redis | null;
  readonly nonceQueue: NonceQueue;
  /** Constitution #8 sweep offer gate — injected from validated bot config. */
  readonly botOffer?: (address: string, tier: number, gameType: GameType | undefined) => void;
}): WorkerRuntime {
  const { redis, nonceQueue, botOffer } = deps;

  if (redis) {
    const volumeCap = new VolumeCap(redis);
    nonceQueue.setVolumeCap(volumeCap);
    // Same reason as the cap: the queue predates the client. Without the
    // handle its in-flight store is dark and post-crash recovery sweeps nothing.
    nonceQueue.attachRedis(redis);
    logger.info('nonce:volume_cap_armed', { maxPerHour: volumeCap.getConfig().maxPerHour });
  }

  const bus = new TypedEventBus();
  const compensationMonitor = new CompensationMonitor(bus);
  compensationMonitor.start();

  const stopDlqMonitor = redis ? startDlqMonitor(redis) : undefined;

  const checkpointStore: ICheckpointStore = redis
    ? new RedisCheckpointStore(redis)
    : new InMemoryCheckpointStore();

  const ratingStore = redis ? new RedisRatingStore(redis) : undefined;
  const matchmaking: IMatchmakingQueue = redis
    ? new RedisMatchmakingQueue(redis, {
        // ELO engine (odd/tasks/elo-rating-engine.md): the join-time rating
        // read feeds the dynamic pairing window. Best-effort by contract: a
        // failing read falls back to 1500. ratingStore is defined whenever
        // redis is (same ternary guard).
        ratingSource: ratingStore?.ratingSource,
        botOffer,
      })
    : new MatchmakingQueue();

  logger.info('worker:infra', {
    redis: redis !== null,
    matchmaking: redis ? 'redis' : 'in-memory',
    checkpoint: redis ? 'redis' : 'in-memory',
    mutex: redis ? 'redis' : 'none',
  });

  return {
    fencingToken: redis ? new FencingToken(redis) : undefined,
    bus,
    checkpointStore,
    matchmaking,
    ratingStore,
    playerMutex: redis ? new PlayerMutex(redis) : null,
    compensationMonitor,
    stopDlqMonitor,
  };
}
