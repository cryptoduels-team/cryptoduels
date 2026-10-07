/**
 * Shared Redis key builders + TTL constants for bot recovery counters.
 *
 * Scope: per-bot recovery state (rate-limit, failure count, disabled flag).
 *
 * Reset policy — TTL-driven, no external reset:
 *   - last_attempt_ts  (120s): sliding window cooldown. TTL resets on each
 *     successful read of the timestamp (SET + NX/PX). After 120s of silence
 *     the key evaporates, the next attempt is fresh.
 *   - failures          (120s): sliding window failure counter. INCR resets
 *     TTL each time. After 120s the key vanishes and the count resets to 0.
 *   - disabled          (300s): permanent-disable flag with a 5-minute
 *     grace period so a stuck worker restart self-heals without manual ops.
 */

/** Prefix shared by all bot-recovery Redis keys. */
export const BOT_RECOVERY_PREFIX = 'cryptoduels:bot';

/** TTL for the last-recovery-attempt key (seconds). */
export const LAST_ATTEMPT_TTL_SECONDS = 120;

/** TTL for the failure counter key (seconds). */
export const FAILURE_TTL_SECONDS = 120;

/** TTL for the disabled flag key (seconds). */
export const DISABLED_TTL_SECONDS = 300;

export const LAST_ATTEMPT_KEY = (botAddress: string): string =>
  `${BOT_RECOVERY_PREFIX}:last_attempt:${botAddress}`;

export const FAILURE_KEY = (botAddress: string): string =>
  `${BOT_RECOVERY_PREFIX}:failures:${botAddress}`;

export const DISABLED_KEY = (botAddress: string): string =>
  `${BOT_RECOVERY_PREFIX}:disabled:${botAddress}`;
