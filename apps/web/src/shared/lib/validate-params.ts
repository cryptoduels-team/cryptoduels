import type { GameType } from '@cryptoduels/shared/types/duel';
import { getGame } from '@/games/registry';

/** Minimum valid tier ID (tiers are 1-indexed, matching packages/shared/src/constants/tiers.ts). */
const MIN_TIER_ID = 1;
/** Maximum valid tier ID (6 tiers total: 1–6). */
const MAX_TIER_ID = 6;

/**
 * Canonical non-negative integer pattern: '0', '1', '2', ..., up to 20 digits.
 * Rejects: leading zeros (except '0' itself), whitespace, '+'/'-' signs,
 * scientific notation, decimals, hex/binary/octal prefixes.
 *
 * The 20-digit cap covers `uint64` max (`18_446_744_073_709_551_615`, 20 digits)
 * — every realistic on-chain ID range, plus a generous safety margin. Capped
 * because callers downstream may use the raw string directly (e.g.
 * `validateDuelId` returns the string for downstream contract calls).
 *
 * Why this matters (P5 R1 cross-model fix):
 * `Number(' 0 ')` returns `0` because `Number()` strips whitespace, so a URL
 * like `?game=%20` previously routed silently to game id 0 (coin-flip).
 * The strict regex closes the bypass before `Number()` is ever called.
 *
 * Why the cap matters (P5 R2 cross-model fix):
 * Without `{0,19}`, `validateDuelId('1'.repeat(50))` returned a 50-char
 * string the backend would reject as malformed. The cap fails-fast at the
 * frontend boundary, before the request is built.
 */
const CANONICAL_NON_NEGATIVE_INT = /^(0|[1-9]\d{0,19})$/;

/** Same pattern but rejects '0' — for IDs that must be strictly positive. */
const CANONICAL_POSITIVE_INT = /^[1-9]\d{0,19}$/;

/**
 * Validate a raw URL `game` param against the plugin registry only —
 * retirement is gated at the matchmaking boundary so historical duel
 * lookups (which need the id to pick the resolver plugin) keep working.
 *
 * The narrow `GameType` return type lets the validation propagate outward —
 * downstream consumers (URL builders, navigation, components) receive a value
 * that the compiler knows is a registered game id, eliminating the need for
 * `as GameType` casts at every call site.
 *
 * @returns The parsed `GameType` if valid and registered, otherwise null.
 */
export function validateGameId(raw: string | null): GameType | null {
  if (raw === null || raw === '') return null;
  if (!CANONICAL_NON_NEGATIVE_INT.test(raw)) return null;
  const id = Number(raw);
  // Registry-only validation: historical duel lookups may reference retired
  // games (the resolver needs the id to pick the plugin). Starting a NEW duel
  // for a retired game is blocked at the matchmaking boundary instead.
  if (!getGame(id)) return null;
  // Single, validated cast at the boundary: `getGame(id)` confirmed `id`
  // is a registered game type. Callers receive a narrowed type, no further
  // casts needed.
  return id as GameType;
}

/**
 * Validate a raw URL `duelId` param (must be a positive integer string).
 *
 * Returns the raw STRING (not number) because duelId reaches uint64 max
 * (20 digits = 18_446_744_073_709_551_615), which exceeds
 * `Number.MAX_SAFE_INTEGER` (16 digits = 9_007_199_254_740_991). Converting
 * a 17+ digit duelId to `number` silently drops the trailing digits — a
 * fund-relevant precision-loss that would make the duelId passed to contract
 * calls disagree with the on-chain ID. The string round-trip preserves
 * every digit.
 *
 * @returns The raw string if valid (positive integer ≤ 20 digits), otherwise null.
 */
export function validateDuelId(raw: string | null): string | null {
  if (raw === null) return null;
  if (!CANONICAL_POSITIVE_INT.test(raw)) return null;
  return raw;
}

/**
 * Validate a raw URL `tier` param against the known tier range.
 *
 * @returns The parsed integer tierId if within [MIN_TIER_ID, MAX_TIER_ID], otherwise null.
 */
export function validateTierId(raw: string | null): number | null {
  if (raw === null) return null;
  if (!CANONICAL_POSITIVE_INT.test(raw)) return null;
  const id = Number(raw);
  if (id < MIN_TIER_ID || id > MAX_TIER_ID) return null;
  return id;
}
