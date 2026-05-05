/**
 * Property-based invariant tests for `NonceManager` — executable §1.5-§1.7
 * of `docs/SIWE-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Companion to `siwe.property.test.ts` (verifier-level §1.1-§1.4) and
 * `nonce.test.ts` (example-based canonical cases).
 *
 * Properties covered here (manager-level):
 *   INV-SingleUse           — consume(n) returns true once; subsequent calls false
 *   INV-TTL                 — consume(n) returns false past the 5-minute window
 *   INV-UniqueGeneration    — generate() collision-free across N invocations
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';

const NONCE_TTL_MS = 5 * 60 * 1000;

// Suppress logger output across property iterations.
vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

let manager: NonceManager;

beforeEach(() => {
  manager = new NonceManager();
});

afterEach(() => {
  manager.stop();
  vi.useRealTimers();
});

// RAII-style helper: each property iteration spins a fresh NonceManager and
// guarantees `stop()` runs even if assertions throw. Without this, the 1-min
// `setInterval` in NonceManager.start() would leak per iteration.
function withManager<T>(fn: (m: NonceManager) => T): T {
  const local = new NonceManager();
  try {
    return fn(local);
  } finally {
    local.stop();
  }
}

// ─── INV-SingleUse ─────────────────────────────────────────────────────
// Constitution §1.5 — replay protection. Once consumed, a nonce can NEVER
// authenticate again, regardless of TTL window remaining.

describe('INV-SingleUse — consume(n) succeeds at most once', () => {
  it('arbitrary N (1..50): generate N, consume all → all true; consume again → all false', () => {
    // Fresh manager per iteration: prior nonces would otherwise survive
    // across runs and starve the property of independence.
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), (count) => {
        withManager((local) => {
          const nonces = Array.from({ length: count }, () => local.generate());

          // First wave — every nonce is fresh and within TTL.
          const firstWave = nonces.map((n) => local.consume(n));
          expect(firstWave.every((r) => r === true)).toBe(true);

          // Second wave — every nonce was consumed. Replay attempt MUST fail.
          // Strict count assertion (anti-pattern #8): a buggy implementation
          // that returned `true` once more would satisfy `.some()` but break
          // `.every()` over the entire wave.
          const secondWave = nonces.map((n) => local.consume(n));
          expect(secondWave.every((r) => r === false)).toBe(true);
        });
      }),
      { numRuns: 25 },
    );
  });

  it('after consume(n), has(n) is false (storage is cleared, not just flagged)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (count) => {
        withManager((local) => {
          const nonces = Array.from({ length: count }, () => local.generate());
          for (const n of nonces) local.consume(n);
          // has() probing must NOT resurrect a consumed nonce. The store is
          // the single source of truth for replay rejection.
          expect(nonces.every((n) => local.has(n) === false)).toBe(true);
          expect(local.size).toBe(0);
        });
      }),
      { numRuns: 15 },
    );
  });
});

// ─── INV-TTL ───────────────────────────────────────────────────────────
// Constitution §1.6 — fresh-only. Past 5 minutes, a nonce is rejected
// even if never consumed.

describe('INV-TTL — consume(n) returns false past 5-minute window', () => {
  it('any age > TTL → consume(n) === false (uniformly)', () => {
    // Age slightly past TTL (1ms..1h beyond) — bounded so test stays fast.
    const ageBeyondTtlArb = fc.integer({ min: 1, max: 60 * 60 * 1000 });

    fc.assert(
      fc.property(ageBeyondTtlArb, (extraAge) => {
        vi.useFakeTimers();
        try {
          withManager((local) => {
            const n = local.generate();
            vi.advanceTimersByTime(NONCE_TTL_MS + extraAge);
            expect(local.consume(n)).toBe(false);
            // has() must agree — TTL is the single semantic for freshness.
            expect(local.has(n)).toBe(false);
          });
        } finally {
          vi.useRealTimers();
        }
      }),
      { numRuns: 25 },
    );
  });

  it('any age <= TTL → consume(n) === true (boundary respected)', () => {
    // Anything from 0ms up to exactly TTL must still validate.
    const ageWithinTtlArb = fc.integer({ min: 0, max: NONCE_TTL_MS });

    fc.assert(
      fc.property(ageWithinTtlArb, (age) => {
        vi.useFakeTimers();
        try {
          withManager((local) => {
            const n = local.generate();
            vi.advanceTimersByTime(age);
            expect(local.consume(n)).toBe(true);
          });
        } finally {
          vi.useRealTimers();
        }
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-UniqueGeneration ──────────────────────────────────────────────
// Constitution §1.7 — collision-resistance. 16 random bytes ⇒ 2^128
// preimages; collisions across thousands of generations are statistically
// impossible. The test pins this assumption against the implementation.

describe('INV-UniqueGeneration — generate() never returns a duplicate', () => {
  it('N generations (N up to 1000) → Set size equals N', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000 }), (count) => {
        withManager((local) => {
          const seen = new Set<string>();
          for (let i = 0; i < count; i++) seen.add(local.generate());
          // Strict size check (anti-pattern #8): a regression to a counter
          // or sequential generator would still pass `seen.size > 0` but
          // break this exact equality.
          expect(seen.size).toBe(count);
        });
      }),
      { numRuns: 5 },
    );
  });

  it('every generated nonce matches the documented format /^[0-9a-f]{32}$/', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (count) => {
        withManager((local) => {
          for (let i = 0; i < count; i++) {
            const n = local.generate();
            // Pins the format contract — the SIWE message embeds the nonce
            // verbatim, so a regression that returned base64 or hex of a
            // different length would silently break clients that parse it.
            expect(n).toMatch(/^[0-9a-f]{32}$/);
          }
        });
      }),
      { numRuns: 10 },
    );
  });
});
