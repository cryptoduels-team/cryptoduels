/**
 * Redis lifecycle for the worker boot: connect, fall back, then hold the contract.
 *
 * Extracted from `bootstrap.ts` (which had grown past the 400-line cap before this
 * guard existed). The two decisions a reader needs in one place:
 *
 * 1. A failed handshake degrades to the in-memory backend instead of killing the boot.
 * 2. A version or durability violation does the opposite — it stops production.
 *
 * Those are opposite answers to "Redis is not what we expected", so keeping them
 * adjacent is the point of this module.
 */

import type { Redis } from 'ioredis';

import { logger } from '../logger.js';
import { getRedisClient } from './redis.js';
import {
  checkRedisContract,
  type RedisContractViolation,
  readRedisContractFacts,
} from './redis-contract.js';

export interface RedisBootConfig {
  readonly redisUrl: string;
  readonly nodeEnv: string;
}

/**
 * Returns the connected client, or null when Redis is disabled or unreachable.
 *
 * @throws in production when the server breaks the documented contract.
 */
export async function connectRedis(config: RedisBootConfig): Promise<Redis | null> {
  if (config.redisUrl.length === 0) {
    logger.info('redis:disabled', { reason: 'REDIS_URL not set' });
    return null;
  }

  const client = getRedisClient({ url: config.redisUrl });
  try {
    await client.connect();
    logger.info('redis:ready', { url: config.redisUrl.replace(/\/\/.*@/, '//<redacted>@') });
  } catch (err) {
    // Fail closed to the in-memory backend: a Redis client that cannot establish a
    // TCP handshake silently drops every command — nonce anti-replay and queues
    // would break without any signal. Never treat "lazyConnect resolved" as
    // "Redis operational".
    logger.error('redis:connect_failed_fallback_inmemory', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  await enforceContract(client, config.nodeEnv);
  return client;
}

/**
 * Compares the live server with `docs/product/REDIS-KEYSPACE.md`.
 *
 * Runs after the connection settled and outside the connect try/catch on purpose: the
 * wrong durability must stop the boot, not degrade to the in-memory backend. Running
 * silently with it is exactly what went unnoticed for months (redis 8.2, no AOF,
 * documented as 8.10.2 with automatic updates shipping the fix).
 */
async function enforceContract(client: Redis, nodeEnv: string): Promise<void> {
  let violations: RedisContractViolation[] = [];
  let probed = false;
  try {
    violations = checkRedisContract(await readRedisContractFacts(client));
    probed = true;
  } catch (err) {
    // A probe that cannot run must not be the thing that takes the worker down.
    logger.warn('redis:contract_probe_failed', {
      action: 'redis_contract',
      error: err instanceof Error ? err.message : String(err),
    });
  }

  if (violations.length > 0) {
    const detail = violations.map((violation) => violation.message).join('; ');
    logger.error('redis:contract_violated', {
      action: 'redis_contract',
      codes: violations.map((violation) => violation.code).join(','),
      detail,
    });
    if (nodeEnv === 'production') throw new Error(`Redis contract violated: ${detail}`);
    return;
  }

  // Only claim OK when the probe actually ran: an empty list means "verified clean" or
  // "nothing was verified", and conflating those two is the defect this guard exists
  // to prevent.
  if (probed) logger.info('redis:contract_ok', { action: 'redis_contract' });
}
