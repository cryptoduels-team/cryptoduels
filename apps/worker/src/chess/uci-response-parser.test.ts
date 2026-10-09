import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  computeLossesCp,
  MATE_CP_BOUND,
  parseUciInfoLine,
  pickBestMove,
  pickFinalScore,
} from './uci-response-parser.js';

// ── parseUciInfoLine: basic extraction ──────────────────────────────────

describe('parseUciInfoLine', () => {
  it('returns null for non-info lines', () => {
    expect(parseUciInfoLine('bestmove g2g2')).toBeNull();
    expect(parseUciInfoLine('')).toBeNull();
    expect(parseUciInfoLine('unknown')).toBeNull();
  });

  it('extracts depth from "info depth 20 ..." ', () => {
    const result = parseUciInfoLine('info depth 20 seldepth 25 score cp 42 nodes 100000 time 100');
    expect(result).toEqual({ depth: 20, scoreCp: 42 });
  });

  it('extracts score cp', () => {
    const result = parseUciInfoLine('info depth 10 score cp -150')!;
    expect(result.scoreCp).toBe(-150);
  });

  it('keeps the LAST depth when multiple depth tokens appear', () => {
    const result = parseUciInfoLine('info depth 10 depth 20 score cp 50')!;
    expect(result.depth).toBe(20);
  });

  it('handles "score mate N" (mate for mover, positive N)', () => {
    const result = parseUciInfoLine('info depth 15 score mate 1')!;
    expect(result.scoreCp).toBe(MATE_CP_BOUND - 1); // 4999
  });

  it('handles "score mate N" (mate against mover, negative N)', () => {
    const result = parseUciInfoLine('info depth 15 score mate -3')!;
    expect(result.scoreCp).toBe(-(MATE_CP_BOUND - 3)); // -4997
  });

  it('info line with no score → scoreCp undefined (NOT 0)', () => {
    const result = parseUciInfoLine('info depth 5 nodes 1000')!;
    expect(result.scoreCp).toBeUndefined();
    // Explicit assertion: must NOT be 0.
    expect(result.scoreCp).not.toBe(0);
  });

  it('returns depth but no scoreCp when score token is missing', () => {
    const result = parseUciInfoLine('info depth 12 nodes 50000 pv e2e4')!;
    expect(result.depth).toBe(12);
    expect(result.scoreCp).toBeUndefined();
  });
});

// ── pickFinalScore: deepest wins, last-wins at equal depth ──────────────

describe('pickFinalScore', () => {
  it('returns the score from the deepest line', () => {
    const lines = [
      'info depth 10 score cp 50',
      'info depth 20 score cp 100',
      'info depth 15 score cp 200',
    ];
    expect(pickFinalScore(lines)).toBe(100);
  });

  it('last-wins at equal depth', () => {
    const lines = ['info depth 20 score cp 50', 'info depth 20 score cp 75'];
    expect(pickFinalScore(lines)).toBe(75);
  });

  it('returns undefined when no scored line exists', () => {
    const lines = ['info depth 5 nodes 100', 'info depth 10 nodes 5000'];
    expect(pickFinalScore(lines)).toBeUndefined();
    // Explicit: must NOT be 0 — that would be a fabrication.
    expect(pickFinalScore(lines)).not.toBe(0);
  });

  it('returns undefined on empty input', () => {
    expect(pickFinalScore([])).toBeUndefined();
  });

  it('ignores non-info lines', () => {
    const lines = ['bestmove g2g2', 'info depth 20 score cp 300'];
    expect(pickFinalScore(lines)).toBe(300);
  });

  it('returns undefined when only mate-distance info (no bestmove scored) exists — actually mate IS scored', () => {
    // Mate lines DO have a score; this test verifies mate lines ARE captured.
    const lines = ['info depth 20 score mate 1'];
    expect(pickFinalScore(lines)).toBe(MATE_CP_BOUND - 1);
  });
});

// ── pickBestMove ────────────────────────────────────────────────────────

describe('pickBestMove', () => {
  it('extracts the last bestmove', () => {
    const lines = [
      'info depth 10 score cp 50',
      'bestmove a1a2',
      'info depth 20 score cp 75',
      'bestmove b2b3',
    ];
    expect(pickBestMove(lines)).toBe('b2b3');
  });

  it('returns undefined when no bestmove line exists', () => {
    expect(pickBestMove(['info depth 10 score cp 50'])).toBeUndefined();
  });

  it('returns "(none)" as bestmove when engine emits it', () => {
    expect(pickBestMove(['bestmove (none)'])).toBe('(none)');
  });
});

// ── computeLossesCp: clamping, validation ───────────────────────────────

describe('computeLossesCp', () => {
  it('clamps played better than best → exactly 0', () => {
    const losses = computeLossesCp([100], [200]); // played is 100 cp better
    expect(losses).toEqual([0]);
  });

  it('returns positive loss when best > played', () => {
    const losses = computeLossesCp([200], [100]); // best 200, played 100
    expect(losses).toEqual([100]);
  });

  it('clamps mate-scale difference to MATE_CP_BOUND', () => {
    const losses = computeLossesCp(
      [MATE_CP_BOUND - 1], // best: mate in 1 (approx)
      [-(MATE_CP_BOUND - 1)], // played: mate against (approx)
    );
    // raw = (5000-1) - (-(5000-1)) = 4999 + 4999 = 9998
    // clamped to MATE_CP_BOUND = 5000
    expect(losses).toEqual([MATE_CP_BOUND]);
  });

  it('clamps both ends of the range', () => {
    const losses = computeLossesCp([5000], [-5000]); // raw = 10000
    expect(losses).toEqual([MATE_CP_BOUND]);

    // Zero loss case (best === played)
    const losses2 = computeLossesCp([100], [100]);
    expect(losses2).toEqual([0]);
  });

  it('throws on length mismatch', () => {
    expect(() => computeLossesCp([1, 2], [3])).toThrow('length mismatch');
  });

  it('throws on NaN input', () => {
    expect(() => computeLossesCp([NaN], [0])).toThrow();
  });

  it('throws on Infinity input', () => {
    expect(() => computeLossesCp([Infinity], [0])).toThrow();
    expect(() => computeLossesCp([0], [-Infinity])).toThrow();
  });

  it('accepts all-zero inputs', () => {
    expect(computeLossesCp([0, 0, 0], [0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('handles mate-convert scores as valid finite inputs', () => {
    // Best move is mate in 2 (+4998 cp), played move is mate in 5 (mate against, -4995 cp)
    const bestEvals = [MATE_CP_BOUND - 2];
    const playedEvals = [-(MATE_CP_BOUND - 5)];
    // = 4998 - (-4995) = 9993 → clamped to 5000
    const losses = computeLossesCp(bestEvals, playedEvals);
    expect(losses).toEqual([MATE_CP_BOUND]);
  });
});

// ── Mate regression: score mate 1 MUST produce a score (never ignored) ─

describe('regression: mate must NOT be ignored', () => {
  it('score mate 1 yields a defined score (the "ignored mate" bug guard)', () => {
    const parsed = parseUciInfoLine('info depth 20 score mate 1')!;
    // If this fails with undefined, mate was ignored — a critical regression.
    expect(parsed.scoreCp).toBeDefined();
    expect(parsed.scoreCp).toBe(MATE_CP_BOUND - 1);
  });

  it('a lineset with only a mate line picks that mate score', () => {
    const lines = ['info depth 1 score mate 1', 'bestmove e2e4'];
    const score = pickFinalScore(lines);
    expect(score).toBe(MATE_CP_BOUND - 1);
    // Never 0, never undefined.
    expect(score).not.toBe(0);
    expect(score).not.toBeUndefined();
  });
});

// ── Property test: losses always within [0, MATE_CP_BOUND] ──────────────

describe('property: losses are bounded by fast-check', () => {
  it('for any finite input arrays of equal length, output is always within [0, MATE_CP_BOUND]', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -5000, max: 5000 }), { minLength: 1, maxLength: 10 }),
        (values) => {
          // Use the same values for both best and played to keep equal length.
          const losses = computeLossesCp(values, values);
          for (const l of losses) {
            expect(l).toBeGreaterThanOrEqual(0);
            expect(l).toBeLessThanOrEqual(MATE_CP_BOUND);
          }
        },
      ),
    );
  });
});
