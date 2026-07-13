import { logger } from '../logger.js';

export interface TickQueue {
  readonly gameType: number;
  readonly tierUsdc: number;
  expireStale(gameType: number, tierUsdc: number): Promise<void>;
  tryMatch(gameType: number, tierUsdc: number): Promise<unknown>;
  updateStats(gameType: number, tierUsdc: number): Promise<void>;
}

export interface MatchmakingTickOptions {
  readonly queues: TickQueue[];
  readonly intervalMs?: number;
}

export function createMatchmakingTick({ queues, intervalMs = 500 }: MatchmakingTickOptions) {
  let timer: ReturnType<typeof setInterval> | null = null;

  const tick = async () => {
    for (const queue of queues) {
      try {
        await queue.expireStale(queue.gameType, queue.tierUsdc);
        await queue.tryMatch(queue.gameType, queue.tierUsdc);
        await queue.updateStats(queue.gameType, queue.tierUsdc);
      } catch (err) {
        logger.error('matchmaking:tick_error', {
          gameType: queue.gameType,
          tierUsdc: queue.tierUsdc,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => { void tick(); }, intervalMs);
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
