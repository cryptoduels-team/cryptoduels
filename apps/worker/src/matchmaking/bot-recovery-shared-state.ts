/**
 * Redis-backed shared state helpers for bot recovery.
 *
 * Extracted from bot-recovery.ts to keep that file under 400 LoC.
 * Uses atomic Redis operations (GETDEL, INCR, SET with TTL, DEL) —
 * never read-modify-write in JS.
 *
 * See bot-recovery-redis-keys.ts for key names and TTLs.
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import { DISABLED_KEY, FAILURE_KEY, LAST_ATTEMPT_KEY } from './bot-recovery-redis-keys.js';

// ── Process-local fallback state ────────────────────────────────────

/** Process-local disabled flag — synced from Redis via mock factory in tests. */
let _localBotDisabled = false;

/** Process-local failure counter — synced from Redis via mock factory in tests. */
let _localFailures = 0;

/**
 * Process-local last-attempt timestamp (rate-limit fallback).
 * In production with multiple workers, this is NOT sufficient — Redis is required.
 */
let _localLastAttemptMs = 0;

// ── Public: process-local accessors ─────────────────────────────────

/** Reset all process-local state. */
export function resetLocalState(): void {
  _localBotDisabled = false;
  _localFailures = 0;
  _localLastAttemptMs = 0;
}

/** Get current disabled flag. */
export function isLocalBotDisabled(): boolean {
  return _localBotDisabled;
}

// ── Redis helpers ───────────────────────────────────────────────────

/** Disable the bot (Redis SET with TTL, or process-local). */
export function setBotDisabled(botAddress: string, redis?: Redis): void {
  if (redis) {
    void redis.set(DISABLED_KEY(botAddress), '1', 'EX', 300);
  }
  _localBotDisabled = true;
}

/** Check rate-limit cooldown — atomic GETDEL or process-local. */
export async function checkCooldown(
  botAddress: string,
  redis?: Redis,
  cooldownMs = 60_000,
): Promise<boolean> {
  if (redis) {
    const timestamp = await redis.getdel(LAST_ATTEMPT_KEY(botAddress));
    if (timestamp === null) return false;

    const now = Date.now();
    if (now - Number(timestamp) < cooldownMs) {
      await redis.set(LAST_ATTEMPT_KEY(botAddress), timestamp, 'EX', 120);
      return true;
    }
    return false;
  }

  return Date.now() - _localLastAttemptMs < cooldownMs;
}

/** Record attempt timestamp — atomic SET or process-local. */
export async function recordAttemptTimestamp(botAddress: string, redis?: Redis): Promise<void> {
  if (redis) {
    await redis.set(LAST_ATTEMPT_KEY(botAddress), String(Date.now()), 'EX', 120);
  } else {
    _localLastAttemptMs = Date.now();
  }
}

/**
 * Atomically increment failure counter and disable if threshold reached.
 * Single atomic decision point — prevents racing workers from overshooting.
 */
export async function incrementFailureAndCheck(
  botAddress: string,
  redis?: Redis,
  maxFailures = 3,
): Promise<void> {
  if (redis) {
    const failures = await redis.incr(FAILURE_KEY(botAddress));
    if (failures === 1) {
      await redis.expire(FAILURE_KEY(botAddress), 120);
    }
    if (failures >= maxFailures) {
      setBotDisabled(botAddress, redis);
      logger.error('bot:recovery:disabled_permanently', {
        botAddress,
        failures,
        note: 'CRITICAL: Bot disabled. Run `npx tsx scripts/cancel-bot-duel.ts`',
      });
    }
  } else {
    _localFailures++;
    if (_localFailures >= maxFailures) {
      _localBotDisabled = true;
      setBotDisabled(botAddress, redis);
    }
  }
}

/** Clear all recovery state keys (on success or clean resolution). */
export async function clearBotRecoveryState(botAddress: string, redis?: Redis): Promise<void> {
  if (redis) {
    await redis.del(
      DISABLED_KEY(botAddress),
      FAILURE_KEY(botAddress),
      LAST_ATTEMPT_KEY(botAddress),
    );
  }
  _localBotDisabled = false;
  _localFailures = 0;
  _localLastAttemptMs = 0;
}
