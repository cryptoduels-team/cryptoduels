import { getGame } from '@/games/registry';

/** Minimum valid tier ID (tiers are 1-indexed, matching packages/shared/src/constants/tiers.ts). */
const MIN_TIER_ID = 1;
/** Maximum valid tier ID (6 tiers total: 1–6). */
const MAX_TIER_ID = 6;

/**
 * Canonical non-negative integer pattern: '0', '1', '2', ..., '99', etc.
 * Rejects: leading zeros (except '0' itself), whitespace, '+'/'-' signs,
 * scientific notation, decimals, hex/binary/octal prefixes.
 *
 * Why this matters (P5 R1 cross-model fix):
 * `Number(' 0 ')` returns `0` because `Number()` strips whitespace, so a URL
 * like `?game=%20` previously routed silently to game id 0 (coin-flip).
 * The strict regex closes the bypass before `Number()` is ever called.
 */
const CANONICAL_NON_NEGATIVE_INT = /^(0|[1-9]\d*)$/;

/** Same pattern but rejects '0' — for IDs that must be strictly positive. */
const CANONICAL_POSITIVE_INT = /^[1-9]\d*$/;

/**
 * Validate a raw URL `game` param against the plugin registry.
 *
 * @returns The parsed integer gameId if valid and registered, otherwise null.
 */
export function validateGameId(raw: string | null): number | null {
  if (raw === null || raw === '') return null;
  if (!CANONICAL_NON_NEGATIVE_INT.test(raw)) return null;
  const id = Number(raw);
  if (!getGame(id)) return null;
  return id;
}

/**
 * Validate a raw URL `duelId` param (must be a positive integer string).
 *
 * @returns The raw string if valid (positive integer), otherwise null.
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
