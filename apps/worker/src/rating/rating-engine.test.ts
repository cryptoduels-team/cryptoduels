/**
 * ELO rating engine — pure functions pinning the exact formula shipped in v1.
 *
 * Formula (odd/tasks/elo-rating-engine.md T1):
 *   expected(ra, rb) = 1 / (1 + 10^((rb - ra) / 400))
 *   Δ = round(K * (scoreA - expected))   (rounded ONCE, shared by both players)
 *   ra2 = ra + Δ ; rb2 = rb - Δ
 *
 * K = 32 (standard ELO; rationale in rating-engine.ts). Ratings are integers;
 * new players start at DEFAULT_RATING = 1500 — the same value the dynamic
 * pairing window already falls back to (atomic-pair.lua RATING_FALLBACK), so
 * an unknown player is indistinguishable from a never-rated one by design.
 *
 * ECONOMIC NOTE: docs/product/ECONOMY.md defines only the fee formula
 * (pot/feeBps/prize); it has no rating or K-factor convention, so the
 * standard ELO formula applies unmodified.
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RATING,
  expectedScore,
  K_FACTOR,
  MAX_RATING,
  MIN_RATING,
  updateRatings,
} from './rating-engine.js';

describe('expectedScore', () => {
  it('equal ratings → 0.5', () => {
    expect(expectedScore(1500, 1500)).toBe(0.5);
  });

  it('400-point advantage → 1/(1+10^-1) ≈ 0.9091', () => {
    expect(expectedScore(1900, 1500)).toBeCloseTo(1 / 1.1, 10);
  });

  it('symmetric: expected(a,b) + expected(b,a) = 1', () => {
    expect(expectedScore(1200, 1700) + expectedScore(1700, 1200)).toBeCloseTo(1, 10);
  });

  it('extreme gap approaches 0 and 1 without breaking', () => {
    expect(expectedScore(1500, 2500)).toBeLessThan(0.01);
    expect(expectedScore(2500, 1500)).toBeGreaterThan(0.99);
    expect(expectedScore(1500, 2500) + expectedScore(2500, 1500)).toBeCloseTo(1, 8);
  });
});

describe('updateRatings', () => {
  it('equal 1500s, decisive win → ±K/2 (16 points with K=32)', () => {
    const { ra2, rb2 } = updateRatings(1500, 1500, 1);
    expect(ra2).toBe(1516);
    expect(rb2).toBe(1484);
  });

  it('decisive loss → the mirror image', () => {
    const { ra2, rb2 } = updateRatings(1500, 1500, 0);
    expect(ra2).toBe(1484);
    expect(rb2).toBe(1516);
  });

  it('decisive win over a 400-point underdog → Δ = round(K*(1-1/1.1)) = 3', () => {
    // 32 * (1 - 10/11) = 32/11 = 2.909… → 3
    const { ra2, rb2 } = updateRatings(1900, 1500, 1);
    expect(ra2).toBe(1903);
    expect(rb2).toBe(1497);
  });

  it('underdog upset → full swing for the winner, mirror for the loser', () => {
    // 32 * (1 - 10/11) on the expected side: 32 * (1 - 1/11) = 320/11 = 29.09 → 29
    const { ra2, rb2 } = updateRatings(1500, 1900, 1);
    expect(ra2).toBe(1529);
    expect(rb2).toBe(1871);
  });

  it('K factor is pinned: one point of rating per 1/32 of a win at equal ratings', () => {
    // K=32 → a win between equals moves 16 points, so Δ/K = 0.5.
    expect(Math.abs(updateRatings(1500, 1500, 1).ra2 - 1500) / K_FACTOR).toBe(0.5);
  });

  it('DEFAULT_RATING is the window fallback the Lua already uses', () => {
    expect(DEFAULT_RATING).toBe(1500);
  });

  it('draw between equal ratings → no change', () => {
    const { ra2, rb2 } = updateRatings(1500, 1500, 0.5);
    expect(ra2).toBe(1500);
    expect(rb2).toBe(1500);
  });

  it('draw between unequal ratings → higher-rated drops, lower-rated rises, equal magnitude', () => {
    // 32 * (0.5 - 1/1.1) = -13.0909… → -13
    const { ra2, rb2 } = updateRatings(1900, 1500, 0.5);
    expect(ra2).toBe(1887);
    expect(rb2).toBe(1513);
  });

  it('returns integers', () => {
    const { ra2, rb2 } = updateRatings(1487, 1633, 1);
    expect(Number.isInteger(ra2)).toBe(true);
    expect(Number.isInteger(rb2)).toBe(true);
  });

  it('clamps to the documented [100, 3000] bounds (conservation breaks only here)', () => {
    // Upper: 2990 + 16 would be 3006.
    const hi = updateRatings(2990, 2990, 1);
    expect(hi.ra2).toBe(MAX_RATING);
    expect(hi.rb2).toBe(2974);
    // Lower: 110 − 16 would be 94.
    const lo = updateRatings(110, 110, 0);
    expect(lo.ra2).toBe(MIN_RATING);
    expect(lo.rb2).toBe(126);
  });
});
