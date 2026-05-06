/**
 * Property-based invariants for `USDCFormatters` — §4.1 of `docs/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Adds quantitative guarantees on top of the example tests in `format.test.ts`.
 *
 * @security The formatter feeds every USDC display in the UI (lobby tiers,
 *   wallet balances, prize pools, fee breakdowns). A formatter that EVER
 *   rounded UP would show the user more USDC than they actually hold —
 *   a fund-display divergence. The truncation invariant is the contract.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatUSDC, truncateAddress } from './format';

// Arbitrary non-negative micro-USDC amount up to 1M USDC (1_000_000 * 10^6 = 10^12).
// Generous range exercises both small (sub-1 USDC) and large amounts.
const arbMicroUsdc = fc.bigInt({ min: 0n, max: 1_000_000_000_000n });

// Signed amount for shape-only invariants.
const arbSignedMicroUsdc = fc.bigInt({ min: -1_000_000_000_000n, max: 1_000_000_000_000n });

// 40-hex-char address arbitrary (same pattern as reducer.property.test.ts —
// fast-check 4.7 removed `hexaString`, so we build from bytes).
const arbAddress = fc
  .uint8Array({ minLength: 20, maxLength: 20 })
  .map(
    (bytes) =>
      `0x${Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')}`,
  );

describe('USDCFormatters · property-based invariants', () => {
  // ─── INV-FormatUsdcNeverRoundsUp ───────────────────────────────────────
  //
  // For every non-negative micro-USDC amount and every supported precision
  // (decimals ∈ {2, 6}): re-interpreting `formatUSDC(n, decimals)` as an
  // exact micro-USDC value MUST be ≤ n. This is the truncation invariant.
  //
  // Why it matters: rounding UP means the UI claims the user owns more USDC
  // than the on-chain ledger says they own. A user who sees "10.01 USDC"
  // and tries to wager exactly 10.01 will get a revert from the vault.
  // Truncation (round-toward-zero for non-negative) is conservative.
  //
  // A regression that swapped `slice(0, decimals)` for a `Math.round`-based
  // path would let `1_005_000n → "1.01"` (decimals=2), and reconstituted
  // back to micro-USDC: `101 * 10^4 = 1_010_000n > 1_005_000n`. FAIL.

  it('INV-FormatUsdcNeverRoundsUp — reconstructed micro-USDC ≤ input for n ≥ 0', () => {
    fc.assert(
      fc.property(arbMicroUsdc, fc.constantFrom<2 | 6>(2, 6), (amount, decimals) => {
        const out = formatUSDC(amount, decimals);
        const [whole = '0', frac = ''] = out.split('.');
        // Reconstitute: "1.00" with decimals=2 → BigInt('1' + '00') = 100n.
        // Then scale up by 10^(6 - decimals) to get back to micro-USDC.
        const reconstituted = BigInt(whole + frac);
        const microEquiv = reconstituted * 10n ** BigInt(6 - decimals);
        expect(microEquiv).toBeLessThanOrEqual(amount);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-FormatUsdcShape ───────────────────────────────────────────────
  //
  // For any signed amount and any decimals ∈ {2, 6}, the output matches
  // the canonical regex `/^-?\d+\.\d{N}$/`. No NaN, no scientific notation,
  // no missing decimals, no extra dots.
  //
  // Why it matters: downstream code may parse the formatter output (the
  // `formatUSDCIntl` function does exactly this — it splits on '.'). A
  // shape regression would propagate as undefined or wrong-length frac.

  it('INV-FormatUsdcShape — output matches /^-?\\d+\\.\\d{N}$/ for N ∈ {2, 6}', () => {
    fc.assert(
      fc.property(arbSignedMicroUsdc, fc.constantFrom<2 | 6>(2, 6), (amount, decimals) => {
        const out = formatUSDC(amount, decimals);
        const re = decimals === 2 ? /^-?\d+\.\d{2}$/ : /^-?\d+\.\d{6}$/;
        expect(out).toMatch(re);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-TruncateAddressStable ────────────────────────────────────────
  //
  // For any 0x-prefixed 40-hex-char Ethereum address, `truncateAddress`
  // returns exactly 13 chars matching `/^0x[a-f0-9]{4}\.\.\.[a-f0-9]{4}$/`.
  // The first 4 hex chars are the start; the last 4 are the end; '...' in
  // the middle. No collisions for distinct addresses sharing only the same
  // prefix and suffix? — actually yes, different addresses can collapse
  // to the same display, but the SHAPE is the contract here.
  //
  // Why it matters: UI components rely on the fixed length to size badges,
  // pills, and tooltips. A regression that emitted variable-length output
  // would break alignment in lobby cards and wallet headers.

  it('INV-TruncateAddressStable — len=13, "0xXXXX...YYYY" shape for 40-hex addresses', () => {
    fc.assert(
      fc.property(arbAddress, (addr) => {
        const out = truncateAddress(addr);
        expect(out).toHaveLength(13);
        expect(out).toMatch(/^0x[a-f0-9]{4}\.\.\.[a-f0-9]{4}$/);
        // Cross-check: the start and end MUST come from the original address
        expect(out.slice(0, 6)).toBe(addr.slice(0, 6));
        expect(out.slice(-4)).toBe(addr.slice(-4));
      }),
      { numRuns: 100 },
    );
  });
});
