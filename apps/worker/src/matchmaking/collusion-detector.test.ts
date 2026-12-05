/**
 * P-BW collusion detector tests — written BEFORE the module (ODD RED→GREEN).
 *
 * Pins the behavior the spec demands: pure in-memory detection from pairing
 * telemetry, 7-day rolling window, LRU cap, normalized pair identity, and a
 * fail-open wrapper so the pairing hot path can never pay the detector's
 * penalty. Evidence base: SECURITY.md §Colusión (auto-duelo y emparejamiento
 * dirigido), PokerStars GI pattern P-BW (detección automática, decisión
 * humana).
 */
import { describe, expect, it } from 'vitest';

// Module under test — does not exist yet. This file is the RED phase.
// Once collusion-detector.ts lands, this suite must pass as-is.
import {
  type CollusionDetector,
  createDetector,
  MEMORY_PAIR_CAP,
  PAIR_TTL_MS,
  recordPairingBestEffort,
} from './collusion-detector.js';

describe('CollusionDetector', () => {
  it('C.1 — detects a pair whose two addresses repeat across pairings', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    d.record(A, B, at(0));
    d.record(A, B, at(h(1)));
    const report = d.detect();
    expect(report.topPairs).toHaveLength(1);
    expect(report.topPairs[0]).toMatchObject({ p1: A, p2: B, count: 2 });
  });

  it('C.2 — pair identity is normalised: mixed case and reversed order count as the same', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    d.record(A, B, at(0));
    d.record(B, A, at(h(1)));
    d.record(upper(A), upper(B), at(h(2)));
    const report = d.detect();
    expect(report.topPairs[0]!.count).toBe(3);
  });

  it('C.3 — repeating pairs sort by count desc, then most-recent first', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    d.record(A, B, at(0));
    d.record(A, B, at(h(1)));
    d.record(C, D, at(0));
    d.record(C, D, at(h(1)));
    d.record(C, D, at(h(2)));
    const report = d.detect();
    expect(report.topPairs[0]).toMatchObject({ p1: C, p2: D, count: 3 });
    expect(report.topPairs[1]).toMatchObject({ count: 2 });
  });

  it('C.4 — the 7-day window excludes stale pairings (TTL decay)', () => {
    // Both stamps are PAST but STRICTLY beyond the PAIR_TTL_MS window: the
    // TTL bound alone excludes them, so a mutant deleting `<= PAIR_TTL_MS`
    // reports the pair → RED. TWO future stamps pin the `now - t >= 0`
    // guard: one absorbs into PAIR_MIN_REPEATS, two reach it — deleting the
    // guard makes the pair reportable → RED. The exact-recording assertion
    // also kills the recount-site mutant at collusion-detector.ts:128.
    const clock = 10 * PAIR_TTL_MS;
    const d: CollusionDetector = createDetector(() => clock);
    d.record(A, B, at(0));
    d.record(A, B, at(1));
    d.record(A, B, at(clock + 100_000));
    d.record(A, B, at(clock + 200_000));
    const report = d.detect();
    expect(report.topPairs).toHaveLength(0);
    expect(report.totalObservations).toBe(0);
  });

  it('C.5 — the LRU cap evicts the oldest observations deterministically', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    // Seed a REPEAT pair so identity (not just the count) is observable, then
    // fill the cap with unique pairs. FIFO must evict OLD observations — the
    // abuse pattern this module exists for is a pair that repeats, and a
    // newest-first eviction would destroy that signal first.
    d.record(A, B, at(0));
    d.record(A, B, at(1));
    d.record(A, B, at(2));
    for (let i = 0; i < MEMORY_PAIR_CAP + 5; i++) {
      const p1 = addressOf(BASE_0 + i);
      const p2 = addressOf(BASE_1 + i);
      d.record(p1, p2, at(i));
    }
    const report = d.detect(at(MEMORY_PAIR_CAP + 5));
    // Eviction is FIFO by insertion: every seeded observation of {A,B} must
    // have been evicted before recent uniques (kills a shift→pop mutant).
    const stillReported = report.topPairs.some(
      (p) => p.p1 === A.toLowerCase() && p.p2 === B.toLowerCase(),
    );
    expect(stillReported).toBe(false);
    // The cap invariant is EXACT — an off-by-one (`>` → `>=`) mutant trims the
    // store to CAP-1 and must fail here.
    expect(report.totalObservations).toBe(MEMORY_PAIR_CAP);
  });

  it('C.6 — detect() ignores a pair with only one observation (no false positives)', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    d.record(A, B, at(0));
    const report = d.detect();
    expect(report.topPairs).toHaveLength(0);
  });

  it('C.7 — pure module: no I/O surface (no Redis/chain/network imports)', () => {
    // Contract test: the source of the module never references I/O clients.
    // (This is the P-BW invariant — telemetry, not enforcement.)
    expect(IO_FORBIDDEN.some((f) => DETECTOR_SOURCE.includes(f))).toBe(false);
  });
});

describe('recordPairingBestEffort (fail-open wrapper)', () => {
  it('C.8 — a detector throw never propagates: pairing continues', () => {
    const broken: CollusionDetector = {
      record: () => {
        throw new Error('boom');
      },
      detect: () => throwAway(),
    };
    const silence = { warn: () => {} };
    const result = recordPairingBestEffort(broken, A, B, at(0), silence);
    expect(result).toBeUndefined();
  });

  it('C.9 — the happy path records and returns nothing observable', () => {
    const d: CollusionDetector = createDetector(() => 300_000_000);
    const result = recordPairingBestEffort(d, A, B, at(0), { warn: () => {} });
    expect(result).toBeUndefined();
    expect(d.detect().totalObservations).toBe(1);
  });
});

// ── Helpers ──────────────────────────────────────────────────────────

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;
const D = '0xdddddddddddddddddddddddddddddddddddddddd' as const;
const BASE_0 = 0x1000;
const BASE_1 = 0x2000;

const h = (n: number) => n * 24 * 60 * 60 * 1000;
const at = (ms: number): number => 1_000_000 + ms;

const upper = (a: string): `0x${string}` => `0x${a.slice(2).toUpperCase()}` as `0x${string}`;

function addressOf(seed: number): `0x${string}` {
  return `0x${seed.toString(16).padStart(40, '0')}` as `0x${string}`;
}

/** REA evidence tag: the module-under-test's source, read at test time. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DETECTOR_SOURCE = readFileSync(join(import.meta.dirname, 'collusion-detector.ts'), 'utf8');

const IO_FORBIDDEN = [
  "from 'ioredis'",
  "from 'redis'",
  'createPublicClient',
  'createWalletClient',
  'fetch(',
  'http.request',
  'WebSocket',
];

function throwAway(): never {
  throw new Error('detect must never be reached on a broken recorder');
}
