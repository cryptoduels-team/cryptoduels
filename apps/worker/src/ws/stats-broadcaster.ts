/**
 * Matchmaking stats broadcaster — pushes queue stats to waiting players.
 *
 * Sends `matchmaking:stats` messages every BROADCAST_INTERVAL_MS to all
 * players currently in a queue, showing queue depth and estimated wait.
 *
 * Stats are pulled from the matchmaking queue (in-memory or Redis).
 * The broadcaster is event-driven: it schedules updates when the bus
 * emits MatchmakingUpdated events, with debounce to avoid flooding.
 */
import { WebSocket } from 'ws';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';

const BROADCAST_INTERVAL_MS = 5_000; // 5 seconds
const DEBOUNCE_MS = 100; // Debounce rapid queue changes

export class StatsBroadcaster {
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly matchmaking: IMatchmakingQueue,
    private readonly sessions: ISessionManager,
    private readonly bus: TypedEventBus,
  ) {}

  /** Start periodic broadcasting and event-driven updates */
  start(): void {
    // Periodic broadcast
    this.intervalTimer = setInterval(() => {
      void this.broadcastAll();
    }, BROADCAST_INTERVAL_MS);
    this.intervalTimer.unref();

    // Event-driven: debounced update on queue changes
    this.unsubscribe = this.bus.on('MatchmakingUpdated', () => {
      this.debouncedBroadcast();
    });

    logger.info('stats:broadcaster_started', { intervalMs: BROADCAST_INTERVAL_MS });
  }

  /** Stop broadcasting */
  stop(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  /** Debounced broadcast — coalesces rapid queue changes */
  private debouncedBroadcast(): void {
    if (this.debounceTimer) return; // Already scheduled
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.broadcastAll();
    }, DEBOUNCE_MS);
    this.debounceTimer.unref();
  }

  /** Broadcast stats to all connected players */
  private async broadcastAll(): Promise<void> {
    try {
      const totalWaiting = await this.matchmaking.getTotalWaiting();
      if (totalWaiting === 0) return; // No one to notify

      const totalInDuel = await this.matchmaking.getTotalInDuel();
      const online = this.sessions.onlineCount;

      const message = {
        type: 'matchmaking:stats' as const,
        payload: {
          totalWaiting,
          totalInDuel,
          online,
        },
      };

      // Serialize-once broadcast: notifyPlayers JSON.stringify's the payload a
      // single time and fans it out to every OPEN session.
      const openAddresses: `0x${string}`[] = [];
      for (const [address, ws] of this.sessions.entries()) {
        if (ws.readyState === WebSocket.OPEN) openAddresses.push(address);
      }
      if (openAddresses.length > 0) {
        this.sessions.notifyPlayers(openAddresses, message);
      }
    } catch (err) {
      logger.warn('stats:broadcast_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
