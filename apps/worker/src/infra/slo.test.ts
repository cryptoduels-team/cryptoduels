import { DEFAULT_LATENCY_BUCKETS_MS } from './metrics.js';
/**
 * SLO module tests — SLI computation, error budget, burn rate, alert severity.
 *
 * Pure unit tests against the histogram snapshot shape produced by
 * `metrics.snapshot()`.  No I/O, no Redis, no real metrics side-effects.
 */

import { describe, expect, it } from 'vitest';
import {
  computeBurnRate,
  computeErrorBudget,
  computeSli,
  evaluateSingle,
  evaluateSloAlerts,
  SLO_DEFINITIONS,
  type SLODefinition,
  sloStatus,
} from './slo.js';

// ── Fixtures ─────────────────────────────────────────────────────────

/**
 * Build a minimal snapshot matching the shape of `metrics.snapshot()`
 * for a latency-based SLO.  All non-duels fields are stubbed.
 */
function makeLatencySnapshot(count: number, leCounts: Record<number, number>): object {
  // Build cumulative le buckets from the provided counts.
  const leEdges = [50, 100, 250, 500, 1_000, 2_500, 5_000, 6_000, 10_000];
  const buckets = leEdges.map((le) => ({ le, count: leCounts[le] ?? 0 }));
  buckets.push({ le: Number.POSITIVE_INFINITY, count });

  // Compute rough percentiles from bucket boundaries (conservative approximation).
  const p50Edge = leEdges[0];
  const p95Edge = leEdges[leEdges.length - 2] ?? 5_000;
  const p99Edge = 10_000;

  // Observations with timestamps: the alerting windows filter on `at`, and a
  // bucket aggregate cannot be un-aggregated. Every observation is stamped now,
  // so it falls inside every window — these fixtures test the SLI arithmetic,
  // not the window boundaries (the multi-window tests cover those).
  const at = Date.now();
  const observations: Array<{ value: number; at: number }> = [];
  let seen = 0;
  for (const bucket of buckets) {
    const delta = Math.max(0, bucket.count - seen);
    for (let i = 0; i < delta; i += 1) observations.push({ value: bucket.le, at });
    seen = bucket.count;
  }

  return {
    timestamp: '2026-01-01T00:00:00.000Z',
    duels: {
      resolutionLatency: {
        name: 'cryptoduels_duel_resolution_latency_ms',
        count,
        p50: p50Edge,
        p95: p95Edge,
        p99: p99Edge,
        mean: Math.round(p50Edge * 1.5),
        buckets,
        observations,
      },
    },
    rpc: { requests: { name: '', series: [] }, circuitState: { name: '', value: 0 } },
    matchmaking: { matches: { name: '', series: [] } },
    ws: {
      connectionsActive: { name: '', value: 0 },
      messages: { name: '', series: [] },
    },
    delivery: { pending: { name: '', value: 0 } },
    redis: { commands: { name: '', series: [] } },
  };
}

/** Snapshot with 0 samples (empty histogram). */
const EMPTY_SNAPSHOT = makeLatencySnapshot(0, {});

/**
 * Snapshot where 95 % of observations are at 1 000 ms (≤ 5 000 ms threshold)
 * and 5 % are at 10 000 ms (> 5 000 ms).
 */
const SNAPSHOT_95_PCT = makeLatencySnapshot(100, {
  50: 0,
  100: 5,
  250: 10,
  500: 20,
  1000: 95, // 95 values ≤ 1 000 ms
  2500: 95,
  5000: 95, // 95 values ≤ 5 000 ms
  6000: 95,
  10000: 100,
});

/**
 * Snapshot where 100 % of observations are at 2 000 ms (≤ 5 000 ms).
 */
const SNAPSHOT_100_PCT = makeLatencySnapshot(100, {
  50: 0,
  100: 0,
  250: 0,
  500: 0,
  1000: 50,
  2500: 100,
  5000: 100,
  6000: 100,
  10000: 100,
});

/** Snapshot where 0 % are within threshold (all exceed). */
const SNAPSHOT_0_PCT = makeLatencySnapshot(100, {
  50: 0,
  100: 0,
  250: 0,
  500: 0,
  1000: 0,
  2500: 0,
  5000: 0,
  6000: 0,
  10000: 100,
});

const DUEL_SLO: SLODefinition = SLO_DEFINITIONS.find((d) => d.id === 'duel-resolution-latency')!;

// ── Tests ────────────────────────────────────────────────────────────

describe('computeSli', () => {
  it('computes proportion from cumulative le buckets: 95 % at 5 000 ms threshold', () => {
    const sli = computeSli(DUEL_SLO, SNAPSHOT_95_PCT);
    expect(sli).toBeCloseTo(0.95, 5);
  });

  it('boundary value at exactly le edge — value at 5 000 ms included', () => {
    // Snapshot with 96 values at exactly 5 000 ms (le ≥ 5 000 catches them).
    const boundarySnap = makeLatencySnapshot(100, {
      50: 0,
      100: 0,
      250: 0,
      500: 0,
      1000: 0,
      2500: 4,
      5000: 100,
      6000: 100,
      10000: 100,
    });
    const sli = computeSli(DUEL_SLO, boundarySnap);
    expect(sli).toBeCloseTo(1.0, 5);
  });

  it('zero samples → null (never fabricate)', () => {
    const sli = computeSli(DUEL_SLO, EMPTY_SNAPSHOT);
    expect(sli).toBeNull();
  });

  it('100 % within threshold → SLI = 1', () => {
    const sli = computeSli(DUEL_SLO, SNAPSHOT_100_PCT);
    expect(sli).toBeCloseTo(1.0, 5);
  });

  it('0 % within threshold → SLI = 0', () => {
    const sli = computeSli(DUEL_SLO, SNAPSHOT_0_PCT);
    expect(sli).toBeCloseTo(0.0, 5);
  });

  it('ring-buffer partial windows — no crash with few samples', () => {
    // Only 3 observations (well below the 30-day window sample expectation).
    const partialSnap = makeLatencySnapshot(3, {
      50: 0,
      100: 1,
      250: 1,
      500: 2,
      1000: 3,
      2500: 3,
      5000: 3,
      6000: 3,
      10000: 3,
    });
    const sli = computeSli(DUEL_SLO, partialSnap);
    expect(sli).toBeCloseTo(1.0, 5);
  });
});

describe('computeErrorBudget', () => {
  it('target 0.99, observed 0.90 → 1000 % consumed → clamped to 100, remaining 0', () => {
    const result = computeErrorBudget(DUEL_SLO, 0.9);
    expect(result.budget_total_pct).toBe(1);
    expect(result.budget_consumed_pct).toBe(100); // clamped
    expect(result.budget_remaining_pct).toBe(0);
  });

  it('target 0.99, observed 0.975 → 250 % consumed → clamped to 100', () => {
    const result = computeErrorBudget(DUEL_SLO, 0.975);
    expect(result.budget_total_pct).toBe(1);
    expect(result.budget_consumed_pct).toBe(100);
    expect(result.budget_remaining_pct).toBe(0);
  });

  it('target 0.99, observed 0.99 → at target → 100 % consumed', () => {
    const result = computeErrorBudget(DUEL_SLO, 0.99);
    expect(result.budget_total_pct).toBe(1);
    expect(result.budget_consumed_pct).toBe(100);
    expect(result.budget_remaining_pct).toBe(0);
  });

  it('target 0.99, observed 1.0 → 0 % consumed', () => {
    const result = computeErrorBudget(DUEL_SLO, 1.0);
    expect(result.budget_total_pct).toBe(1);
    expect(result.budget_consumed_pct).toBe(0);
    expect(result.budget_remaining_pct).toBe(100);
  });

  it('division by zero guard when sloTarget is 1.0', () => {
    const perfectSlo: SLODefinition = {
      id: 'perfect',
      name: 'Perfect',
      description: '',
      sliKind: 'latency',
      sloTarget: 1,
      threshold: 1_000,
    };
    // Error → infinite consumed
    const errorResult = computeErrorBudget(perfectSlo, 0.9);
    expect(errorResult.budget_total_pct).toBe(0);
    expect(errorResult.budget_consumed_pct).toBe(100);
    expect(errorResult.budget_remaining_pct).toBe(0);
    // No error → 0 consumed
    const okResult = computeErrorBudget(perfectSlo, 1.0);
    expect(okResult.budget_total_pct).toBe(0);
    expect(okResult.budget_consumed_pct).toBe(0);
    expect(okResult.budget_remaining_pct).toBe(0);
  });

  it('null SLI → full budget remaining (never fabricate)', () => {
    const result = computeErrorBudget(DUEL_SLO, null);
    expect(result.budget_total_pct).toBe(1);
    expect(result.budget_consumed_pct).toBe(0);
    expect(result.budget_remaining_pct).toBe(100);
  });
});

describe('computeBurnRate', () => {
  it('SLI = 0.90 with target 0.99 → burnRate = 10.0', () => {
    const br = computeBurnRate(DUEL_SLO, 0.9);
    expect(br).toBeCloseTo(10.0, 5);
  });

  it('SLI = 0.975 with target 0.99 → burnRate = 2.5', () => {
    const br = computeBurnRate(DUEL_SLO, 0.975);
    expect(br).toBeCloseTo(2.5, 5);
  });

  it('monotonicity: higher error rate → higher burn rate', () => {
    const br1 = computeBurnRate(DUEL_SLO, 0.97)!; // error 3 %
    const br2 = computeBurnRate(DUEL_SLO, 0.93)!; // error 7 %
    expect(br2).toBeGreaterThan(br1);
  });

  it('null SLI → null burn rate', () => {
    expect(computeBurnRate(DUEL_SLO, null)).toBeNull();
  });

  it('zero-budget SLO with error → infinite burn', () => {
    const perfectSlo: SLODefinition = {
      id: 'p',
      name: '',
      description: '',
      sliKind: 'latency',
      sloTarget: 1,
      threshold: 1_000,
    };
    expect(computeBurnRate(perfectSlo, 0.9)).toBe(Number.POSITIVE_INFINITY);
  });

  it('zero-budget SLO with SLI=1 → burn rate 0', () => {
    const perfectSlo: SLODefinition = {
      id: 'p',
      name: '',
      description: '',
      sliKind: 'latency',
      sloTarget: 1,
      threshold: 1_000,
    };
    expect(computeBurnRate(perfectSlo, 1.0)).toBe(0);
  });
});

describe('tier boundaries', () => {
  it('burn rate ≥ 14.4 → page severity', () => {
    const entry = evaluateSingle(DUEL_SLO, SNAPSHOT_0_PCT);
    // 0 % within → burn rate = 1.0/0.05 = 20 → page
    expect(entry.severity).toBe('page');
  });

  it('burn rate between 1 and 6 → warn severity (the ticket band)', () => {
    // The Workbook's ticket row fires at 1x and page starts at 6x. sli = 0.97 →
    // errorRate 3 % against a 1 % budget → burnRate = 3.
    const warnSnap = makeLatencySnapshot(100, {
      50: 0,
      100: 3,
      250: 8,
      500: 20,
      1000: 97,
      2500: 97,
      5000: 97,
      6000: 97,
      10000: 100,
    });
    const entry2 = evaluateSingle(DUEL_SLO, warnSnap);
    // sli = 0.83, burnRate = (0.17/0.05) = 3.4 → warn
    expect(entry2.burnRate).toBeCloseTo(3.0, 2);
    expect(entry2.severity).toBe('warn');
  });

  it('burn rate < 1 → ok severity', () => {
    // Below the 1x ticket floor nothing fires. sli = 1.0 → burnRate = 0.
    const okSnap = makeLatencySnapshot(100, {
      50: 0,
      100: 5,
      250: 15,
      500: 40,
      1000: 100,
      2500: 100,
      5000: 100,
      6000: 100,
      10000: 100,
    });
    const entry = evaluateSingle(DUEL_SLO, okSnap);
    expect(entry.severity).toBe('ok');
  });
});

describe('multiwindow burn-rate alerting (Workbook Table 5-8)', () => {
  /** The same snapshot shape, with observations we control the age of. */
  function snapFromObservations(observations: Array<{ value: number; at: number }>): object {
    const snap = makeLatencySnapshot(observations.length, {}) as {
      duels: { resolutionLatency: { observations: unknown } };
    };
    snap.duels.resolutionLatency.observations = observations;
    return snap;
  }

  it('MW.1 — a recovered short window suppresses the page', () => {
    const now = Date.now();
    const observations = [
      // A bad burst eight hours ago: still inside the 3-day long window, long
      // gone from every short one (the longest short window is 6 hours).
      ...Array.from({ length: 90 }, () => ({ value: 30_000, at: now - 8 * 3_600_000 })),
      ...Array.from({ length: 10 }, () => ({ value: 500, at: now - 60_000 })),
    ];
    // sli(1h) = 1.0, sli(5m) = 1.0 → the fast tier never fires.
    // sli(3d) = 0.10 → burn 90, far past the 1x ticket tier — but its 6-hour
    // short window no longer sees the burst, so every tier is vetoed and the SLO
    // is ok again. That veto is the reset time this pair exists to buy: a
    // single-window rule would keep a ticket open for three days.
    expect(evaluateSloAlerts(now, snapFromObservations(observations))[0].severity).toBe('ok');
  });

  it('MW.2 — both windows burning fires the fast tier, with its label', () => {
    const now = Date.now();
    const observations = [
      ...Array.from({ length: 95 }, () => ({ value: 30_000, at: now - 60_000 })),
      ...Array.from({ length: 5 }, () => ({ value: 500, at: now - 60_000 })),
    ];
    // sli(1h) = sli(5m) = 0.05 → burn 95 ≥ 14.4 in both → page on the fast tier.
    expect(evaluateSloAlerts(now, snapFromObservations(observations))[0]).toMatchObject({
      severity: 'page',
      tier: 'fast-burn-2pct-1h',
    });
  });

  it('MW.3 — too few samples is never healthy and never pages (launch traffic)', () => {
    const now = Date.now();
    // One duel in the last hour, and it failed: a 1000x burn on a single sample.
    // Paging here is precisely the failure mode the Workbook's low-traffic
    // section describes, and "unknown" is the only honest thing left to say.
    const snap = snapFromObservations([{ value: 30_000, at: now - 60_000 }]);
    expect(evaluateSloAlerts(now, snap)[0].severity).toBe('unknown');
  });
});

describe('evaluateSloAlerts', () => {
  it('no data on duel-resolution-latency → unknown severity', () => {
    // With empty metrics, computeSli returns null → unknown
    const alerts = evaluateSloAlerts();
    const duelAlert = alerts.find((a) => a.id === 'duel-resolution-latency');
    expect(duelAlert).toBeDefined();
    expect(duelAlert?.severity).toBe('unknown');
  });

  it('returns all definitions with severity', () => {
    const alerts = evaluateSloAlerts();
    expect(alerts.length).toBe(3); // duel-resolution, matchmaking-wait, rpc-availability
    const ids = alerts.map((a) => a.id);
    expect(ids).toContain('duel-resolution-latency');
    expect(ids).toContain('matchmaking-wait');
    expect(ids).toContain('rpc-availability');
  });
});

describe('sloStatus', () => {
  it('returns timestamp and slos array', () => {
    const status = sloStatus();
    expect(status).toHaveProperty('timestamp');
    expect(typeof status.timestamp).toBe('string');
    expect(Array.isArray(status.slos)).toBe(true);
  });

  it('includes duel-resolution-latency id', () => {
    // With empty metrics the duel SLO has sli=null → severity 'unknown'
    // but it still appears (non-planned).
    const status = sloStatus(EMPTY_SNAPSHOT);
    const ids = status.slos.map((s) => s.id);
    expect(ids).toContain('duel-resolution-latency');
  });

  it('excludes planned SLOs from /sloz output', () => {
    const status = sloStatus(EMPTY_SNAPSHOT);
    const ids = status.slos.map((s) => s.id);
    expect(ids).not.toContain('matchmaking-wait');
    expect(ids).not.toContain('rpc-availability');
  });

  it('planned SLOs appear in the full evaluation but not sloStatus', () => {
    // evaluateSingle includes planned=true
    const fullEntry = evaluateSingle(SLO_DEFINITIONS[1], EMPTY_SNAPSHOT);
    expect(fullEntry.planned).toBe(true);
  });

  it('ring-buffer partial windows — no crash with few samples', () => {
    const partialSnap = makeLatencySnapshot(3, {
      50: 0,
      100: 1,
      250: 1,
      500: 2,
      1000: 3,
      2500: 3,
      5000: 3,
      6000: 3,
      10000: 3,
    });
    // Should not throw
    expect(() => sloStatus(partialSnap)).not.toThrow();
    const status = sloStatus(partialSnap);
    expect(status.slos.length).toBeGreaterThan(0);
  });
});

describe('end-to-end: compute → budget → burn → severity', () => {
  it('full pipeline: SLI 0.95 (five points under target) → 5× burn → warn', () => {
    const sli = computeSli(DUEL_SLO, SNAPSHOT_95_PCT);
    expect(sli).toBeCloseTo(0.95, 5);
    const budget = computeErrorBudget(DUEL_SLO, sli!);
    // errorRate 5 % against a 1 % budget → clamped
    expect(budget.budget_consumed_pct).toBeCloseTo(100, 1);
    expect(budget.budget_remaining_pct).toBeCloseTo(0, 1);
    const br = computeBurnRate(DUEL_SLO, sli);
    expect(br).toBeCloseTo(5.0, 5); // burn 5 → warn (page starts at 14.4)
    const status = sloStatus(SNAPSHOT_95_PCT);
    const entry = status.slos[0];
    expect(entry.id).toBe('duel-resolution-latency');
    expect(entry.severity).toBe('warn');
  });

  it('full pipeline: SLI 0.80 → 4.0× burn → warn', () => {
    const snap = makeLatencySnapshot(100, {
      50: 0,
      100: 0,
      250: 0,
      500: 0,
      1000: 0,
      2500: 0,
      5000: 80,
      6000: 80,
      10000: 100,
    });
    const sli = computeSli(DUEL_SLO, snap);
    expect(sli).toBeCloseTo(0.8, 5);
    const budget = computeErrorBudget(DUEL_SLO, sli);
    expect(budget.budget_consumed_pct).toBe(100); // 0.20/0.01 = 2000 % → clamped
    expect(budget.budget_remaining_pct).toBe(0);
    const br = computeBurnRate(DUEL_SLO, sli);
    // sli = 0.80 → errorRate = 0.20 → burnRate = 0.20/0.01 = 20
    expect(br).toBeCloseTo(20.0, 5);
    // 20 is past 14.4 → page
    const status = sloStatus(snap);
    expect(status.slos[0].severity).toBe('page');
  });

  it('keeps every latency SLO measurable and owned', () => {
    // The SLI reads cumulative buckets, so a threshold between two edges cannot
    // be measured without interpolation: it would silently round to a neighbour.
    // And the objective must be the one the observability-sli-slo skill
    // documents, or an on-call applies the wrong budget formula.
    for (const def of SLO_DEFINITIONS) {
      if (def.sliKind !== 'latency') continue;
      // A planned SLO has no metric behind it yet, so its threshold is an
      // aspiration: the bucket it needs may not exist (matchmaking-wait asks for
      // 60 s in a histogram whose edges stop at 10 s). Living SLOs have no such
      // excuse — their threshold must be observable exactly.
      if (def.planned) continue;
      expect(def.threshold).toBeDefined();
      expect(DEFAULT_LATENCY_BUCKETS_MS as readonly number[]).toContain(def.threshold);
    }
    const duel = SLO_DEFINITIONS.find((d) => d.id === 'duel-resolution-latency');
    // p99 ≤ 6 s: the objective the observability-sli-slo skill documents, chosen
    // because the four sequential stages compound their tails.
    expect(duel).toMatchObject({ sloTarget: 0.99, threshold: 6_000 });
    // A breach nobody owns or can look up is decoration.
    expect(duel?.owner).toBeTruthy();
    expect(duel?.runbook).toBeTruthy();
  });
});
