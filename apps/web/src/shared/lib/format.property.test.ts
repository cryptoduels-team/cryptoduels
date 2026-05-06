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

  it('INV-FormatUsdcNeverRoundsUp — reconstructed micro-USDC === floor-truncate(amount) for n ≥ 0', () => {
    fc.assert(
      fc.property(arbMicroUsdc, fc.constantFrom<2 | 6>(2, 6), (amount, decimals) => {
        const out = formatUSDC(amount, decimals);
        const [whole = '0', frac = ''] = out.split('.');
        // Reconstitute: "1.00" with decimals=2 → BigInt('1' + '00') = 100n.
        // Then scale up by 10^(6 - decimals) to get back to micro-USDC.
        const reconstituted = BigInt(whole + frac);
        const microEquiv = reconstituted * 10n ** BigInt(6 - decimals);
        // P5 R1 cross-model tightening: the original `≤ amount` is a one-sided
        // bound — a constant `return "0.00"` mutation satisfies `0n ≤ amount`
        // for any non-negative input AND satisfies INV-FormatUsdcShape. To
        // kill constant-return and off-by-one mutations, we assert the EXACT
        // floor-truncation: `microEquiv === floor(amount / 10^k) * 10^k`.
        const scale = 10n ** BigInt(6 - decimals);
        const truncated = (amount / scale) * scale;
        expect(microEquiv).toBe(truncated);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-FormatUsdcNeverRoundsUpNegative ──────────────────────────────
  //
  // Production `formatUSDC` handles negative amounts by negating then
  // prepending `'-'`. The truncation contract for n < 0 is symmetric:
  // `|reconstructed| === floor(|amount| / 10^k) * 10^k` — i.e. the absolute
  // value never gains magnitude, just like the non-negative case.
  //
  // Why it matters (P5 R1 cross-model fix): the original property covered
  // only n ≥ 0. A locale-aware regression that "rounds toward more negative"
  // for display purposes (showing the user a more pessimistic balance) would
  // pass the non-negative property but break the symmetric one.
  //
  // SCOPE DELEGATION (P5 R2 NF2): this property tests ABSOLUTE-MAGNITUDE
  // truncation only — it does NOT verify the leading minus sign is present.
  // A regression that drops the `-` prefix entirely (`-1.50` → `1.50`) would
  // pass this property because the strip-and-reconstitute path is symmetric.
  // Sign correctness is delegated to `format.test.ts` example tests
  // (`expect(formatUSDC(-1_500_000n)).toBe('-1.50')`). The two layers compose:
  // example tests fix the surface; property test fixes the magnitude algebra.

  it('INV-FormatUsdcNeverRoundsUpNegative — |reconstructed| === floor-truncate(|amount|) for n < 0', () => {
    const arbNegative = fc.bigInt({ min: -1_000_000_000_000n, max: -1n });
    fc.assert(
      fc.property(arbNegative, fc.constantFrom<2 | 6>(2, 6), (amount, decimals) => {
        const out = formatUSDC(amount, decimals);
        // Output is "-W.FFF...". Strip the leading '-' before reconstituting.
        const stripped = out.startsWith('-') ? out.slice(1) : out;
        const [whole = '0', frac = ''] = stripped.split('.');
        const reconstituted = BigInt(whole + frac);
        const scale = 10n ** BigInt(6 - decimals);
        const microEquiv = reconstituted * scale;
        const absAmount = -amount;
        const truncated = (absAmount / scale) * scale;
        expect(microEquiv).toBe(truncated);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-FormatUsdcSeams ──────────────────────────────────────────────
  //
  // Boundary-density supplement to INV-FormatUsdcNeverRoundsUp. With 100
  // random runs over a 10^12 BigInt range, fast-check's boundary bias hits
  // 0n / 1n / max but rarely lands within ±5 of internal precision seams
  // (multiples of 10_000n for 2 decimals, of 1n for 6 decimals).
  //
  // Why it matters (P5 R1 cross-model fix): a regression that ONLY rounds
  // up at exact 1-cent boundaries (e.g., `1_000_000n → "1.01"` instead of
  // `"1.00"`) would have ~0.1% probability per run of being caught by
  // INV-FormatUsdcNeverRoundsUp. This explicit table guarantees the seams
  // are hit on every run.

  it('INV-FormatUsdcSeams — exact precision-boundary values truncate correctly', () => {
    const seams: Array<[bigint, 2 | 6]> = [
      [9_999n, 2], // just-below 1-cent → "0.00"
      [10_000n, 2], // exactly 1-cent → "0.01"
      [10_001n, 2], // just-above 1-cent → "0.01"
      [999_999n, 2], // just-below 1-USDC → "0.99"
      [1_000_000n, 2], // exactly 1-USDC → "1.00"
      [1_005_000n, 2], // documented half-cent example → "1.00" (truncates, NOT rounds)
      [1_999_999n, 2], // just-below 2-USDC → "1.99"
      [1n, 6], // smallest positive → "0.000001"
      [999_999n, 6], // just-below 1-USDC at 6-dp → "0.999999"
    ];
    for (const [amount, decimals] of seams) {
      const out = formatUSDC(amount, decimals);
      const [whole = '0', frac = ''] = out.split('.');
      const reconstituted = BigInt(whole + frac);
      const scale = 10n ** BigInt(6 - decimals);
      const microEquiv = reconstituted * scale;
      const truncated = (amount / scale) * scale;
      expect(microEquiv).toBe(truncated);
    }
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
