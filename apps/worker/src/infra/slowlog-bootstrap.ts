/**
 * Redis slow-command log bootstrap — split out of bootstrap.ts to keep it
 * under the 400-line gate. The datastore's own "slow query log": configured
 * at boot (best effort) and read every interval, emitting one event per new
 * slow command. See infra/redis-slowlog.ts for why a managed Redis may
 * refuse CONFIG and why that must not stop the worker.
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import { configureSlowlog, createSlowlogReporter, resolveSlowlogConfig } from './redis-slowlog.js';

export async function bootstrapSlowlog(
  redis: Redis,
): Promise<ReturnType<typeof createSlowlogReporter> | undefined> {
  const slowlogConfig = resolveSlowlogConfig(process.env);
  const slowlogLog = (payload: Record<string, unknown>): void => {
    const { action, level, ...rest } = payload;
    const name = typeof action === 'string' ? action : 'redis:slowlog';
    if (level === 'warn') logger.warn(name, rest);
    else logger.info(name, rest);
  };
  const slowlogReporter =
    slowlogConfig === undefined
      ? undefined
      : createSlowlogReporter({ redis, config: slowlogConfig, log: slowlogLog });
  if (slowlogConfig !== undefined) {
    await configureSlowlog(redis, slowlogConfig, slowlogLog);
    slowlogReporter?.start();
  }
  return slowlogReporter;
}
