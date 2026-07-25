/**
 * Property + example tests for `safeCompare` — security-sensitive utility.
 *
 * The function MUST be constant-time across BOTH length distribution and
 * content distribution. Engram #1712 documented the legacy length-mismatch
 * timing oracle: a `return false` short-circuit on length inequality leaked
 * "wrong length" vs "wrong value, right length" via response latency.
 *
 * These tests pin:
 *   - Functional equivalence with `===` (the trivial reference impl).
 *   - No `RangeError` on length-mismatched inputs (the symptom of forgetting
 *     to handle unequal lengths before calling `timingSafeEqual`).
 *   - Reflexivity, symmetry, unicode safety, DoS-resistance smoke.
 *
 * The actual "constant-time over length" guarantee is a STRUCTURAL property
 * of the implementation (hash both inputs to a fixed-size digest, then
 * `timingSafeEqual` on the digests) — verified by code review at PR time.
 * Tests here verify the functional contract that the implementation must
 * uphold; if the contract holds, the timing oracle is closed.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { safeCompare } from './safe-compare.js';

describe('safeCompare', () => {
  describe('functional contract — equivalence with strict equality', () => {
    it('equal non-empty strings → true', () => {
      expect(safeCompare('abc', 'abc')).toBe(true);
    });

    it('different strings of same length → false', () => {
      expect(safeCompare('abc', 'abd')).toBe(false);
    });

    it('equal empty strings → true', () => {
      expect(safeCompare('', '')).toBe(true);
    });

    it('typical SIWE nonce (32-char hex) — match → true', () => {
      const nonce = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
      expect(safeCompare(nonce, nonce)).toBe(true);
    });

    it('typical SIWE nonce (32-char hex) — single bit diff → false', () => {
      const a = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
      const b = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d7';
      expect(safeCompare(a, b)).toBe(false);
    });
  });

  describe('length-mismatch handling — must NOT throw', () => {
    it('shorter vs longer → false without throwing', () => {
      expect(() => safeCompare('short', 'much-longer-string')).not.toThrow();
      expect(safeCompare('short', 'much-longer-string')).toBe(false);
    });

    it('longer vs shorter → false without throwing', () => {
      expect(() => safeCompare('much-longer-string', 'short')).not.toThrow();
      expect(safeCompare('much-longer-string', 'short')).toBe(false);
    });

    it('empty vs non-empty → false without throwing', () => {
      expect(() => safeCompare('', 'x')).not.toThrow();
      expect(safeCompare('', 'x')).toBe(false);
    });

    it('non-empty vs empty → false without throwing', () => {
      expect(() => safeCompare('x', '')).not.toThrow();
      expect(safeCompare('x', '')).toBe(false);
    });

    it('1-byte vs 1KB → false without throwing (DoS-resistance smoke)', () => {
      const huge = 'x'.repeat(1024);
      expect(() => safeCompare('a', huge)).not.toThrow();
      expect(safeCompare('a', huge)).toBe(false);
    });
  });

  describe('multi-byte / unicode safety', () => {
    it('same multi-byte string → true', () => {
      // Precomposed e-acute (U+00E9) on both sides — same bytes.
      const a = 'café'; // "café"
      const b = 'café'; // "café"
      expect(safeCompare(a, b)).toBe(true);
    });

    it('visually similar but distinct unicode encodings → false', () => {
      // U+0065 + U+0301 (e + combining acute) vs U+00E9 (precomposed).
      // Both render visually as "café" but have different byte sequences.
      const combining = 'café';
      const precomposed = 'café';
      expect(combining).not.toBe(precomposed); // sanity: inputs differ
      expect(safeCompare(combining, precomposed)).toBe(false);
    });
  });

  describe('property — ∀(a, b) safeCompare(a, b) === (a === b)', () => {
    it('arbitrary ASCII pairs', () => {
      fc.assert(
        fc.property(fc.string(), fc.string(), (a, b) => {
          expect(safeCompare(a, b)).toBe(a === b);
        }),
        { numRuns: 200 },
      );
    });

    it('arbitrary unicode pairs (grapheme units)', () => {
      // fast-check 4 dropped `fullUnicodeString`; use `string({ unit })`
      // with a unicode-spanning arbitrary instead.
      const unicodeStringArb = fc.string({ unit: 'grapheme' });
      fc.assert(
        fc.property(unicodeStringArb, unicodeStringArb, (a, b) => {
          expect(safeCompare(a, b)).toBe(a === b);
        }),
        { numRuns: 100 },
      );
    });

    it('always reflexive — safeCompare(s, s) === true', () => {
      fc.assert(
        fc.property(fc.string(), (s) => {
          expect(safeCompare(s, s)).toBe(true);
        }),
        { numRuns: 100 },
      );
    });

    it('hex nonce arbitrary length pairs', () => {
      // SIWE nonces are hex strings. Build hex arbitraries explicitly since
      // fast-check 4 removed the dedicated `hexaString` helper.
      const HEX_CHARS = '0123456789abcdef'.split('');
      const hexArb = fc
        .array(fc.constantFrom(...HEX_CHARS), { minLength: 0, maxLength: 64 })
        .map((arr) => arr.join(''));
      fc.assert(
        fc.property(hexArb, hexArb, (a, b) => {
          expect(safeCompare(a, b)).toBe(a === b);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('symmetry — safeCompare(a, b) === safeCompare(b, a)', () => {
    it('arbitrary inputs symmetric', () => {
      fc.assert(
        fc.property(fc.string(), fc.string(), (a, b) => {
          expect(safeCompare(a, b)).toBe(safeCompare(b, a));
        }),
        { numRuns: 200 },
      );
    });
  });
});
