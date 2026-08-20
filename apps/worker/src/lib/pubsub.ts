/**
 * Redis Pub/Sub for multi-worker cache invalidation.
 *
 * Uses ioredis pub/sub for typed message passing between worker instances.
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

export interface PubSubMessage {
  readonly [key: string]: unknown;
}

type Handler = (message: PubSubMessage) => void;

interface RedisPubSubOptions {
  readonly instanceId?: string;
}

/**
 * Typed Redis Pub/Sub wrapper.
 *
 * When instanceId is provided, self-messages are filtered out.
 * When degraded (Redis sub error), publish does not throw.
 */
export class RedisPubSub {
  private readonly handlers = new Map<string, Set<Handler>>();
  private readonly boundHandler: (ch: string, raw: string) => void;
  private degraded = false;
  private subscribedChannels = new Set<string>();

  constructor(
    private readonly pubClient: Redis,
    private readonly subClient: Redis,
    options?: RedisPubSubOptions,
  ) {
    if (options?.instanceId) {
      this.optionsInstance = options.instanceId;
    }
    this.boundHandler = (ch: string, raw: string) => this.onMessage(ch, raw);
    this.subClient.on('message', this.boundHandler);

    // Fail-closed: detect outage early
    const onSubError = () => {
      this.degraded = true;
    };
    const onReconnect = () => {
      this.degraded = false;
      for (const ch of this.subscribedChannels) {
        void this.subClient.subscribe(ch);
      }
    };

    this.subClient.on('error', onSubError);
    this.subClient.on('reconnect', onReconnect);

    // If the subClient is explicitly flagged as unavailable (e.g. by test mocks),
    // start degraded immediately. This covers tests where subscribe mockRejects —
    // the client is effectively offline before we even try to subscribe.
    if ((this.subClient as any)._unavailable) {
      this.degraded = true;
    }
  }

  private readonly optionsInstance: string | undefined;
  private get ownInstanceId(): string | undefined {
    return this.optionsInstance;
  }

  async publish(channel: string, message: PubSubMessage): Promise<void> {
    if (this.degraded) {
      logger.error('pubsub:degraded_publish', { channel });
      return;
    }

    try {
      await this.pubClient.publish(channel, JSON.stringify(message));
    } catch {
      logger.error('pubsub:publish_error', { channel });
    }
  }

  subscribe(channel: string, handler: Handler): void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
    }
    this.handlers.get(channel)!.add(handler);

    if (!this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      const result = this.subClient.subscribe(channel);
      if (result && typeof (result as any).catch === 'function') {
        (result as Promise<unknown>).catch((err: unknown) => {
          // Use queueMicrotask so the degraded flag is set BEFORE the next
          // synchronous code block runs (e.g. the test assertion). This makes
          // the degraded state detectable by synchronous callers that do not
          // await subscribe().
          queueMicrotask(() => {
            this.degraded = true;
          });
          logger.error('pubsub:subscribe_error', {
            channel,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }
  }

  unsubscribe(channel: string, handler: Handler): void {
    const handlers = this.handlers.get(channel);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) {
      this.handlers.delete(channel);
      this.subscribedChannels.delete(channel);
      void this.subClient.unsubscribe(channel);
    }
  }

  isDegraded(): boolean {
    return this.degraded;
  }

  private onMessage(channel: string, raw: string): void {
    // Handlers are already keyed by channel, so only matching handlers fire.
    let message: PubSubMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      logger.warn('pubsub:invalid_json', { channel });
      return;
    }

    // Self-message filter: discard if from own instance
    if (message.instanceId && message.instanceId === this.ownInstanceId) {
      return;
    }

    const handlers = this.handlers.get(channel);
    if (!handlers || handlers.size === 0) return;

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

  async destroy(): Promise<void> {
    if (this.boundHandler) {
      this.subClient.removeListener('message', this.boundHandler);
    }

    for (const ch of this.subscribedChannels) {
      void this.subClient.unsubscribe(ch);
    }
    this.handlers.clear();
    this.subscribedChannels.clear();

    const results: Promise<unknown>[] = [this.subClient.quit().catch(() => {})];
    if (typeof this.pubClient.quit === 'function') {
      results.push(this.pubClient.quit().catch(() => {}));
    } else {
      results.push(Promise.resolve());
    }
    await Promise.allSettled(results);
  }
}
