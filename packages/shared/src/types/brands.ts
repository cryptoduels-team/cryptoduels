/**
 * Brand types (nominal typing) for CryptoDuels domain entities.
 *
 * TypeScript uses structural typing — two types with the same shape
 * are interchangeable. Brand types simulate nominal typing: DuelId
 * and TxHash are both `0x${string}`, but NOT interchangeable.
 *
 * Zero-cost at runtime: __brand exists only in types.
 *
 * @see .opencode/skills/typescript-advanced-types/SKILL.md §Brand Types
 * @see .opencode/skills/zod-4/SKILL.md §Branded Types
 */

import { z } from 'zod';

// ── Schemas (smart constructors) ─────────────────────────────────────

/** bytes32 on-chain: 0x + 64 hex chars */
export const DuelIdSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'Invalid DuelId (bytes32)');

/** EVM address: 0x + 40 hex chars */
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Invalid Address');

/** USDC amount in base units (bigint, positive) */
export const AmountSchema = z.bigint().positive('Amount must be positive');

// ── Branded types ────────────────────────────────────────────────────

export type DuelId = z.infer<typeof DuelIdSchema> & { readonly __brand: 'DuelId' };
export type Address = z.infer<typeof AddressSchema> & { readonly __brand: 'Address' };
export type Amount = z.infer<typeof AmountSchema> & { readonly __brand: 'Amount' };

// ── Smart constructors ───────────────────────────────────────────────

/** Parse raw string into branded DuelId. Throws ZodError on invalid. */
export function parseDuelId(raw: string): DuelId {
  return DuelIdSchema.parse(raw) as DuelId;
}

/** Parse raw string into branded Address. Throws ZodError on invalid. */
export function parseAddress(raw: string): Address {
  return AddressSchema.parse(raw) as Address;
}

/** Parse bigint into branded Amount. Throws ZodError on invalid. */
export function parseAmount(value: bigint): Amount {
  return AmountSchema.parse(value) as Amount;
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
