/**
 * Singleton Redis client for the worker process.
 *
 * Uses `lazyConnect: true` — constructor never throws, connect is deferred.
 * Uses `enableAutoPipelining: true` — commands issued in the same tick are batched.
 * Provides a separate subscriber client for pub/sub (ioredis limitation:
 * a client in subscribe mode cannot issue regular commands).
 */
import { Redis } from 'ioredis';
import { logger } from '../logger.js';

let client: Redis | null = null;
let subscriber: Redis | null = null;

export interface RedisConfig {
  readonly url: string;
  /** Max retries on connection failure before giving up. Default: 10 */
  readonly maxRetriesPerRequest?: number;
}

/**
 * Create and return the singleton Redis client.
 * Calling this multiple times returns the same instance.
 */
export function getRedisClient(config: RedisConfig): Redis {
  if (client) return client;

  client = new Redis(config.url, {
    // family: 0 = dual-stack DNS resolution (prefers IPv6, falls back to IPv4).
    // MANDATORY on Railway: its internal service network is IPv6-only and
    // ioredis defaults to family: 4 which silently fails to connect with
    // "ECONNREFUSED 0.0.0.0:6379" or "getaddrinfo ENOTFOUND" depending on
    // platform. Q2 2026 railway-general-knowledge skill captured this gotcha.
    family: 0,
    lazyConnect: true,
    enableAutoPipelining: true,
    commandTimeout: 3_000,
    blockingTimeout: 30_000,
    maxRetriesPerRequest: config.maxRetriesPerRequest ?? 3,
    retryStrategy(times: number) {
      if (times > 10) {
        logger.error('redis:connection_exhausted', { attempts: times });
        return null; // stop retrying
      }
      const delay = Math.min(times * 200, 5_000);
      logger.warn('redis:reconnecting', { attempt: times, delayMs: delay });
      return delay;
    },
    reconnectOnError(err: Error) {
      // Reconnect on READONLY errors (failover scenario)
      return err.message.includes('READONLY');
    },
  });

  client.on('error', (err) => {
    // The message is redacted upstream when it carries the connection URL, which is
    // exactly when you need it most. Code and name survive redaction and are enough
    // to tell an auth failure (WRONGPASS/NOAUTH) from a network one (ECONNRESET).
    // `message` is on the global redact list because a SIWE payload is sometimes
    // called that. A connection error is not a secret, and burying its reason turns
    // a five-minute fix into an afternoon of guessing: log it under a key that no
    // redaction rule claims.
    const e = err as NodeJS.ErrnoException;
    logger.error('redis:error', { reason: err.message, code: e.code ?? null, name: err.name });
  });

  client.on('connect', () => {
    logger.info('redis:connected', {});
  });

  client.on('close', () => {
    logger.warn('redis:disconnected', {});
  });

  return client;
}

/**
 * Get a dedicated subscriber client for pub/sub.
 * Must NOT be used for regular commands.
 */
export function getRedisSubscriber(config: RedisConfig): Redis {
  if (subscriber) return subscriber;

  subscriber = new Redis(config.url, {
    // family: 0 dual-stack — see comment in getRedisClient. Required for
    // Railway IPv6-only internal network connectivity.
    family: 0,
    lazyConnect: true,
    enableAutoPipelining: false, // not applicable in subscribe mode
    commandTimeout: 3_000,
    blockingTimeout: 30_000,
    maxRetriesPerRequest: config.maxRetriesPerRequest ?? 3,
    retryStrategy(times: number) {
      if (times > 10) return null;
      return Math.min(times * 200, 5_000);
    },
  });

  subscriber.on('error', (err) => {
    logger.error('redis:subscriber:error', { message: err.message });
  });

  return subscriber;
}

/** Health check — returns true if Redis responds to PING. */
export async function redisHealthCheck(): Promise<boolean> {
  if (!client) return false;
  try {
    const result = await client.ping();
    return result === 'PONG';
  } catch (err) {
    logger.warn('redis:health_check_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/** Graceful disconnect of both clients. */
export async function disconnectRedis(): Promise<void> {
  const tasks: Promise<void>[] = [];
  if (subscriber) {
    tasks.push(
      subscriber.quit().then(() => {
        subscriber = null;
      }),
    );
  }
  if (client) {
    tasks.push(
      client.quit().then(() => {
        client = null;
      }),
    );
  }
  await Promise.allSettled(tasks);
  logger.info('redis:disconnected_gracefully', {});
}
