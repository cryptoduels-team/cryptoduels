/**
 * Per-side attribution — the rules that decide which player owns each ply.
 *
 * These tests exist because the module was admitted into `domain/` on the
 * argument that its rules can be proven without an engine, a Redis, or a
 * clock. Indirect coverage through `engine-analysis` proves the orchestrator
 * wires the result; it does not prove the attribution is right, and the whole
 * point of the module is that swapping it flags the wrong player.
 */

import { describe, expect, it } from 'vitest';
import type { EngineDetectionConfig } from './engine-metrics.js';
import {
  computeSideMetrics,
  EMPTY_SIDE_METRICS,
  firstMover,
  splitBySide,
} from './engine-side-attribution.js';

// Loose enough that no ordinary game trips it: these tests are about
// attribution, not about detection thresholds.
const CONFIG: EngineDetectionConfig = {
  stdCplThreshold: 20,
  cvThreshold: 0.3,
  minMovesForAnalysis: 3,
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1';
const BLACK_TO_MOVE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';

describe('firstMover', () => {
  it('G-ATTR.1 — no FEN means the standard start, where White moves first', () => {
    expect(firstMover(undefined)).toBe('white');
  });

  it('G-ATTR.2 — reads the active colour from the FEN, not the ply parity', () => {
    expect(firstMover(START_FEN)).toBe('white');
    expect(firstMover(BLACK_TO_MOVE_FEN)).toBe('black');
  });

  it('G-ATTR.3 — a malformed FEN falls back to White instead of throwing', () => {
    // Attribute the position to somebody and let the caller decide what to do;
    // throwing here would kill the whole analysis for a cosmetic parse error.
    expect(firstMover('')).toBe('white');
    expect(firstMover('not-a-fen')).toBe('white');
  });
});

describe('splitBySide', () => {
  it('G-ATTR.4 — when White is the first mover, White owns the even plies', () => {
    const { white, black } = splitBySide([1, 2, 3, 4], 'white');
    expect(white).toEqual([1, 3]);
    expect(black).toEqual([2, 4]);
  });

  it('G-ATTR.5 — when Black is the first mover, the sides swap', () => {
    const { white, black } = splitBySide([1, 2, 3, 4], 'black');
    expect(white).toEqual([2, 4]);
    expect(black).toEqual([1, 3]);
  });

  it('G-ATTR.6 — an odd ply count leaves one side with a move more', () => {
    const { white, black } = splitBySide([1, 2, 3], 'white');
    expect(white).toEqual([1, 3]);
    expect(black).toEqual([2]);
  });

  it('G-ATTR.7 — no plies at all yields two empty sides, not an error', () => {
    expect(splitBySide([], 'white')).toEqual({ white: [], black: [] });
    expect(splitBySide([], 'black')).toEqual({ white: [], black: [] });
  });
});

describe('computeSideMetrics', () => {
  it('G-ATTR.8 — returns the side’s metrics together with its verdict', () => {
    const { metrics, verdict } = computeSideMetrics([5, 5, 5, 5], CONFIG);
    expect(metrics.moves).toBe(4);
    expect(metrics.acpl).toBe(5);
    expect(typeof verdict.engineSuspected).toBe('boolean');
  });

  it('G-ATTR.9 — refuses an empty side, because the caller must guard first', () => {
    // The contract is explicit: an empty array measures nothing, and a zero
    // stdCpl would read as maximum engine consistency.
    expect(() => computeSideMetrics([], CONFIG)).toThrow();
  });
});

describe('EMPTY_SIDE_METRICS', () => {
  it('G-ATTR.10 — is the neutral value a side with no moves must report', () => {
    expect(EMPTY_SIDE_METRICS).toEqual({ moves: 0, acpl: 0, stdCpl: 0, cv: null });
    expect(EMPTY_SIDE_METRICS.cv).toBeNull();
  });
});
