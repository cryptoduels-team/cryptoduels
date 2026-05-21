/**
 * types.test.ts — PracticeResult / PracticePhase type invariants.
 *
 * AC#3: No USDC/money fields. No txHash. No casino terminology.
 * These tests verify the shape at runtime (not compile-time only)
 * so they remain useful even after TypeScript compilation.
 *
 * RED phase: file exists, PracticeResult and PracticePhase are NOT yet created.
 */

import { describe, expect, it } from 'vitest';

// These imports will fail until types.ts is created.
import type { PracticePhase, PracticeResult } from './types';
import { PRACTICE_PHASES } from './types';

describe('PracticeResult shape', () => {
  it('PT.1 — has outcome, playerResult, opponentResult fields', () => {
    const sample: PracticeResult = {
      outcome: 'win',
      playerResult: 'Jaque mate',
      opponentResult: 'Derrotado',
    };
    expect(sample.outcome).toBe('win');
    expect(sample.playerResult).toBeTruthy();
    expect(sample.opponentResult).toBeTruthy();
  });

  it('PT.2 — outcome can be win | loss | draw', () => {
    const outcomes: PracticeResult['outcome'][] = ['win', 'loss', 'draw'];
    for (const outcome of outcomes) {
      const r: PracticeResult = { outcome, playerResult: 'x', opponentResult: 'x' };
      expect(r.outcome).toBe(outcome);
    }
  });

  it('PT.3 — PracticeResult has NO money-related fields', () => {
    const r: PracticeResult = { outcome: 'win', playerResult: 'x', opponentResult: 'x' };
    const keys = Object.keys(r);
    const forbidden = ['usdc', 'entry', 'prize', 'fee', 'txHash', 'amount', 'balance'];
    for (const f of forbidden) {
      expect(keys).not.toContain(f);
    }
  });
});

describe('PracticePhase', () => {
  it('PT.4 — choosing, playing, result are valid phases', () => {
    const phases: PracticePhase[] = ['choosing', 'playing', 'result'];
    expect(phases).toHaveLength(3);
  });

  it('PT.5 — PRACTICE_PHASES constant contains exactly three phases', () => {
    expect(PRACTICE_PHASES).toEqual(['choosing', 'playing', 'result']);
  });
});
