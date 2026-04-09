import { parseUnits, keccak256, toBytes } from "viem";

// ─── Roles ──────────────────────────────────────────────────────────────
export const DEFAULT_ADMIN_ROLE =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
export const OPERATOR_ROLE = keccak256(toBytes("OPERATOR_ROLE"));

// ─── Tier Configs ───────────────────────────────────────────────────────
export const TIER_1 = {
  id: 1 as const,
  amount: parseUnits("5", 6),
  feeBps: 400,
  active: true,
};

export const TIER_2 = {
  id: 2 as const,
  amount: parseUnits("25", 6),
  feeBps: 300,
  active: true,
};

export const TIER_3 = {
  id: 3 as const,
  amount: parseUnits("100", 6),
  feeBps: 200,
  active: true,
};

// ─── Duel Status ────────────────────────────────────────────────────────
export const DuelStatus = {
  NONE: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
} as const;

// ─── Game Types ─────────────────────────────────────────────────────────
export const GameType = {
  CoinFlip: 0,
  Dice: 1,
  HigherLower: 2,
} as const;

// ─── Duel Struct Field Indices ──────────────────────────────────────────
export const DUEL_FIELD = { vrfRequestHash: 7 } as const;

// ─── Cancel Delay ───────────────────────────────────────────────────────
export const CANCEL_DELAY = 100n;

// ─── Test Seeds ─────────────────────────────────────────────────────────

/**
 * Construct seeds for deterministic testing.
 * Bit layout: [0-7] = p1 raw, [8-15] = p2 raw, [16] = tiebreaker
 */
export function deriveTestSeed(
  p1Raw: number,
  p2Raw: number,
  tiebreaker: 0 | 1 = 0
): bigint {
  return (
    BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n)
  );
}
