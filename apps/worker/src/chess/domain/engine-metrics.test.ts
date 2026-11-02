import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeMoveMetrics, evaluateEngineDetection } from './engine-metrics.js';

// ── Config used by all tests ────────────────────────────────────────────

const ENGINE_CONFIG = {
  stdCplThreshold: 5, // cp
  cvThreshold: 0.2,
  minMovesForAnalysis: 5,
};

// ── 1. Human-like (strong) vs engine-like game ─────────────────────────

describe('engine detection', () => {
  it('engine-like game (tiny, near-uniform losses) is suspected with loose thresholds', () => {
    // Engine play: near-zero, near-identical CPL per move.
    const engineLosses = [1, 1, 2, 1, 1, 2, 1, 1];
    const metrics = computeMoveMetrics(engineLosses);

    expect(metrics.moves).toBe(8);
    expect(metrics.acpl).toBeCloseTo(1.25, 4);
    expect(metrics.stdCpl).toBeCloseTo(0.433, 4);
    expect(metrics.cv).toBeCloseTo(0.3464, 4);

    // With default config: stdCpl < 5 ✅ but cv 0.346 > 0.2 ❌ → not suspected.
    const verdict = evaluateEngineDetection(metrics, ENGINE_CONFIG);
    expect(verdict.engineSuspected).toBe(false);

    // With looser CV threshold: both signals fire → suspected.
    const looseConfig = { ...ENGINE_CONFIG, cvThreshold: 0.5 };
    const verdictLoose = evaluateEngineDetection(metrics, looseConfig);

    expect(verdictLoose.engineSuspected).toBe(true);
    expect(verdictLoose.reasons.length).toBe(2);
    expect(verdictLoose.reasons[0]).toContain('stdCPL');
    expect(verdictLoose.reasons[1]).toContain('CV');
  });

  it('human-like strong game is NOT suspected', () => {
    // Human GM: higher CPL with real variance.
    // Typical human game: [25, 30, 55, 40, 20, 80, 35, 50, 60, 30]
    const humanLosses = [25, 30, 55, 40, 20, 80, 35, 50, 60, 30];
    const metrics = computeMoveMetrics(humanLosses);
    const verdict = evaluateEngineDetection(metrics, ENGINE_CONFIG);

    expect(verdict.engineSuspected).toBe(false);
  });

  // ── 2. Inconsistent game (alternating 0 and 300) ────────────────────

  it('inconsistent game (alternating 0 and 300) is NOT suspected', () => {
    const inconsistent = [0, 300, 0, 300, 0, 300, 0, 300];
    const metrics = computeMoveMetrics(inconsistent);
    const verdict = evaluateEngineDetection(metrics, ENGINE_CONFIG);

    // acpl = 150, stdCpl = 150, cv = 1.0
    expect(metrics.acpl).toBe(150);
    expect(metrics.stdCpl).toBe(150);
    expect(metrics.cv).toBe(1);
    expect(verdict.engineSuspected).toBe(false);
  });

  // ── 3. All-zero losses ─────────────────────────────────────────────

  it('all-zero losses: acpl=0, stdCpl=0, cv=null (exactly)', () => {
    const zeroLosses = [0, 0, 0, 0, 0];
    const metrics = computeMoveMetrics(zeroLosses);

    expect(metrics.acpl).toBe(0);
    expect(metrics.stdCpl).toBe(0);
    expect(metrics.cv).toBe(null);
    // cv must be exactly null, not Infinity or NaN
    expect(metrics.cv).not.toBe(Infinity);
    expect(metrics.cv).not.toBeNaN();
  });

  // ── 4. Throws on invalid input ─────────────────────────────────────

  it('throws on empty array', () => {
    expect(() => computeMoveMetrics([])).toThrow('computeMoveMetrics: empty input');
  });

  it('throws on NaN', () => {
    expect(() => computeMoveMetrics([1, NaN, 3])).toThrow('computeMoveMetrics: NaN at index 1');
  });

  it('throws on Infinity', () => {
    expect(() => computeMoveMetrics([1, Infinity, 3])).toThrow(
      'computeMoveMetrics: non-finite value',
    );
  });

  it('throws on negative value', () => {
    expect(() => computeMoveMetrics([1, -5, 3])).toThrow('computeMoveMetrics: negative CPL');
  });

  // ── 5. Min-moves guard ─────────────────────────────────────────────

  it('tiny engine-like game below minMovesForAnalysis is NOT suspected', () => {
    // 2 moves, near-zero losses — would be engine-like if we had enough moves.
    const tinyEngine = [0, 1];
    const metrics = computeMoveMetrics(tinyEngine);
    const verdict = evaluateEngineDetection(metrics, ENGINE_CONFIG);

    expect(verdict.engineSuspected).toBe(false);
    expect(verdict.reasons[0]).toContain('statistical noise');
  });

  // ── 6. Boundary: stdCpl exactly equal to threshold → NOT suspected ─

  it('stdCpl exactly equal to threshold is NOT suspected (strict <)', () => {
    // [5, 5, 5, 5, 5]: stdCpl=0 exactly, acpl=5, cv=0
    // Config where stdCplThreshold = 0 (boundary for the < check).
    // stdCpl (0) < threshold (0) → false (strict <).
    // cv (0) < 0.2 → true.
    // BOTH must fire, so engineSuspected = false.
    const knownMetrics = computeMoveMetrics([5, 5, 5, 5, 5]);
    const boundaryConfig = {
      stdCplThreshold: 0,
      cvThreshold: 0.2,
      minMovesForAnalysis: 5,
    };
    const verdict = evaluateEngineDetection(knownMetrics, boundaryConfig);

    expect(verdict.engineSuspected).toBe(false);
    expect(verdict.reasons).toContainEqual(expect.stringContaining('stdConsistent=false'));
  });

  // ── 7. Population vs sample standard deviation ─────────────────────

  it('uses population std (N), not sample std (N-1)', () => {
    // Series [2, 5, 3]:
    // mean = 10/3
    // population std = sqrt(((2-10/3)^2 + (5-10/3)^2 + (3-10/3)^2) / 3)
    //                = sqrt((1.7778 + 2.7778 + 0.1111) / 3)
    //                = sqrt(4.6667 / 3) = sqrt(1.5556) ≈ 1.2472
    // sample std would be sqrt(4.6667 / 2) = sqrt(2.3333) ≈ 1.5275

    const series = [2, 5, 3];
    const metrics = computeMoveMetrics(series);

    const mean = 10 / 3;
    const popStd = Math.sqrt(((2 - mean) ** 2 + (5 - mean) ** 2 + (3 - mean) ** 2) / 3);
    const sampleStd = Math.sqrt(((2 - mean) ** 2 + (5 - mean) ** 2 + (3 - mean) ** 2) / 2);

    expect(metrics.moves).toBe(3);
    expect(metrics.acpl).toBeCloseTo(mean, 6);
    expect(metrics.stdCpl).toBeCloseTo(popStd, 6);
    // Assert it does NOT equal the sample std (which would be wrong)
    expect(metrics.stdCpl).not.toBeCloseTo(sampleStd, 6);
  });

  // ── 8. Property-style test (fast-check) ─────────────────────────────

  it('cv is always >= 0 or null for finite non-negative inputs', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 2 }), (losses) => {
        const metrics = computeMoveMetrics(losses);
        if (metrics.acpl === 0) {
          expect(metrics.cv).toBe(null);
        } else {
          expect(typeof metrics.cv).toBe('number');
          expect(metrics.cv).toBeGreaterThanOrEqual(0);
          // cv = stdCpl / acpl, by definition
          expect(metrics.cv).toBeCloseTo(metrics.stdCpl / metrics.acpl, 10);
        }
      }),
    );
  });
});
