import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { logger } from '../logger.js';
import { checkCongestion } from './congestion.js';
import { QUEUE_KEY } from './redis-queue-keys.js';

export interface TickQueue {
  readonly gameType: number;
  readonly tierUsdc: number;
  readonly maxWaitMs?: number;
  expireStale(gameType: number, tierUsdc: number): Promise<void>;
  tryMatch(gameType: number, tierUsdc: number): Promise<unknown>;
  updateStats(gameType: number, tierUsdc: number): Promise<void>;
}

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

export const TICK_INTERVAL = 500;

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

  const tick = async () => {
    for (const queue of queues) {
      try {
        await queue.expireStale(queue.gameType, queue.tierUsdc);

        // Fail-closed: skip matchmaking when Redis pub/sub is down
        if (pubsubDegraded?.() === true) {
          logger.warn('matchmaking:tick_skip_degraded', {
            gameType: queue.gameType,
            tierUsdc: queue.tierUsdc,
          });
          continue;
        }

        await queue.tryMatch(queue.gameType, queue.tierUsdc);

        await queue.updateStats(queue.gameType, queue.tierUsdc);

        // Congestion alert — 80 % SLO breach on the current queue
        const key = QUEUE_KEY(queue.tierUsdc, queue.gameType as GameType | undefined);
        checkCongestion(key, queue.maxWaitMs ?? 0, queue.tierUsdc);
      } catch (err) {
        logger.error('matchmaking:tick_error', {
          gameType: queue.gameType,
          tierUsdc: queue.tierUsdc,
          error: err instanceof Error ? err.message : String(err),
          cause: err instanceof Error && err.cause ? String(err.cause) : undefined,
        });
      }
    }
  };

  const heartbeat = async () => {
    if (!redis || !sessions) return;
    for (const q of queues) {
      const key = QUEUE_KEY(q.tierUsdc, q.gameType as GameType | undefined);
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
