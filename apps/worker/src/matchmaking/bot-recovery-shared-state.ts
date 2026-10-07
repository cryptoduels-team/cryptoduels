/**
 * Redis-backed shared state helpers for bot recovery.
 *
 * Extracted from bot-recovery.ts to keep that file under 400 LoC.
 * Uses atomic Redis operations (SET NX/PX, Lua eval, DEL) —
 * never read-modify-write in JS.
 *
 * See bot-recovery-redis-keys.ts for key names and TTLs.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import {
  DISABLED_KEY,
  DISABLED_TTL_SECONDS,
  FAILURE_KEY,
  FAILURE_TTL_SECONDS,
  LAST_ATTEMPT_KEY,
} from './bot-recovery-redis-keys.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Atomic failure increment with sliding-window TTL.
 *
 * Eval'd into Redis to guarantee INCR + EXPIRE execute as a single
 * round-trip — no crash window can leave a TTL-less counter.
 */
const ATOMIC_FAILURE_INCR_LUA = readFileSync(
  join(__dirname, 'lua', 'atomic-failure-incr.lua'),
  'utf-8',
);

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

/**
 * F1 fix — single atomic acquisition.
 * `SET key now NX PX cooldownMs` returns 'OK' to proceed or null to block.
 *
 * Process-local fallback for tests without Redis.
 */
export async function tryAcquireCooldown(
  botAddress: string,
  redis?: Redis,
  cooldownMs = 60_000,
): Promise<boolean> {
  if (redis) {
    // ioredis set typing doesn't model NX+PX spread — cast via unknown.
    const result = await (
      redis as unknown as { set(k: string, v: string, ...opts: string[]): Promise<string | null> }
    ).set(LAST_ATTEMPT_KEY(botAddress), String(Date.now()), 'NX', 'PX', String(cooldownMs));
    return result === 'OK';
  }

  const now = Date.now();
  if (now - _localLastAttemptMs < cooldownMs) {
    return false;
  }
  _localLastAttemptMs = now;
  return true;
}

/**
 * F3 fix — async, awaited, error-safe.
 * On Redis write failure: keep local flag, log with distinct action, do not throw.
 */
export async function setBotDisabled(botAddress: string, redis?: Redis): Promise<void> {
  _localBotDisabled = true;

  if (!redis) return;

  try {
    await redis.set(DISABLED_KEY(botAddress), '1', 'EX', DISABLED_TTL_SECONDS);
  } catch (err) {
    logger.error('bot:recovery:disable_persist_failed', {
      botAddress,
      error: err instanceof Error ? err.message : String(err),
      note: 'Redis write failed — local flag set but not persisted',
    });
  }
}

/**
 * F2 fix — INCR + EXPIRE in one Lua round-trip, sliding window, every increment.
 * Returns void (disabled decision is a side-effect).
 */
export async function incrementFailureAndCheck(
  botAddress: string,
  redis?: Redis,
  maxFailures = 3,
): Promise<void> {
  if (redis) {
    // KEYS[1] = failure key, ARGV[1] = maxFailures, ARGV[2] = ttlSeconds
    const result = await redis.eval(
      ATOMIC_FAILURE_INCR_LUA,
      1,
      FAILURE_KEY(botAddress),
      String(maxFailures),
      String(FAILURE_TTL_SECONDS),
    );

    const isArray = Array.isArray(result);
    const count = isArray ? Number(result[0]) : Number.NaN;
    if (!Number.isFinite(count)) {
      // A counter hiccup must never crash the recovery flow: log it and let
      // the next failure cycle retry. Fail-open on the disable decision only.
      logger.error('bot:recovery:counter_result_invalid', {
        botAddress,
        note: 'Unexpected Lua eval result — failure not counted this cycle',
      });
      return;
    }

    const disabled = isArray ? result[1] === 1 : count >= maxFailures;

    if (disabled) {
      await setBotDisabled(botAddress, redis);
      logger.error('bot:recovery:disabled_permanently', {
        botAddress,
        failures: count,
        note: 'CRITICAL: Bot disabled. Run `npx tsx scripts/cancel-bot-duel.ts`',
      });
    }
  } else {
    _localFailures++;
    if (_localFailures >= maxFailures) {
      _localBotDisabled = true;
      await setBotDisabled(botAddress, redis);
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
