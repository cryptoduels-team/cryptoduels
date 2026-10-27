/**
 * Property-based invariants for `UrlParamValidators` — §4.3 of `docs/constitutions/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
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
import { getGame } from '@/games/registry';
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
    // Threat catalogue grouped by bypass class. Adding entries: place into
    // the matching group; if a new category emerges, create a new group.
    // The grouping makes it easier to audit completeness — "do we cover
    // every Number()-coercion bypass class?" — than a flat list does.
    const numericLooking = [
      // Whitespace — Number(' ') === 0 bypasses naive validators (P5 R1 bug)
      ' ',
      '  ',
      '\t',
      '\n',
      // Padded integers — Number(' 0 ') === 0, Number(' 3 ') === 3 (P5 R1 bug)
      ' 0 ',
      ' 3 ',
      ' 1 ',
      // Explicit-sign prefix — Number('+3') === 3
      '+3',
      '-1',
      // Scientific notation — Number('1e5') === 100000
      '1e5',
      '1e2',
      // Decimal-with-fraction — Number.isInteger guards but defensive
      '1.5',
      '1.0',
      // Leading zeros — Number('01') === 1, not canonical
      '01',
      '007',
      // Base prefixes — Number('0b101') === 5, Number('0x5') === 5
      '0b101',
      '0x5',
      // Underscore separators — Number('1_000') === NaN, defensive
      '1_000',
      // Sentinels & special tokens
      '',
      '1.2.3',
      '∞',
      'NaN',
      'Infinity',
      // Length-cap bypass (P5 R2 NF1) — uint64 max is 20 digits; 21+ rejected
      `1${'0'.repeat(20)}`,
      '9'.repeat(21),
      '1'.repeat(50),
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
  // Why it matters: tiers are 1-indexed and bounded by docs/product/ECONOMY.md.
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

  it('INV-ValidateGameIdAgainstRegistry — accept ⇔ id registered', () => {
    // Derived from the registry, not hardcoded: the previous 0..4 literal went
    // stale when Rock Paper Scissors was added, and nothing noticed because this
    // suite was excluded from every run.
    const registered = Array.from({ length: 64 }, (_, i) => i).filter(
      (id) => getGame(id) !== undefined,
    );
    expect(registered.length).toBeGreaterThan(0);

    fc.assert(
      fc.property(fc.integer({ min: -10, max: 63 }), (n) => {
        const result = validateGameId(String(n));
        // The invariant is registry-derived: whatever the registry accepts,
        // validateGameId accepts; whatever it rejects, validateGameId rejects.
        if (registered.includes(n)) {
          expect(result).toBe(n);
        } else {
          expect(result).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });
});
