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

export class VolumeCap {
  private readonly maxPerHour: number;
  private readonly warningPct: number;
  private memoryFallback: Map<
    string,
    { count: number; timer: ReturnType<typeof setTimeout> | null }
  > | null = null;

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
   */
  async checkAndIncrement(): Promise<
    | { allowed: true; count: number }
    | { allowed: true; count: number; reason: 'WARNING' }
    | { allowed: false; count: number; reason: 'CAP_EXCEEDED' }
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
      // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
      logger.warn('volume_cap:redis_eval_failed', { error: String(err) });
      count = this.incrementMemoryFallback();
    }

    if (count > this.maxPerHour) {
      logger.error('volume_cap:exceeded', { count, max: this.maxPerHour });
      return { allowed: false, count, reason: 'CAP_EXCEEDED' };
    }

    const warningThreshold = Math.floor((this.maxPerHour * this.warningPct) / 100);
    if (count >= warningThreshold) {
      logger.warn('volume_cap:warning', { count, max: this.maxPerHour, warningThreshold });
      return { allowed: true, count, reason: 'WARNING' };
    }

    return { allowed: true, count };
  }

  private incrementMemoryFallback(): number {
    if (!this.memoryFallback) {
      this.memoryFallback = new Map();
    }
    const entry = this.memoryFallback.get(COUNTER_KEY);
    if (entry) {
      entry.count++;
      return entry.count;
    }
    const timer = setTimeout(() => {
      this.memoryFallback?.delete(COUNTER_KEY);
    }, TTL_SECONDS * 1000);
    this.memoryFallback.set(COUNTER_KEY, { count: 1, timer });
    return 1;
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
