/**
 * Redis Pub/Sub helper for multi-instance cache invalidation.
 *
 * When the worker runs multiple instances (e.g., Railway replicas),
 * a cache update on instance A must invalidate caches on instances B, C, etc.
 * This module wraps ioredis pub/sub to provide typed message passing.
 *
 * @see .opencode/skills/caching-strategies/SKILL.md §Redis Pub/Sub broadcast
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

export interface PubSubMessage {
  readonly [key: string]: unknown;
}

type Handler = (message: PubSubMessage) => void;

/**
 * Typed Redis Pub/Sub wrapper.
 *
 * Uses the dedicated subscriber client (cannot issue regular commands)
 * and the regular client for publishing.
 */
export class RedisPubSub {
  private handlers = new Map<string, Set<Handler>>();
  private boundHandler: ((channel: string, message: string) => void) | null = null;

  constructor(
    private readonly pubClient: Redis,
    private readonly subClient: Redis,
  ) {}

  /**
   * Publish a typed message to a channel.
   */
  async publish(channel: string, message: PubSubMessage): Promise<void> {
    await this.pubClient.publish(channel, JSON.stringify(message));
  }

  /**
   * Subscribe to a channel and invoke handler on each message.
   */
  subscribe(channel: string, handler: Handler): void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
      // First handler for this channel — subscribe at Redis level
      this.subClient.subscribe(channel);
    }
    this.handlers.get(channel)!.add(handler);

    // Attach the message listener once (idempotent)
    if (!this.boundHandler) {
      this.boundHandler = (ch: string, raw: string) => this.onMessage(ch, raw);
      this.subClient.on('message', this.boundHandler);
    }
  }

  /**
   * Unsubscribe a handler from a channel.
   */
  unsubscribe(channel: string, handler: Handler): void {
    const handlers = this.handlers.get(channel);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) {
      this.handlers.delete(channel);
      this.subClient.unsubscribe(channel);
    }
  }

  private onMessage(channel: string, raw: string): void {
    const handlers = this.handlers.get(channel);
    if (!handlers || handlers.size === 0) return;

    let message: PubSubMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      logger.warn('pubsub:invalid_json', { channel });
      return;
    }

    for (const handler of handlers) {
      try {
        handler(message);
      } catch (err) {
        logger.error('pubsub:handler_error', {
          channel,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /**
   * Clean up all subscriptions and disconnect.
   */
  async destroy(): Promise<void> {
    if (this.boundHandler) {
      this.subClient.removeListener('message', this.boundHandler);
      this.boundHandler = null;
    }
    this.handlers.clear();
    await Promise.allSettled([
      this.subClient.quit(),
      this.pubClient.quit(),
    ]);
  }
}
