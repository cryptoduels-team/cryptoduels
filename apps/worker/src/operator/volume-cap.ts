/**
 * Volume Cap — Redis counter with TTL for operator tx/hour limit.
 *
 * Prevents runaway operator spending if a bug causes tx spam.
 * Key: cryptoduels:operator:createDuel:count (INCR, TTL 3600s).
 *
 * Check BEFORE estimateGas in the tx lifecycle:
 *   queue item → checkAndIncrement() → estimateGas → nonce → send
 *                        │
 *                        └── false → reject + alert
 *
 * Fail-closed: when Redis is unavailable, transactions are REJECTED
 * (not permitted via in-memory fallback). Consistent with ADR 0008
 * "Availability sacrificed for consistency" for fund-safety controls.
 */

import type { Redis } from 'ioredis';
import { withJitter } from '../infra/jitter.js';
import { logger } from '../logger.js';

const COUNTER_KEY = 'cryptoduels:operator:createDuel:count';
const DEFAULT_MAX_PER_HOUR = 100;
const DEFAULT_WARNING_PCT = 80;
const TTL_SECONDS = 3600;

const LUA_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
`;

export interface VolumeCapConfig {
  readonly maxPerHour: number;
  readonly warningPct: number;
}

export type VolumeDecision =
  | { allowed: true; count: number; reason?: undefined }
  | { allowed: true; count: number; reason: 'WARNING' }
  | { allowed: false; count: number; reason: 'CAP_EXCEEDED' };

/**
 * The whole policy, as a pure function of the counter.
 *
 * Split out from the Redis round trip so the boundaries (cap, warning
 * threshold) are testable without a datastore and the wire test only has to
 * prove the counter and TTL behave. `checkAndIncrement` is this function plus
 * one atomic INCR.
 */
export function evaluateVolume(count: number, config: VolumeCapConfig): VolumeDecision {
  if (count > config.maxPerHour) {
    return { allowed: false, count, reason: 'CAP_EXCEEDED' };
  }

  const warningThreshold = Math.floor((config.maxPerHour * config.warningPct) / 100);
  if (count >= warningThreshold) {
    return { allowed: true, count, reason: 'WARNING' };
  }

  return { allowed: true, count };
}

export class VolumeCap {
  private readonly maxPerHour: number;
  private readonly warningPct: number;

  constructor(
    private readonly redis: Redis,
    config?: Partial<VolumeCapConfig>,
  ) {
    this.maxPerHour = config?.maxPerHour ?? DEFAULT_MAX_PER_HOUR;
    this.warningPct = config?.warningPct ?? DEFAULT_WARNING_PCT;
  }

  /**
   * Check if a createDuel transaction is allowed and increment the counter.
   * Returns { allowed: true, count } or { allowed: false, count, reason }.
   *
   * Fail-closed: Redis failure → reject with DEGRADED reason (funds at risk).
   */
  async checkAndIncrement(): Promise<
    | { allowed: true; count: number }
    | { allowed: true; count: number; reason: 'WARNING' }
    | { allowed: false; count: number; reason: 'CAP_EXCEEDED' }
    | { allowed: false; count: number; reason: 'DEGRADED' }
  > {
    let count: number;

    try {
      count = (await this.redis.eval(
        LUA_SCRIPT,
        1,
        COUNTER_KEY,
        withJitter(TTL_SECONDS),
      )) as number;
    } catch (err) {
      // Fail-closed: Redis down = volume cap unavailable = reject transaction.
      // ADR 0008: consistency over availability when funds are at risk.
      logger.error('volume_cap:redis_eval_failed', { error: String(err) });
      return { allowed: false, count: 0, reason: 'DEGRADED' };
    }

    const decision = evaluateVolume(count, {
      maxPerHour: this.maxPerHour,
      warningPct: this.warningPct,
    });

    if (!decision.allowed) {
      logger.error('volume_cap:exceeded', { count, max: this.maxPerHour });
    } else if (decision.reason === 'WARNING') {
      logger.warn('volume_cap:warning', {
        count,
        max: this.maxPerHour,
        warningThreshold: Math.floor((this.maxPerHour * this.warningPct) / 100),
      });
    }

    return decision;
  }

  /** Get current count without incrementing. */
  async getCount(): Promise<number> {
    const raw = await this.redis.get(COUNTER_KEY);
    return raw === null ? 0 : Number(raw);
  }

  /** Get remaining capacity. */
  async getRemaining(): Promise<number> {
    const count = await this.getCount();
    return Math.max(0, this.maxPerHour - count);
  }

  /** Get config. */
  getConfig(): VolumeCapConfig {
    return { maxPerHour: this.maxPerHour, warningPct: this.warningPct };
  }
}
