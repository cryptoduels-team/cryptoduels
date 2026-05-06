/**
 * Property-based invariants for `UrlParamValidators` — §4.3 of `docs/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests `validateGameId`, `validateTierId`, and `validateDuelId` — the
 * boundary that filters URL params before they reach app routing. Any
 * non-canonical input (NaN, negatives, decimals, scientific notation,
 * unknown game IDs, out-of-range tiers) MUST coerce to `null` so the
 * router can fall back to the lobby.
 *
 * @security A bypass here lets a crafted URL plant a non-existent gameId
 *   into routing state, where `getGame(undefined)` would propagate to a
 *   plugin-resolution crash. The validators are the FIRST gate.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateDuelId, validateGameId, validateTierId } from './validate-params';

// Letter-only arbitrary — guaranteed non-numeric. Avoids fc.string().filter(...)
// skip-budget exhaustion (P4.4 trap). The letter pool is stable ASCII.
const arbNonNumeric = fc.stringMatching(/^[a-z!@#_-]{1,20}$/);

describe('UrlParamValidators · property-based invariants', () => {
  // ─── INV-ValidatorsRejectNonNumeric ───────────────────────────────────
  //
  // For every non-numeric string s, all three validators return null.
  //
  // Why it matters: garbage input from a hand-crafted URL ('?game=abc&tier=xyz')
  // must NEVER coerce to NaN-as-id and reach `getGame(NaN)`. A regression
  // that dropped the `Number.isInteger` check would let `Number('1e5')`
  // pass as `100000` and then crash on registry lookup.

  it('INV-ValidatorsRejectNonNumeric — non-numeric string → null for all three', () => {
    fc.assert(
      fc.property(arbNonNumeric, (s) => {
        expect(validateGameId(s)).toBeNull();
        expect(validateTierId(s)).toBeNull();
        expect(validateDuelId(s)).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-ValidatorsRejectNumericLooking ───────────────────────────────
  //
  // The marquee threat the validators must reject: strings that LOOK like
  // numbers and are accepted by `Number()` but fall outside the canonical
  // non-negative integer form. `Number(' 0 ') === 0`, `Number('1e5') === 100000`,
  // `Number('+3') === 3`, `Number('1_000') === NaN`, `Number('1.0') === 1`.
  //
  // Why this exists as a separate `it()` block (P5 R1 cross-model fix): the
  // `arbNonNumeric` arbitrary above is restricted to letter-and-punctuation
  // strings so it cannot generate digits — by construction it cannot exercise
  // the `Number()` coercion path that the production code's regression
  // scenario calls out. Without this block, a fix that dropped the regex
  // pattern check (or the `Number.isInteger` guard) would silently survive
  // because the test arbitrary cannot generate a counterexample.
  //
  // The list below is the explicit threat catalogue. Adding entries is welcome
  // when new edge cases surface.

  it('INV-ValidatorsRejectNumericLooking — numeric-like strings → null for all three', () => {
    const numericLooking = [
      ' ', // whitespace only — Number(' ') === 0 BYPASSES naive validators (P5 R1 bug)
      '  ',
      '\t',
      '\n',
      ' 0 ', // padded zero — Number(' 0 ') === 0 → routes to game 0 (coin-flip) (P5 R1 bug)
      ' 3 ',
      ' 1 ',
      '+3', // explicit-positive sign — Number('+3') === 3
      '-1', // negative — should reject for game/tier/duel
      '1e5', // scientific notation — Number('1e5') === 100000
      '1e2',
      '1.5', // decimal — Number.isInteger(1.5) === false (already covered, defensive)
      '1.0', // decimal-but-integer-value — Number.isInteger(1.0) === true; tier/game/duel must reject anyway
      '01', // leading zero — Number('01') === 1, not canonical
      '007',
      '0b101', // binary literal — Number('0b101') === 5
      '0x5', // hex literal — Number('0x5') === 5
      '1_000', // underscore-separated — Number('1_000') === NaN, but defensive
      '', // empty (covered by null checks but defensive)
      '1.2.3', // multi-dot
      '∞',
      'NaN',
      'Infinity',
      // R2 NF1 — length-cap threats (validateDuelId previously accepted these).
      // Realistic on-chain IDs fit in uint64 (20 digits); 21+ rejected.
      `1${'0'.repeat(20)}`, // 21 digits — exceeds cap
      '9'.repeat(21), // 21 digits all-nine
      '1'.repeat(50), // 50 digits — pathological
    ];
    for (const s of numericLooking) {
      expect(validateGameId(s)).toBeNull();
      expect(validateTierId(s)).toBeNull();
      expect(validateDuelId(s)).toBeNull();
    }
  });

  // ─── INV-ValidateTierIdRange ──────────────────────────────────────────
  //
  // For every integer n ∈ [-50, 50], validateTierId(String(n)) returns:
  //   - the integer n iff 1 ≤ n ≤ 6
  //   - null otherwise
  //
  // Why it matters: tiers are 1-indexed and bounded by docs/ECONOMY.md.
  // A regression that swapped to `id < MIN || id > MAX` (instead of
  // `< MIN_TIER_ID || > MAX_TIER_ID` against the canonical constants)
  // would silently let tier=0 or tier=7 through, breaking the assumption
  // baked into the matchmaking queue logic.

  it('INV-ValidateTierIdRange — accept ⇔ integer in [1, 6]', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 50 }), (n) => {
        const result = validateTierId(String(n));
        if (n >= 1 && n <= 6) {
          expect(result).toBe(n);
        } else {
          expect(result).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-ValidateGameIdAgainstRegistry ────────────────────────────────
  //
  // For every integer n ∈ [-10, 50], validateGameId(String(n)) returns:
  //   - the integer n iff `getGame(n)` is defined (currently 0..4)
  //   - null otherwise
  //
  // Why it matters: gameId routes the user to a specific game plugin.
  // An unregistered ID must NEVER reach the plugin loader. The registry
  // currently maps {0: coin-flip, 1: dice, 2: higher-lower, 3: chess,
  // 4: pong}. A regression that dropped the `if (!getGame(id)) return null`
  // gate (e.g., to "support unknown games gracefully") would propagate
  // undefined to the duel UI as a crash.

  it('INV-ValidateGameIdAgainstRegistry — accept ⇔ id registered (currently 0..4)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10, max: 50 }), (n) => {
        const result = validateGameId(String(n));
        // Registry covers 0..4 inclusive at the time of writing — if a new
        // plugin is added, this test will FAIL and force the constitution
        // to be updated alongside the registry. Intentional coupling.
        if (n >= 0 && n <= 4) {
          expect(result).toBe(n);
        } else {
          expect(result).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });
});
