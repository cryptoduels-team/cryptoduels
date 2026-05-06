/**
 * Property-based invariants for `USDCStringMath` — §4.2 of `docs/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests `compareUSDC`, `isPositiveUSDC`, and `formatUSDCDisplay` — the pure
 * string-math helpers used by `AmountInput` and tier-comparison code paths.
 *
 * @security These functions are the BigInt-string bridge that prevents
 *   `parseFloat` precision loss in fund-comparison logic. A regression
 *   that swapped to floats would let `compareUSDC("19.30", "19.30")`
 *   return non-zero (binary FP rounding) and trigger spurious "insufficient
 *   balance" UX errors mid-deposit.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareUSDC, formatUSDCDisplay, isPositiveUSDC } from './usdc';

// Build a USDC string with whole and 6-decimal fractional parts.
// Generous bounds (whole ≤ 100M USDC) exercise the BigInt path past 32-bit overflow.
const arbUsdcString = fc
  .tuple(fc.integer({ min: 0, max: 100_000_000 }), fc.integer({ min: 0, max: 999_999 }))
  .map(([whole, frac]) => `${whole}.${frac.toString().padStart(6, '0')}`);

// Truncated variant: variable-length fractional part (0..6 digits) to exercise
// the padEnd/slice path inside formatUSDCDisplay and compareUSDC normalize.
const arbUsdcStringTruncated = fc
  .tuple(
    fc.integer({ min: 0, max: 100_000_000 }),
    fc.integer({ min: 0, max: 999_999 }),
    fc.integer({ min: 0, max: 6 }),
  )
  .map(([whole, frac, len]) => {
    const fracStr = frac.toString().padStart(6, '0').slice(0, len);
    return len === 0 ? `${whole}` : `${whole}.${fracStr}`;
  });

describe('USDCStringMath · property-based invariants', () => {
  // ─── INV-CompareTrichotomy ────────────────────────────────────────────
  //
  // For every pair (a, b) of valid USDC strings:
  //   - compareUSDC(a, b) ∈ {-1, 0, 1}
  //   - compareUSDC(a, b) === -compareUSDC(b, a)  (antisymmetric)
  //   - compareUSDC(a, a) === 0                    (reflexive)
  //
  // Why it matters: `AmountInput.tsx` uses `compareUSDC(amount, balance) <= 0`
  // to enable the deposit button. A regression that returned `2` instead of
  // `1` (e.g., a bare `BigInt subtraction` instead of normalized -1/0/1)
  // would silently break the comparison in any caller doing `=== 1`.

  it('INV-CompareTrichotomy — ∈ {-1, 0, 1}, antisymmetric, reflexive', () => {
    fc.assert(
      fc.property(arbUsdcString, arbUsdcString, (a, b) => {
        const ab = compareUSDC(a, b);
        const ba = compareUSDC(b, a);
        expect([-1, 0, 1]).toContain(ab);
        expect(ab).toBe(-ba);
        expect(compareUSDC(a, a)).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-IsPositiveAgreesCompare ──────────────────────────────────────
  //
  // For every USDC string s: isPositiveUSDC(s) ⇔ compareUSDC(s, '0') > 0.
  //
  // Why it matters: the two functions are USED at the same call sites
  // (gate the deposit button, gate the withdraw flow). If they ever
  // diverged for some edge string ('00.000000' vs '0', leading zeros,
  // empty-after-sanitize), the user could see a positive flag but a
  // non-positive comparison — UX divergence with on-chain reality.

  it('INV-IsPositiveAgreesCompare — equivalent to compareUSDC(s, "0") > 0', () => {
    fc.assert(
      fc.property(arbUsdcStringTruncated, (s) => {
        expect(isPositiveUSDC(s)).toBe(compareUSDC(s, '0') > 0);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-FormatDisplayShape ───────────────────────────────────────────
  //
  // For every (sanitizable) USDC string s: formatUSDCDisplay(s) matches
  // `/^\d+\.\d{2}$/`. No locale separators, no thousands grouping (those
  // live in formatUSDCIntl), exactly two decimal digits.
  //
  // Why it matters: this is the canonical "raw" display fed to assertion-
  // based UI tests (e.g., `expect(button).toHaveTextContent('1.00')`). A
  // shape regression would break every lobby/wallet test using exact match.

  it('INV-FormatDisplayShape — always /^\\d+\\.\\d{2}$/ for any sanitizable input', () => {
    fc.assert(
      fc.property(arbUsdcStringTruncated, (s) => {
        const out = formatUSDCDisplay(s);
        expect(out).toMatch(/^\d+\.\d{2}$/);
      }),
      { numRuns: 100 },
    );
  });
});
