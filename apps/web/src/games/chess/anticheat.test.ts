import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import { describe, expect, it } from 'vitest';
import { analyzeTimingAnomaly, complexityTimeCorrelation } from '@/games/chess/anticheat';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function makeMoveLog(
  entries: Array<{ timestamp: number; legalMoves: number; isPlayer: boolean }>,
): MoveLogEntry[] {
  return entries.map((e, i) => ({
    move: `e${i}e${i + 1}`,
    fen: `fen-${i}`,
    timestamp: e.timestamp,
    legalMoves: e.legalMoves,
    isPlayer: e.isPlayer,
  }));
}

/* ------------------------------------------------------------------ */
/* analyzeTimingAnomaly                                                */
/* ------------------------------------------------------------------ */

describe('analyzeTimingAnomaly', () => {
  it('returns not suspicious when fewer than 5 player moves', () => {
    const log = makeMoveLog([
      { timestamp: 1000, legalMoves: 20, isPlayer: true },
      { timestamp: 2000, legalMoves: 20, isPlayer: true },
      { timestamp: 3000, legalMoves: 20, isPlayer: true },
    ]);
    const result = analyzeTimingAnomaly(log);
    expect(result.suspicious).toBe(false);
    expect(result.playerMoveCount).toBe(3);
    expect(result.cv).toBe(1);
  });

  it('flags suspicious when timing is very uniform (CV < 0.15) with 10+ moves', () => {
    // 12 player moves at nearly identical 1000ms intervals (tiny variance)
    const log = makeMoveLog(
      Array.from({ length: 12 }, (_, i) => ({
        timestamp: 1000 + i * 1000 + (i % 2 === 0 ? 5 : -5), // +/-5ms jitter
        legalMoves: 20,
        isPlayer: true,
      })),
    );
    const result = analyzeTimingAnomaly(log);
    expect(result.suspicious).toBe(true);
    expect(result.cv).toBeLessThan(0.15);
    expect(result.playerMoveCount).toBe(12);
  });

  it('returns not suspicious when timing is varied (CV > 0.3)', () => {
    // Human-like timing: varying intervals between 500ms and 5000ms
    const timestamps = [0, 500, 2500, 3000, 7000, 8500, 9000, 13000, 14000, 18000, 20000];
    const log = makeMoveLog(
      timestamps.map((t) => ({ timestamp: t, legalMoves: 20, isPlayer: true })),
    );
    const result = analyzeTimingAnomaly(log);
    expect(result.suspicious).toBe(false);
    expect(result.cv).toBeGreaterThan(0.3);
  });

  it('is not suspicious with exactly 10 uniform moves but CV >= 0.15', () => {
    // 10 moves with moderate variance
    const log = makeMoveLog(
      Array.from({ length: 10 }, (_, i) => ({
        timestamp: 1000 + i * 1000 + (i % 3) * 200,
        legalMoves: 20,
        isPlayer: true,
      })),
    );
    const result = analyzeTimingAnomaly(log);
    expect(result.playerMoveCount).toBe(10);
    // With this pattern CV should be above 0.15
    expect(result.cv).toBeGreaterThanOrEqual(0.15);
    expect(result.suspicious).toBe(false);
  });

  it('ignores bot moves when computing timing', () => {
    // 3 player moves + many bot moves — should be "not enough data"
    const log = makeMoveLog([
      { timestamp: 1000, legalMoves: 20, isPlayer: true },
      { timestamp: 1500, legalMoves: 20, isPlayer: false },
      { timestamp: 2000, legalMoves: 20, isPlayer: true },
      { timestamp: 2500, legalMoves: 20, isPlayer: false },
      { timestamp: 3000, legalMoves: 20, isPlayer: true },
      { timestamp: 3500, legalMoves: 20, isPlayer: false },
      { timestamp: 4000, legalMoves: 20, isPlayer: false },
      { timestamp: 4500, legalMoves: 20, isPlayer: false },
    ]);
    const result = analyzeTimingAnomaly(log);
    expect(result.suspicious).toBe(false);
    expect(result.playerMoveCount).toBe(3);
  });
});

/* ------------------------------------------------------------------ */
/* complexityTimeCorrelation                                           */
/* ------------------------------------------------------------------ */

describe('complexityTimeCorrelation', () => {
  it('returns 0.5 when fewer than 5 player moves', () => {
    const log = makeMoveLog([
      { timestamp: 1000, legalMoves: 20, isPlayer: true },
      { timestamp: 2000, legalMoves: 30, isPlayer: true },
    ]);
    expect(complexityTimeCorrelation(log)).toBe(0.5);
  });

  it('returns high positive correlation when time scales with complexity', () => {
    // More legal moves → longer thinking time (human-like)
    const log = makeMoveLog([
      { timestamp: 0, legalMoves: 10, isPlayer: true },
      { timestamp: 1000, legalMoves: 20, isPlayer: true },
      { timestamp: 3000, legalMoves: 30, isPlayer: true },
      { timestamp: 6000, legalMoves: 40, isPlayer: true },
      { timestamp: 10000, legalMoves: 50, isPlayer: true },
      { timestamp: 15000, legalMoves: 60, isPlayer: true },
    ]);
    const r = complexityTimeCorrelation(log);
    expect(r).toBeGreaterThan(0.8);
  });

  it('returns near zero correlation when time does not scale with complexity', () => {
    // Constant timing regardless of complexity (engine-like)
    const log = makeMoveLog([
      { timestamp: 0, legalMoves: 10, isPlayer: true },
      { timestamp: 1000, legalMoves: 40, isPlayer: true },
      { timestamp: 2000, legalMoves: 15, isPlayer: true },
      { timestamp: 3000, legalMoves: 50, isPlayer: true },
      { timestamp: 4000, legalMoves: 20, isPlayer: true },
      { timestamp: 5000, legalMoves: 45, isPlayer: true },
    ]);
    const r = complexityTimeCorrelation(log);
    // With constant 1000ms intervals, correlation should be near zero
    expect(Math.abs(r)).toBeLessThan(0.3);
  });

  it('ignores bot moves', () => {
    // Only 3 player moves after filtering — should return 0.5
    const log = makeMoveLog([
      { timestamp: 0, legalMoves: 10, isPlayer: true },
      { timestamp: 500, legalMoves: 20, isPlayer: false },
      { timestamp: 1000, legalMoves: 20, isPlayer: true },
      { timestamp: 1500, legalMoves: 30, isPlayer: false },
      { timestamp: 2000, legalMoves: 30, isPlayer: true },
      { timestamp: 2500, legalMoves: 40, isPlayer: false },
    ]);
    expect(complexityTimeCorrelation(log)).toBe(0.5);
  });
});
