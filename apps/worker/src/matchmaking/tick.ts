import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import pLimit from 'p-limit';
import { timeOp } from '../infra/telemetry.js';
import { logger } from '../logger.js';
import { proposeCommit } from '../ws/commands/propose-commit.js';
import { checkCongestion } from './congestion.js';
import { QUEUE_KEY } from './redis-queue-keys.js';

export interface TickQueue {
  /** Concrete game type, or NaN for the instant bucket (undefined internally). */
  readonly gameType: number;
  readonly tierUsdc: number;
  readonly maxWaitMs?: number;
  /** Return value is discarded by the tick; `unknown` keeps this port decoupled from MatchResult. */
  tryMatch(gameType: number | undefined, tierUsdc: number): Promise<unknown>;
  updateStats(gameType: number | undefined, tierUsdc: number): Promise<void>;
} /** Stub sentinels live in bootstrap-background (NaN encodes the undefined bucket). */

/** The instant bucket's sentinel gameType in a TickQueue (NaN encodes undefined). */
export const TICK_INSTANT_SENTINEL = Number.NaN;

export interface TickRedis {
  readonly zcard: (key: string) => Promise<number>;
  readonly zrange: (key: string, start: number, end: number) => Promise<string[]>;
}

export interface MatchmakingTickOptions {
  readonly queues: TickQueue[];
  readonly intervalMs?: number;
  readonly redis?: TickRedis;
  readonly sessions?: {
    notifyPlayer: (address: `0x${string}`, message: ServerMessage) => void;
  };
  readonly pubsubDegraded?: () => boolean;
}

/** How often the tick loop fires (ms). */
export const TICK_INTERVAL = 500;

/** Bounded concurrency for the tick loop — avoids hammering Redis with 36 simultaneous connections while still overlapping the I/O of disjoint queues.  */
export const MAX_TICK_CONCURRENCY = 8;

const HEARTBEAT_INTERVAL_MS = 5000;

export function createMatchmakingTick({
  queues,
  intervalMs = TICK_INTERVAL,
  redis,
  sessions,
  pubsubDegraded,
}: MatchmakingTickOptions) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  // One limiter for the process: a fresh instance per tick allocated a queue and
  // a counter 120 times a minute for no benefit.
  //
  // This is only safe because no queue task can hang: the Redis client is built with
  // `commandTimeout: 3_000` and `maxRetriesPerRequest: 3` (src/infra/redis.ts), so
  // every `tryMatch` settles within a bounded time and returns its slot. A task that
  // never settled would hold one of the 8 slots for the process lifetime. If that
  // client configuration ever loses its timeout, this limiter has to gain one too.
  const limit = pLimit(MAX_TICK_CONCURRENCY);

  const tick = async () => {
    await Promise.all(
      queues.map((queue) =>
        limit(async () => {
          try {
            // Fail-closed: skip matchmaking when Redis pub/sub is down
            if (pubsubDegraded?.() === true) {
              logger.warn('matchmaking:tick_skip_degraded', {
                gameType: queue.gameType,
                tierUsdc: queue.tierUsdc,
              });
              return;
            }

            // Expire-then-match order is preserved inside tryMatch (redis-queue.ts
            // calls expireStaleQueueEntries as its first step, swallowing errors).
            const matched = (await timeOp(
              'matchmaking.try_match',
              // The instant bucket's NaN sentinel becomes undefined here; the
              // queue resolves the concrete game inside tryMatch.
              () =>
                queue.tryMatch(
                  Number.isNaN(queue.gameType) ? undefined : queue.gameType,
                  queue.tierUsdc,
                ),
              { tierId: queue.tierUsdc },
            )) as Parameters<typeof proposeCommit>[0] | null;

            // E2E-defect fix (2026-11-23, Saigon e2e on #1752): the pairing result
            // was discarded here — join-time tryMatch only catches pairs whose
            // window already fits (widen 0); every widen-grown pair matched in the
            // TICK and was silently dropped: mm:matched logged, no commit_required
            // sent (ADR-0026 flow), no duel. State flushed on the next sweep — an
            // invisible pairing. Notify exactly like join-queue does.
            if (matched && sessions) {
              proposeCommit(matched, {
                notifyPlayer: (address, message) => {
                  sessions.notifyPlayer(address, message);
                  return true;
                },
              });
            }

            await queue.updateStats(queue.gameType, queue.tierUsdc);

            // Congestion alert — 80 % SLO breach on the current queue
            const key = QUEUE_KEY(
              queue.tierUsdc,
              Number.isNaN(queue.gameType) ? undefined : (queue.gameType as GameType),
            );
            checkCongestion(key, queue.maxWaitMs ?? 0, queue.tierUsdc);
          } catch (err) {
            logger.error('matchmaking:tick_error', {
              gameType: queue.gameType,
              tierUsdc: queue.tierUsdc,
              error: err instanceof Error ? err.message : String(err),
              cause: err instanceof Error && err.cause ? String(err.cause) : undefined,
            });
          }
        }),
      ),
    );
  };

  const heartbeat = async () => {
    if (!redis || !sessions) return;
    for (const q of queues) {
      const key = QUEUE_KEY(
        q.tierUsdc,
        Number.isNaN(q.gameType) ? undefined : (q.gameType as GameType),
      );
      const depth = await redis.zcard(key);
      if (depth === 0) continue;
      const players = await redis.zrange(key, 0, -1);
      try {
        for (const addr of players) {
          sessions.notifyPlayer(addr as `0x${string}`, {
            type: 'queue:heartbeat' as const,
            payload: { queueDepth: depth },
          });
        }
      } catch (err) {
        logger.error('matchmaking:heartbeat_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void tick();
      }, intervalMs);
      heartbeatTimer = setInterval(() => {
        void heartbeat();
      }, HEARTBEAT_INTERVAL_MS);
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    },
  };
}
