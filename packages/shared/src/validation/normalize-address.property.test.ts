/**
 * Property-based invariant tests for `normalizeAddress` — executable §1.6-1.7
 * of `docs/SCHEMAS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Properties covered:
 *   INV-IdempotenceLowercase — f(f(x)) === f(x). Lowercase is a fixed point.
 *   INV-CanonicalEquality    — f(any-casing(x)) === lowercase(x). All casings collide.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeAddress } from './normalize-address.js';

// ─── Arbitrary builders ────────────────────────────────────────────────────

/**
 * 40-nibble hex address with `0x` prefix. Each nibble independently picks a
 * digit (0-9) or hex letter (a-f / A-F) so the casing is varied across runs.
 */
const hexAddressArb: fc.Arbitrary<`0x${string}`> = fc
  .array(fc.constantFrom(...'0123456789abcdefABCDEF'.split('')), {
    minLength: 40,
    maxLength: 40,
  })
  .map((nibbles) => `0x${nibbles.join('')}` as `0x${string}`);

/**
 * Same address as input but with each nibble's casing randomly flipped. The
 * 0-9 digits are case-invariant; only a-f / A-F change. This generates the
 * full equivalence class of representations of the same address bytes.
 */
function withRandomCasing(addr: `0x${string}`): fc.Arbitrary<`0x${string}`> {
  const hex = addr.slice(2);
  return fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }).map((flips) => {
    const recased = hex
      .split('')
      .map((c, i) => (flips[i] ? c.toUpperCase() : c.toLowerCase()))
      .join('');
    return `0x${recased}` as `0x${string}`;
  });
}

// ─── INV-IdempotenceLowercase ─────────────────────────────────────────────
// Constitution §1.6 — applying normalizeAddress twice yields the same result
// as applying it once. Any lowercase output is a fixed point of the function.

describe('INV-IdempotenceLowercase — f(f(x)) === f(x), lowercase is a fixed point', () => {
  it('applying normalizeAddress twice equals applying once', () => {
    fc.assert(
      fc.property(hexAddressArb, (addr) => {
        const once = normalizeAddress(addr);
        const twice = normalizeAddress(once);
        // Strict equality: re-applying must produce the IDENTICAL string.
        // A regression that mixed in checksum logic would break this for
        // addresses where toLowerCase() ≠ getAddress().
        expect(twice).toBe(once);
      }),
      { numRuns: 50 },
    );
  });

  it('any already-lowercase address is a fixed point', () => {
    fc.assert(
      fc.property(hexAddressArb, (addr) => {
        const lower = addr.toLowerCase() as `0x${string}`;
        // Truth table: lowercase IN === lowercase OUT.
        expect(normalizeAddress(lower)).toBe(lower);
      }),
      { numRuns: 50 },
    );
  });
});

// ─── INV-CanonicalEquality ─────────────────────────────────────────────────
// Constitution §1.7 — all casing variants of the same hex bytes collide to
// the same canonical lowercase form. This is the property that makes
// normalizeAddress safe to use as a key in matchmaking / sessions / mutex.

describe('INV-CanonicalEquality — every casing variant maps to the same lowercase', () => {
  it('arbitrary casing of the same address bytes produces identical output', () => {
    fc.assert(
      fc.property(
        hexAddressArb.chain((addr) => fc.tuple(fc.constant(addr), withRandomCasing(addr))),
        ([original, recased]) => {
          // Ground truth: the lowercase of the original is the canonical form.
          // Any other casing of the same bytes must map to that exact string.
          const expected = original.toLowerCase();
          expect(normalizeAddress(recased)).toBe(expected);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('all-uppercase and all-lowercase of the same bytes collide', () => {
    fc.assert(
      fc.property(hexAddressArb, (addr) => {
        const upper = `0x${addr.slice(2).toUpperCase()}` as `0x${string}`;
        const lower = `0x${addr.slice(2).toLowerCase()}` as `0x${string}`;
        // Strict: matchmaking depends on this exact equality. A casing-aware
        // normalize would let two players double-register and self-match.
        expect(normalizeAddress(upper)).toBe(normalizeAddress(lower));
      }),
      { numRuns: 50 },
    );
  });

  it('output preserves the 0x prefix exactly (lowercase x stays lowercase)', () => {
    fc.assert(
      fc.property(hexAddressArb, (addr) => {
        const result = normalizeAddress(addr);
        // The TS template literal `0x${string}` requires the prefix at compile
        // time, but a regression in the function body could still emit `0X`.
        // This guards the contract at runtime.
        expect(result.startsWith('0x')).toBe(true);
        expect(result).not.toContain('0X');
        expect(result.length).toBe(addr.length);
      }),
      { numRuns: 30 },
    );
  });
});
