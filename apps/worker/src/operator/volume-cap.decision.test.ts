/**
 * Volume cap policy — the decision boundaries, without a datastore.
 *
 * The cap protects operator spending: at 100 tx/hour the next createDuel is
 * rejected and someone is paged. An off-by-one here either stops the platform
 * early or lets a runaway loop spend past the limit, so every boundary is
 * pinned against the rule rather than against an implementation detail.
 *
 * Counter and TTL semantics (INCR atomics, EXPIRE on first increment, failure
 * behaviour) live in volume-cap.wire.test.ts, where a real Redis proves them.
 */
import { describe, expect, it } from 'vitest';
import { evaluateVolume, type VolumeCapConfig } from './volume-cap.js';

const DEFAULT: VolumeCapConfig = { maxPerHour: 100, warningPct: 80 };

describe('evaluateVolume — default policy (100/hour, warn at 80)', () => {
  it.each([
    { count: 1, allowed: true, reason: undefined },
    { count: 79, allowed: true, reason: undefined },
    { count: 80, allowed: true, reason: 'WARNING' as const },
    { count: 99, allowed: true, reason: 'WARNING' as const },
    { count: 100, allowed: true, reason: 'WARNING' as const },
    { count: 101, allowed: false, reason: 'CAP_EXCEEDED' as const },
  ])('count $count → allowed=$allowed reason=$reason', ({ count, allowed, reason }) => {
    const decision = evaluateVolume(count, DEFAULT);

    expect(decision.allowed).toBe(allowed);
    expect(decision.count).toBe(count);
    expect(decision.reason).toBe(reason);
  });
});

describe('evaluateVolume — the warning threshold is floor(max * pct / 100)', () => {
  it('warns at exactly 30 when max=100 and pct=30', () => {
    expect(evaluateVolume(29, { maxPerHour: 100, warningPct: 30 }).reason).toBeUndefined();
    expect(evaluateVolume(30, { maxPerHour: 100, warningPct: 30 }).reason).toBe('WARNING');
  });

  it('floors a fractional threshold instead of rounding up (max=5, pct=80 → 4)', () => {
    expect(evaluateVolume(3, { maxPerHour: 5, warningPct: 80 }).reason).toBeUndefined();
    expect(evaluateVolume(4, { maxPerHour: 5, warningPct: 80 }).reason).toBe('WARNING');
  });

  it('warns on the first transaction when pct=0', () => {
    expect(evaluateVolume(1, { maxPerHour: 10, warningPct: 0 }).reason).toBe('WARNING');
  });
});

describe('evaluateVolume — custom caps', () => {
  it('rejects one past a custom cap and allows the cap itself', () => {
    const config: VolumeCapConfig = { maxPerHour: 5, warningPct: 80 };

    expect(evaluateVolume(5, config)).toEqual({ allowed: true, count: 5, reason: 'WARNING' });
    expect(evaluateVolume(6, config)).toEqual({ allowed: false, count: 6, reason: 'CAP_EXCEEDED' });
  });

  it('never reports the cap itself as exceeded at max=1', () => {
    const config: VolumeCapConfig = { maxPerHour: 1, warningPct: 100 };

    expect(evaluateVolume(1, config).allowed).toBe(true);
    expect(evaluateVolume(2, config).allowed).toBe(false);
  });
});
