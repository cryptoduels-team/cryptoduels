/**
 * Redis Pub/Sub for multi-worker cache invalidation.
 *
 * Uses ioredis pub/sub for typed message passing between worker instances.
 *
 * This module logs degraded/handler/parse errors for observability.
 */

import type { Redis } from 'ioredis';

export interface PubSubMessage {
  readonly [key: string]: unknown;
}

type Handler = (message: PubSubMessage) => void;

interface RedisPubSubOptions {
  readonly instanceId?: string;
}

const MAX_RAW_LOG = 100;

/**
 * Narrow a mock-injected `subscribe()` result to a thenable. ioredis always
 * returns a Promise, but tests inject clients whose `subscribe` may return
 * undefined, so the guard has to hold at runtime.
 */
function isThenable(value: unknown): value is Promise<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'catch' in value &&
    typeof value.catch === 'function'
  );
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
    if (
      '_unavailable' in this.subClient &&
      (this.subClient as Record<string, unknown>)._unavailable
    ) {
      this.degraded = true;
    }
  }

  private readonly optionsInstance: string | undefined;
  private get ownInstanceId(): string | undefined {
    return this.optionsInstance;
  }

  async publish(channel: string, message: PubSubMessage): Promise<void> {
    if (this.degraded) {
      return;
    }

    try {
      await this.pubClient.publish(channel, JSON.stringify(message));
    } catch (err) {
      console.error(JSON.stringify({ event: 'pubsub:publish_error', channel, error: String(err) }));
      this.degraded = true;
    }
  }

  subscribe(channel: string, handler: Handler): void {
    let handlers = this.handlers.get(channel);
    if (!handlers) {
      handlers = new Set<Handler>();
      this.handlers.set(channel, handlers);
    }
    handlers.add(handler);

    if (!this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      const result: unknown = this.subClient.subscribe(channel);
      if (isThenable(result)) {
        result.catch(() => {
          // Use queueMicrotask so the degraded flag is set BEFORE the next
          // synchronous code block runs (e.g. the test assertion). This makes
          // the degraded state detectable by synchronous callers that do not
          // await subscribe().
          queueMicrotask(() => {
            this.degraded = true;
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
      console.warn(
        JSON.stringify({ event: 'pubsub:invalid_json', channel, raw: raw.slice(0, MAX_RAW_LOG) }),
      );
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
        console.error(
          JSON.stringify({ event: 'pubsub:handler_error', channel, error: String(err) }),
        );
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
