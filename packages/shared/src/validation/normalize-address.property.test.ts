/**
 * Property-based invariant tests for `normalizeAddress` — executable §1.6-1.7
 * of `docs/constitutions/SCHEMAS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Contract (post EIP-55 hardening):
 *   INV-IdempotenceLowercase — f(f(x)) === f(x). Lowercase is a fixed point.
 *   INV-CanonicalEquality    — a valid EIP-55 checksummed address and either
 *                              uniform-casing variant of the same bytes all
 *                              collide to the same canonical lowercase form.
 *   INV-RejectInvalidChecksum — a mixed-case address whose casing is not the
 *                              valid EIP-55 checksum is rejected, so a typo or
 *                              poisoned address can never become a key.
 */

import fc from 'fast-check';
import { getAddress } from 'viem';
import { describe, expect, it } from 'vitest';
import { normalizeAddress } from './normalize-address.js';

// ─── Arbitrary builders ────────────────────────────────────────────────────

/** 40-nibble lowercase hex address with `0x` prefix. */
const lowerAddressArb: fc.Arbitrary<`0x${string}`> = fc
  .array(fc.constantFrom(...'0123456789abcdef'.split('')), {
    minLength: 40,
    maxLength: 40,
  })
  .map((nibbles) => `0x${nibbles.join('')}` as `0x${string}`);

/** The valid EIP-55 checksummed form of a random address. */
const checksumAddressArb: fc.Arbitrary<`0x${string}`> = lowerAddressArb.map(
  (addr) => getAddress(addr) as `0x${string}`,
);

/** Random recasing of the letter nibbles of an address (digits are invariant). */
function withRandomCasing(addr: `0x${string}`): fc.Arbitrary<`0x${string}`> {
  return fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }).map((flips) => {
    const recased = addr
      .slice(2)
      .split('')
      .map((c, i) => (flips[i] ? c.toUpperCase() : c))
      .join('');
    return `0x${recased}` as `0x${string}`;
  });
}

// ─── INV-IdempotenceLowercase ─────────────────────────────────────────────

describe('INV-IdempotenceLowercase — f(f(x)) === f(x), lowercase is a fixed point', () => {
  it('applying normalizeAddress twice equals applying once (lowercase input)', () => {
    fc.assert(
      fc.property(lowerAddressArb, (addr) => {
        const once = normalizeAddress(addr);
        const twice = normalizeAddress(once);
        // Strict equality: re-applying must produce the IDENTICAL string.
        expect(twice).toBe(once);
      }),
      { numRuns: 50 },
    );
  });

  it('a valid checksummed address is also a fixed point of its lowercase form', () => {
    fc.assert(
      fc.property(checksumAddressArb, (addr) => {
        const once = normalizeAddress(addr);
        const twice = normalizeAddress(once);
        expect(twice).toBe(once);
      }),
      { numRuns: 50 },
    );
  });
});

// ─── INV-CanonicalEquality ─────────────────────────────────────────────────

describe('INV-CanonicalEquality — valid casings collapse to one lowercase key', () => {
  it('a valid EIP-55 checksummed address normalizes to its lowercase form', () => {
    fc.assert(
      fc.property(lowerAddressArb, (lower) => {
        const checksummed = getAddress(lower) as `0x${string}`;
        expect(normalizeAddress(checksummed)).toBe(lower);
      }),
      { numRuns: 50 },
    );
  });

  it('all-uppercase and all-lowercase of the same bytes collide', () => {
    fc.assert(
      fc.property(lowerAddressArb, (lower) => {
        const upper = `0x${lower.slice(2).toUpperCase()}` as `0x${string}`;
        // Matchmaking depends on this exact equality: a casing-aware normalize
        // would let two players double-register and self-match.
        expect(normalizeAddress(upper)).toBe(normalizeAddress(lower));
      }),
      { numRuns: 50 },
    );
  });

  it('output preserves the 0x prefix exactly and overall length', () => {
    fc.assert(
      fc.property(lowerAddressArb, (addr) => {
        const result = normalizeAddress(addr);
        expect(result.startsWith('0x')).toBe(true);
        expect(result.length).toBe(addr.length);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-RejectInvalidChecksum ─────────────────────────────────────────────

describe('INV-RejectInvalidChecksum — bad EIP-55 casing is refused', () => {
  it('a mixed-case address that is not its valid checksum throws', () => {
    fc.assert(
      fc.property(
        lowerAddressArb.chain((addr) => withRandomCasing(addr)),
        (recased) => {
          const body = recased.slice(2);
          const hasMixedCase = /[a-f]/.test(body) && /[A-F]/.test(body);
          // Only exercise inputs that actually carry checksum information and
          // whose casing is wrong.
          fc.pre(hasMixedCase && recased !== getAddress(recased));
          expect(() => normalizeAddress(recased)).toThrow(/EIP-55/);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('a malformed address throws', () => {
    expect(() => normalizeAddress('0x1234' as `0x${string}`)).toThrow(/20-byte/);
  });
});
