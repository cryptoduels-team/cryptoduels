/**
 * P-BX report tests — the human-decision feed of T1.
 * (Written before the module landed in the same RED→GREEN pass as the
 * detector; pins pure payload build, bounded top-N and fail-open logging.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { createDetector, PAIR_TTL_MS } from './collusion-detector.js';
import {
  buildCollusionReport,
  COLLUSION_REPORT_TOP_N,
  emitCollusionReport,
  startCollusionReporting,
} from './collusion-report.js';

const a = (i: number) => `0x${(0xa000 + i).toString(16).padStart(40, '0')}` as `0x${string}`;
const b = (i: number) => `0x${(0xb000 + i).toString(16).padStart(40, '0')}` as `0x${string}`;

describe('buildCollusionReport (pure)', () => {
  it('R.1 — includes repeated pairs, recommendation and total', () => {
    const d = createDetector(() => PAIR_TTL_MS);
    d.record(a(1), b(1), 0);
    d.record(a(1), b(1), 100);
    const report = buildCollusionReport({ detector: d, now: () => PAIR_TTL_MS });
    expect(report.action).toBe('collusion:report');
    expect(report.recommendation).toBe('manual-review');
    expect(report.totalObservations).toBe(2);
    const top = report.topPairs as { count: number }[];
    expect(top).toHaveLength(1);
    expect(top[0]!.count).toBe(2);
  });

  it('R.2 — a single observation produces an EMPTY report (no self-noise)', () => {
    const d = createDetector(() => PAIR_TTL_MS);
    d.record(a(2), b(2), 0);
    const report = buildCollusionReport({ detector: d, now: () => PAIR_TTL_MS });
    expect(report.topPairs).toHaveLength(0);
  });

  it('R.3 — top beyond COLLUSION_REPORT_TOP_N is bounded', () => {
    const d = createDetector(() => PAIR_TTL_MS);
    for (let i = 0; i < COLLUSION_REPORT_TOP_N + 5; i++) {
      d.record(a(i), b(i), 0);
      d.record(a(i), b(i), 100);
    }
    const report = buildCollusionReport({ detector: d, now: () => PAIR_TTL_MS });
    expect((report.topPairs as unknown[]).length).toBe(COLLUSION_REPORT_TOP_N);
  });
});

describe('emitCollusionReport (fail-open logging)', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('R.4 — emits the payload under collusion:report', () => {
    const d = createDetector(() => PAIR_TTL_MS);
    d.record(a(3), b(3), 0);
    d.record(a(3), b(3), 50);
    emitCollusionReport({ detector: d, now: () => PAIR_TTL_MS });
    const infos = vi.mocked(logger.info).mock.calls.filter((c) => c[0] === 'collusion:report');
    expect(infos).toHaveLength(1);
  });

  it('R.4b — an EMPTY report is not emitted (Axiom monitor fires on action count)', () => {
    const d = createDetector(() => PAIR_TTL_MS);
    d.record(a(9), b(9), 0); // single observation → topPairs empty
    emitCollusionReport({ detector: d, now: () => PAIR_TTL_MS });
    const infos = vi.mocked(logger.info).mock.calls.filter((c) => c[0] === 'collusion:report');
    expect(infos).toHaveLength(0);
  });

  it('R.5 — a detector error degrades to a warn (P-BX feed failure is not a pairing failure)', () => {
    const broken = {
      detect: () => {
        throw new Error('boom');
      },
    };
    emitCollusionReport({ detector: broken as never });
    const warns = vi
      .mocked(logger.warn)
      .mock.calls.filter((c) => c[0] === 'collusion:report_failed');
    expect(warns).toHaveLength(1);
  });
});

describe('startCollusionReporting (lifecycle)', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('R.6 — periodic emission until stop() (fake timers)', () => {
    vi.useFakeTimers();
    try {
      const d = createDetector(() => PAIR_TTL_MS);
      // Two repeats so every tick carries a non-empty report (emission is
      // silent when topPairs is empty — see emitCollusionReport). The report
      // clock is fake Date.now (0→250), so the stamps must be relative to it,
      // not to the detector's injected clock.
      const _t = 0;
      const handle = startCollusionReporting(
        {
          detector: d,
          now: () => 250,
        },
        100,
      );
      d.record(a(1), b(1), 0);
      d.record(a(1), b(1), 50);
      vi.advanceTimersByTime(250);
      expect(
        vi.mocked(logger.info).mock.calls.filter((c) => c[0] === 'collusion:report'),
      ).toHaveLength(2);
      handle.stop();
      vi.advanceTimersByTime(500);
      expect(
        vi.mocked(logger.info).mock.calls.filter((c) => c[0] === 'collusion:report'),
      ).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
