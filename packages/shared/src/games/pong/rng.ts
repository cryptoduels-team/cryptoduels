/**
 * mulberry32 — deterministic seedable PRNG.
 *
 * 32-bit xorshift variant. Cross-engine identical output (V8, JavaScriptCore,
 * Hermes) given the same seed — server and client must agree on serve
 * direction without exchanging the result.
 *
 * NOT cryptographic. Used only for cosmetic per-serve randomness; the seed
 * itself is public (broadcast in `pong:game_start`). Authoritative server
 * makes seed-prediction useless for cheating.
 *
 * 32-bit overflow is handled with `>>> 0` rather than BigInt — the algorithm
 * relies on Math.imul wraparound semantics that BigInt would break.
 *
 * Reference: Tommy Ettinger / Emanuele Feronato 2026 article.
 */

/**
 * Build a deterministic random function bound to a seed.
 *
 * @param seed - 32-bit unsigned integer. Any number is accepted; values
 *   outside [0, 2^32) are wrapped by the internal `>>> 0` casts.
 * @returns A nullary function that yields the next sample in [0, 1) on each
 *   call. The function carries mutable internal state; do NOT share an
 *   instance across simulation contexts that must stay independent.
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}
