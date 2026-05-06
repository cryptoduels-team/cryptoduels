/**
 * Property-based invariants for `CryptoRandom` — §4.4 of `docs/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests `cryptoRandomInt` (rejection-sampled bias-free) and
 * `cryptoRandomFloat` / `cryptoRandomSignedFloat` (Uint32 / 2^32 strict bound).
 *
 * @security Math.random() is FORBIDDEN in CryptoDuels — it is predictable.
 *   Anywhere user-visible randomness affects perceived fairness (animation
 *   easing, decoy variation, reveal timing), the result MUST come from
 *   crypto.getRandomValues. The functions under test are the only sanctioned
 *   randomness primitives in the web client. A bias regression would let a
 *   crafted observer infer the byte stream and de-anonymize the user.
 */

import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cryptoRandomFloat, cryptoRandomInt, cryptoRandomSignedFloat } from './random';

describe('CryptoRandom · property-based invariants', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ─── INV-CryptoRandomIntInRange ───────────────────────────────────────
  //
  // For every max ∈ [1, 256] and every byte stream that eventually emits a
  // value below the rejection limit, `cryptoRandomInt(max)` returns a
  // value in `[0, max)`.
  //
  // Why it matters: the function is used for bounded selections (decoy
  // index, animation phase). A regression that dropped the modulo (e.g.,
  // returning the raw byte) would break the bound contract on max < 256.
  //
  // Implementation note: we feed a deterministic byte ALREADY CLAMPED to
  // be < limit so the function returns on the first call. The bias-free
  // rejection logic is covered separately in INV-CryptoRandomIntBiasFree.

  it('INV-CryptoRandomIntInRange — result ∈ [0, max) for max ∈ [1, 256]', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 256 }),
        fc.integer({ min: 0, max: 255 }),
        (max, rawByte) => {
          // Rejection limit: for max=6, limit=252 (256 - 256%6 = 252).
          // For max=256, limit=256 (no rejection ever needed).
          const limit = max === 256 ? 256 : 256 - (256 % max);
          // Clamp to a value strictly below limit so the loop exits on call 1.
          const safeByte = limit === 0 ? 0 : rawByte % limit;
          vi.stubGlobal('crypto', {
            getRandomValues: vi.fn((arr: Uint8Array) => {
              arr[0] = safeByte;
              return arr;
            }),
          });
          const result = cryptoRandomInt(max);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThan(max);
        },
      ),
      { numRuns: 100 },
    );
  });

  // ─── INV-CryptoRandomIntBiasFree ──────────────────────────────────────
  //
  // The rejection-sampling loop SKIPS bytes >= the rejection limit and
  // re-samples. For max=6, limit=252 — bytes 252, 253, 254, 255 must
  // each cause one extra call to `crypto.getRandomValues`.
  //
  // Why it matters: a regression that removed the `do { ... } while
  // (val >= limit)` and emitted `byte % max` directly would BIAS the
  // distribution — values 0..3 would be slightly more probable than 4..5
  // because 256 = 6*42 + 4 leaves a remainder of 4 extra "0..3" buckets.
  //
  // The test is deterministic-byte-stream based (not fast-check) because
  // bias-freedom is a structural property of the algorithm, not of any
  // single sample. We assert the skip count, not a statistical property.

  it('INV-CryptoRandomIntBiasFree — bytes ≥ limit cause re-sampling, not modulo bias', () => {
    let callCount = 0;
    // Sequence: 252, 253, 254, 255 (all rejected, ≥ limit=252) then 11 (accepted, 11 % 6 = 5).
    const sequence = [252, 253, 254, 255, 11];
    vi.stubGlobal('crypto', {
      getRandomValues: vi.fn((arr: Uint8Array) => {
        // biome-ignore lint/style/noNonNullAssertion: sequence is bounded by callCount %
        arr[0] = sequence[callCount++ % sequence.length]!;
        return arr;
      }),
    });
    const result = cryptoRandomInt(6);
    expect(result).toBe(5); // 11 % 6 = 5
    // 4 rejections + 1 acceptance = exactly 5 calls
    expect(callCount).toBe(5);
  });

  // ─── INV-CryptoRandomFloatStrictBound ─────────────────────────────────
  //
  // Even when `crypto.getRandomValues` returns the maximal Uint32 value
  // (`0xFFFFFFFF`), the result is STRICTLY less than 1. This is the
  // off-by-one defense against `Uint32 / 0xFFFFFFFF === 1.0`.
  //
  // Pattern from P4.4 (Sonnet R2-4): empirical 1000-iter tests have ~1/2^32
  // probability of hitting 0xFFFFFFFF naturally. We force it deterministically.
  //
  // Why it matters: a divisor regression `0x100000000 → 0xFFFFFFFF` would
  // make `cryptoRandomFloat()` occasionally return exactly 1.0 — and any
  // caller computing `floor(rand * N)` on the boundary gets `N` instead of
  // `[0, N)`. The signed variant inherits the same bound: must stay < 0.5.

  it('INV-CryptoRandomFloatStrictBound — strict < 1 (and signed < 0.5) at Uint32 max', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: vi.fn((arr: Uint32Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = 0xff_ff_ff_ff;
        return arr;
      }),
    });
    for (let i = 0; i < 100; i++) {
      const u = cryptoRandomFloat();
      expect(u).toBeLessThan(1); // strict — divisor regression breaks here
      expect(u).toBeGreaterThan(0.999_999_99);
    }
    const signed = cryptoRandomSignedFloat();
    expect(signed).toBeLessThan(0.5); // strict
    expect(signed).toBeGreaterThanOrEqual(-0.5);
  });
});
