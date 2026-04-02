/**
 * Redis pub/sub coordination for multi-instance worker deployments.
 *
 * When multiple worker instances are running behind Railway's load balancer,
 * a player's WS session may be on instance A while the duel resolves on instance B.
 * Pub/sub bridges this gap: instance B publishes the notification, instance A
 * receives it and delivers to the player's WS connection.
 *
 * Channels:
 *   worker:notify:{address}  — per-player notification channel
 *   worker:broadcast          — broadcast to all instances (e.g., shutdown coordination)
 *
 * Uses a dedicated Redis subscriber connection (ioredis limitation:
 * a client in subscribe mode cannot issue regular commands).
 */
import type { Redis } from 'ioredis';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { ISessionManager } from './interfaces.js';
import { logger } from '../logger.js';

const NOTIFY_PREFIX = 'worker:notify:';
const BROADCAST_CHANNEL = 'worker:broadcast';

export interface PubSubCoordinatorDeps {
  readonly subscriber: Redis;
  readonly publisher: Redis;
  readonly sessions: ISessionManager;
}

export class PubSubCoordinator {
  private readonly subscriber: Redis;
  private readonly publisher: Redis;
  private readonly sessions: ISessionManager;
  private isRunning = false;

  constructor(deps: PubSubCoordinatorDeps) {
    this.subscriber = deps.subscriber;
    this.publisher = deps.publisher;
    this.sessions = deps.sessions;
  }

  /** Start listening for notifications */
  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    // Subscribe to broadcast channel
    await this.subscriber.subscribe(BROADCAST_CHANNEL);

    // Handle incoming messages
    this.subscriber.on('message', (channel: string, message: string) => {
      try {
        if (channel === BROADCAST_CHANNEL) {
          this.handleBroadcast(message);
          return;
        }

        // Per-player notification
        if (channel.startsWith(NOTIFY_PREFIX)) {
          const address = channel.slice(NOTIFY_PREFIX.length) as `0x${string}`;
          const payload = JSON.parse(message) as ServerMessage;
          this.sessions.notifyPlayer(address, payload);
        }
      } catch (err) {
        logger.error('pubsub:message_error', {
          channel,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });

    logger.info('pubsub:started', { channels: [BROADCAST_CHANNEL] });
  }

  /**
   * Subscribe to notifications for a specific player address.
   * Called when a player connects to this instance.
   */
  async subscribePlayer(address: `0x${string}`): Promise<void> {
    if (!this.isRunning) {
      logger.warn('pubsub:subscribe_while_stopped', { address });
      return;
    }
    await this.subscriber.subscribe(`${NOTIFY_PREFIX}${address}`);
  }

  /**
   * Unsubscribe from notifications for a player.
   * Called when a player disconnects from this instance.
   */
  async unsubscribePlayer(address: `0x${string}`): Promise<void> {
    if (!this.isRunning) {
      logger.warn('pubsub:unsubscribe_while_stopped', { address });
      return;
    }
    await this.subscriber.unsubscribe(`${NOTIFY_PREFIX}${address}`);
  }

  /**
   * Publish a notification to a player.
   * If the player is on this instance, it's delivered directly.
   * If on another instance, it goes through Redis pub/sub.
   */
  async notifyPlayer(address: `0x${string}`, payload: ServerMessage): Promise<void> {
    // Try local delivery first
    const delivered = this.sessions.notifyPlayer(address, payload);
    if (delivered) return;

    // Player not on this instance — publish to Redis
    await this.publisher.publish(
      `${NOTIFY_PREFIX}${address}`,
      JSON.stringify(payload),
    );
  }

  /**
   * Publish a broadcast message to all instances.
   */
  async broadcast(payload: ServerMessage): Promise<void> {
    await this.publisher.publish(BROADCAST_CHANNEL, JSON.stringify(payload));
  }

  /** Handle broadcast messages */
  private handleBroadcast(message: string): void {
    try {
      const payload = JSON.parse(message);
      logger.debug('pubsub:broadcast_received', { type: payload.type });
      // Future: handle cross-instance coordination events
    } catch {
      logger.warn('pubsub:invalid_broadcast', { message });
    }
  }

  /** Stop pub/sub coordinator */
  async stop(): Promise<void> {
    if (!this.isRunning) return;
    this.isRunning = false;
    await this.subscriber.unsubscribe();
    logger.info('pubsub:stopped');
  }
}
