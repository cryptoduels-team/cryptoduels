/**
 * Shared harness for the wire tier (`*.wire.test.ts`).
 *
 * The wire tier runs against a real Redis on DB 15 — Memurai locally
 * (`pnpm wire:redis start`), the service container in CI. Tests that only need
 * Redis *semantics* (INCR/EXPIRE atomics, Lua, sorted sets, pub/sub) belong
 * here; a hand-written fake cannot reproduce them, and a fake that drifts from
 * the server is how a doubled key prefix and a missing EXPIRE shipped before.
 *
 * Every file gets a fresh client and a clean database, and the suite skips as a
 * whole when Redis is not reachable — CI refuses a skipped run separately
 * (`scripts/assert-wire-tier-ran.mjs`), so a skip here can never be mistaken for
 * green.
 */
import { Redis } from 'ioredis';
import { afterEach, beforeEach } from 'vitest';

export const WIRE_REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';

/** Dedicated database: the wire tier owns it and flushes it between tests. */
export const WIRE_REDIS_DB = 15;

/** True when a Redis answers at WIRE_REDIS_URL. Probed once per test file. */
export async function probeWireRedis(url: string = WIRE_REDIS_URL): Promise<boolean> {
  const probe = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 500,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  probe.on('error', () => {});
  try {
    await probe.connect();
    await probe.ping();
    return true;
  } catch {
    return false;
  } finally {
    probe.disconnect();
  }
}

/**
 * Gives a test file a fresh client on a clean DB 15 and tears it down after each
 * test. Call inside the `describe`; the returned getter is the client for the
 * current test.
 */
export function useWireRedis(options: { preserveData?: boolean } = {}): () => Redis {
  let client: Redis | undefined;

  beforeEach(async () => {
    client = new Redis(WIRE_REDIS_URL, { db: WIRE_REDIS_DB });
    client.on('error', () => {});
    await client.ping();
    if (!options.preserveData) await client.flushdb();
  });

  afterEach(async () => {
    if (!client) return;
    const active = client;
    client = undefined;
    await active.quit().catch(() => active.disconnect());
  });

  return () => {
    if (!client) throw new Error('wire Redis client used outside a test');
    return client;
  };
}
