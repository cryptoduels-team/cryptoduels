/**
 * Brand types (nominal typing) for CryptoDuels domain entities.
 *
 * TypeScript uses structural typing — two types with the same shape
 * are interchangeable. Brand types simulate nominal typing: DuelId
 * and TxHash are both `0x${string}`, but NOT interchangeable.
 *
 * Zero-cost at runtime: brand is type-level only (Zod 4 `.brand()`).
 *
 * @see .pi/skills/typescript-advanced-types/SKILL.md §Brand Types
 * @see .pi/skills/zod-4/SKILL.md §Branded Types
 */

import { z } from 'zod';
import { ADDRESS_PATTERN, isCanonicalAddress } from '../validation/normalize-address.js';

// ── Schemas (smart constructors) ─────────────────────────────────────

/** bytes32 on-chain: 0x + 64 hex chars */
export const DuelIdSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Invalid DuelId (bytes32)')
  .brand<'DuelId'>();

/**
 * EVM address: 0x + 40 hex chars, and a mixed-case spelling MUST match its own
 * EIP-55 checksum. Shares the rule with `normalizeAddress`
 * (validation/normalize-address.ts) so the branded type and the runtime
 * normalizer can never disagree about what a valid address is.
 */
export const AddressSchema = z
  .string()
  .regex(ADDRESS_PATTERN, 'Invalid Address')
  .refine(isCanonicalAddress, 'Invalid EIP-55 checksum')
  .brand<'Address'>();

/** USDC amount in base units (bigint, positive) */
export const AmountSchema = z.bigint().positive('Amount must be positive').brand<'Amount'>();

// ── Branded types ────────────────────────────────────────────────────

export type DuelId = z.infer<typeof DuelIdSchema>;
export type Address = z.infer<typeof AddressSchema>;
export type Amount = z.infer<typeof AmountSchema>;

// ── Smart constructors ───────────────────────────────────────────────

/** Parse raw string into branded DuelId. Throws ZodError on invalid. */
export function parseDuelId(raw: string): DuelId {
  return DuelIdSchema.parse(raw);
}

/** Parse raw string into branded Address. Throws ZodError on invalid. */
export function parseAddress(raw: string): Address {
  return AddressSchema.parse(raw);
}

/** Parse bigint into branded Amount. Throws ZodError on invalid. */
export function parseAmount(value: bigint): Amount {
  return AmountSchema.parse(value);
}

// ── Type guards ──────────────────────────────────────────────────────

/** Runtime check: is this a valid bytes32 DuelId? */
export function isDuelId(value: unknown): value is DuelId {
  return DuelIdSchema.safeParse(value).success;
}

/** Runtime check: is this a valid 40-hex Address? */
export function isAddress(value: unknown): value is Address {
  return AddressSchema.safeParse(value).success;
}
