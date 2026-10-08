/**
 * SLO definitions, SLI computation, error-budget accounting, and burn-rate alerts.
 *
 * Pure computation (no I/O, no Redis). O(buckets) per evaluation — safe to call
 * on every scrape even with tens of thousands of concurrent players.
 *
 * Burn-rate thresholds sourced from the Google SRE Workbook via the
 * `observability-sli-slo` skill reference (see references/sli-slo-examples.md):
 *
 *   - 14.4× fast burn → page  (2 % budget in 1 h)
 *   -  3.0× slow burn → warn  (10 % budget in 1 d)
 *   -   1.0× very slow burn → ticket  (informational, mapped to ok)
 *
 * The original model requires both long-window and short-window to exceed
 * the threshold; this single-window implementation only checks the long-window
 * values (short-window data requires time-stamped observations not yet emitted).
 *
 * Error-budget fields use snake_case (`error_budget`, `budget_total_pct`, …) so
 * they can be wired directly into Prometheus-style dashboards and alerting rules
 * without renaming.
 */

import { type HistogramSnapshot, METRIC_PREFIX, metrics } from './metrics.js';

// ── Types ────────────────────────────────────────────────────────────

/** How the SLI is computed from the metric source. */
export type SLIKind = 'latency' | 'ratio';

/**
 * A single SLO definition — declarative registry, zero I/O.
 *
 * `snake_case` error-budget field names (`error_budget`…) are Prometheus
 * conventions: Grafana/Alertmanager dashboards reference these verbatim.
 */
export interface SLODefinition {
  /** Unique identifier, e.g. `'duel-resolution-latency'`. */
  id: string;
  /** Human-readable display name. */
  name: string;
  /** One-sentence description of the service guarantee. */
  description: string;
  /** Latency histogram proportion or success/ratio counter. */
  sliKind: SLIKind;
  /** Target proportion, e.g. `0.99` → 99 % of requests within threshold. */
  sloTarget: number;
  /**
   * Latency threshold in ms. MUST be one of `DEFAULT_LATENCY_BUCKETS_MS`: the
   * SLI reads histogram buckets, so a threshold falling between two edges
   * cannot be measured without interpolation — pick the bucket that states the
   * guarantee exactly, or add one. `slo.test.ts` pins this invariant.
   */
  threshold?: number;
  /** Who gets paged when this SLO breaches. */
  owner?: string;
  /** Repository-relative path an on-call reads first. A breach without one is decoration. */
  runbook?: string;
  /**
   * When `true` the SLO is registered in the catalog but excluded from live
   * `/sloz` output until the underlying metric/labels are wired.
   */
  planned?: true;
}

/** Per-SLO result returned by `evaluateSloAlerts` / `sloStatus`. */
export type SLOSeverity = 'ok' | 'warn' | 'page' | 'unknown';

export interface SLOStatusEntry {
  id: string;
  name: string;
  /** Observed SLI `[0..1]`, or `null` when no samples are available. */
  sli: number | null;
  /**
   * Error-budget fractions expressed as percentages.
   * Snake_case keys match Prometheus field conventions for dashboards
   * and alerting rules — no renaming step needed.
   */
  error_budget: {
    budget_total_pct: number; // e.g. 5  (5 %)
    budget_consumed_pct: number; // 0-100
    budget_remaining_pct: number;
  };
  /** Burn rate: `errorRate / (1 - sloTarget)`. `null` when SLI is unknown. */
  burnRate: number | null;
  /** Who to page. Omitted when the definition declares no owner. */
  owner?: string;
  /** What they read first. Omitted when the definition declares no runbook. */
  runbook?: string;
  severity: SLOSeverity;
  /** Present when the SLO is `planned: true`. */
  planned?: true;
}

/** Burn-rate tiers from the Google SRE multi-window model (long-window values only). */
const BURN_TIERS = [
  { severity: 'page' as const, threshold: 14.4, label: 'fast-burn-2pct-1h' },
  { severity: 'warn' as const, threshold: 3, label: 'slow-burn-10pct-1d' },
  { severity: 'ok' as const, threshold: 0, label: 'normal' },
] as const;

// ── SLO Definitions ─────────────────────────────────────────────────

/**
 * Declarative SLO registry.
 *
 * duel-resolution-latency — computed from the histogram in `metrics.ts`
 *   (`DEFAULT_LATENCY_BUCKETS_MS` includes a 5 000 ms boundary).
 *
 * matchmaking-wait — planned: true.  The reference suggests using the
 *   `QUEUE_TIMEOUT_S` tier map (from `matchmaking/queue-timeout.ts`) as the
 *   source; no histogram is emitted yet for matchmaking wait times.
 *   See also `checkCongestion` in `matchmaking/congestion.ts` which fires at
 *   80 % of the tier timeout as a pre-SLO congestion signal.
 *
 * rpc-availability — planned: true.  The reference counter (`operatorTxSuccessRate`
 *   with labels `{ status: "success" | "failed" }`) is not yet wired.
 */
export const SLO_DEFINITIONS: readonly SLODefinition[] = Object.freeze([
  {
    id: 'duel-resolution-latency',
    name: 'Duel Resolution Latency',
    description:
      '95 % of duels resolve within 5 000 ms (matchmaking + VRF + on-chain tx). ' +
      'Measured from the duelResolutionLatency histogram cumulative buckets, observed in ' +
      'duels/state.ts resolveDuel() — the single choke point every resolution path passes ' +
      'through. DISCREPANCY, deliberately not resolved here: the observability-sli-slo skill ' +
      'documents p99 ≤ 6 s for this same service, which is a different promise (which tail do ' +
      'we stand behind?). Pick one and change this definition or the skill — never both by ' +
      'accident.',
    sliKind: 'latency',
    sloTarget: 0.95,
    threshold: 5_000,
    owner: 'worker',
    runbook: 'docs/runbooks/vrf-callback-stuck.md',
  },
  {
    id: 'matchmaking-wait',
    name: 'Matchmaking Wait Time',
    description:
      '95 % of matchmaking waits fit within the tier timeout. ' +
      'Threshold sourced from QUEUE_TIMEOUT_S in ' +
      'matchmaking/queue-timeout.ts (median tier = 60 s). ' +
      'planned: true — no histogram metric emitted yet.',
    sliKind: 'latency',
    sloTarget: 0.95,
    threshold: 60_000,
    planned: true,
  },
  {
    id: 'rpc-availability',
    name: 'RPC Availability',
    description:
      '99 % of Ronin RPC calls return successfully. ' +
      'Requires a counter with labels { status: "success" | "failure" }. ' +
      'planned: true — metrics.rpcRequests labels are not yet standardized.',
    sliKind: 'ratio',
    sloTarget: 0.99,
    planned: true,
  },
]);

// ── SLI Computation ──────────────────────────────────────────────────

/**
 * Compute the observed SLI from a definition + snapshot.
 *
 * Returns `null` when there are zero samples — we never fabricate a value.
 *
 * For `latency` SLIs: the proportion of histogram observations at or below the
 * threshold, computed from cumulative `le` buckets (Prometheus semantics).
 *
 * For `ratio` SLIs: the proportion of success counts over total counts from a
 * counter.  Returns `null` until the counter labels are wired.
 *
 * O(buckets) per call — safe to invoke on every scrape even with tens of
 * thousands of concurrent players.
 */
export function computeSli(definition: SLODefinition, snapshot: object): number | null {
  if (definition.sliKind === 'latency' && definition.threshold != null) {
    const hist = getLatencyHistogram(snapshot);
    if (hist == null) return null;

    const { buckets, count } = hist;
    if (count === 0) return null;

    // Cumulative bucket: pick the first bucket whose `le` >= threshold.
    let leCount = count; // default: all counts when nothing ≤ threshold
    for (const b of buckets) {
      if (b.le >= definition.threshold) {
        leCount = b.count;
        break;
      }
    }

    return leCount / count;
  }

  if (definition.sliKind === 'ratio') {
    return computeRatioSli(definition, snapshot);
  }

  return null;
}

/**
 * Compute the observed SLI from a ratio counter (success / total).
 *
 * Returns `null` when the counter has no data or the expected labels are
 * not yet emitted — we never fabricate 100 %.
 */
function computeRatioSli(_definition: SLODefinition, _snapshot: object): number | null {
  // Not computable yet: the rpc counter labels are not standardized, so
  // success/failure counts cannot be separated. The `rpc-availability` SLO
  // carries `planned: true` and is excluded from live /sloz output until the
  // labels are wired.
  //
  // `null` here means "no samples" everywhere else in this module, so it must
  // NOT be the only signal for "not implemented": `evaluateSloAlerts` marks a
  // ratio SLO that is not `planned` with `reason: 'ratio_sli_not_implemented'`,
  // which is what keeps the two apart. Never fabricate a 100 % SLI.
  return null;
}

// ── Error Budget ─────────────────────────────────────────────────────

/**
 * Compute error-budget fractions for an SLO.
 *
 * Returns snake_case field names (`budget_total_pct`, …) so these values
 * can be wired directly into Prometheus-style dashboards without renaming.
 *
 * Budget is expressed as a percentage (0–100).  E.g. target 0.95 → total
 * budget 5 %.
 *
 * Division-by-zero guard: when `sloTarget` is 1.0 (zero error budget allowed),
 * the consumed fraction is 0 when SLI is 1 (never exceeds) and 100 when SLI < 1
 * (any error exhausts the entire budget).
 */
export function computeErrorBudget(
  definition: SLODefinition,
  sli: number | null,
): { budget_total_pct: number; budget_consumed_pct: number; budget_remaining_pct: number } {
  const budgetTotal = 1 - definition.sloTarget; // e.g. 0.05

  const budgetTotalPct = Math.round(budgetTotal * 100);

  if (sli == null) {
    return {
      budget_total_pct: budgetTotalPct,
      budget_consumed_pct: 0,
      budget_remaining_pct: 100, // all budget still available — nothing consumed
    };
  }

  // Zero error budget guard — sloTarget == 1 means any error is fatal.
  if (budgetTotal === 0) {
    return {
      budget_total_pct: 0,
      budget_consumed_pct: sli >= 1 ? 0 : 100,
      budget_remaining_pct: sli >= 1 ? 0 : 0,
    };
  }

  // errorRate = 1 - sli.  consumed = (errorRate / budgetTotal) * 100 %.
  const errorRate = 1 - sli;
  const consumed = (errorRate / budgetTotal) * 100;
  return {
    budget_total_pct: budgetTotalPct,
    budget_consumed_pct: Math.min(100, consumed),
    budget_remaining_pct: Math.max(0, 100 - consumed),
  };
}

// ── Burn Rate ────────────────────────────────────────────────────────

/**
 * Compute the burn rate: `errorRate / errorBudget` (Google SRE multi-window).
 *
 * A burn rate of 1 means the budget is exhausted exactly at the end of the
 * observation window.  14.4 means ~2 days of budget consumed.
 *
 * Returns `null` when SLI is unknown (no data) — we must never compute a
 * burn rate on fabricated data, and must never page on no-data.
 *
 * When `sloTarget` is 1.0 (zero error budget), any error produces infinite
 * burn rate.
 */
export function computeBurnRate(definition: SLODefinition, sli: number | null): number | null {
  if (sli == null) return null;

  const budget = 1 - definition.sloTarget;
  if (budget === 0) {
    return sli < 1 ? Number.POSITIVE_INFINITY : 0;
  }

  const errorRate = 1 - sli;
  return errorRate / budget;
}

// ── Alert Evaluation ─────────────────────────────────────────────────

/**
 * Severity from the burn-rate tier table. Single source of truth for the
 * tiering rules — used by `evaluateSloAlerts` and `evaluateSingle`.
 *
 * Rules:
 *   - no data (SLI `null`) → `'unknown'` — never page on missing data and
 *     never report ok either.
 *   - highest matching tier wins (page takes priority over warn).
 *   - burns below the lowest alerting tier threshold → `'ok'`.
 */
function severityFor(sli: number | null, burnRate: number | null): SLOSeverity {
  if (sli == null) return 'unknown';
  if (burnRate == null) return 'ok';
  if (burnRate >= BURN_TIERS[0].threshold) return BURN_TIERS[0].severity; // page
  if (burnRate >= BURN_TIERS[1].threshold) return BURN_TIERS[1].severity; // warn
  return 'ok';
}

/**
 * Evaluate severity per burn-rate tier for every definition.
 *
 * Uses the long-window thresholds from the Google SRE multi-burn model
 * (via the skill reference).  Both long and short windows must exceed the
 * threshold in the full model; this single-window implementation only
 * checks the long-window value.
 *
 * The optional `now` parameter is reserved for future time-window filtering
 * (e.g. evaluating only observations within the last N minutes).
 *
 * Rules:
 *   - no data (SLI `null`) → `'unknown'` — never page on missing data.
 *   - highest matching tier wins (page takes priority over warn).
 *   - burns below the lowest tier threshold → `'ok'`.
 */
export function evaluateSloAlerts(
  now?: number,
): Array<{ id: string; severity: SLOSeverity; reason?: string }> {
  void now; // Reserved for future multi-window evaluation
  const snapshot = metrics.snapshot();
  return SLO_DEFINITIONS.map((def) => {
    // A ratio SLI has no computation behind it yet. Marked `planned` it is
    // honestly absent from the catalog; unmarked it would report `unknown`,
    // which reads exactly like "no samples" to an on-call. Say which it is.
    const notImplemented = def.sliKind === 'ratio' && !def.planned;
    const sli = computeSli(def, snapshot);
    return {
      id: def.id,
      severity: severityFor(sli, computeBurnRate(def, sli)),
      ...(notImplemented ? { reason: 'ratio_sli_not_implemented' } : {}),
    };
  });
}

/**
 * Aggregate SLO status — returns a JSON-ready object for the `/sloz` route.
 *
 * Non-planned SLOs appear in the output; planned SLOs are excluded because
 * their SLI cannot yet be computed from available metrics.
 *
 * The exported `SLO_METRIC_NAME` constant tells future Prometheus mappings
 * which metric name to reference.  The actual gauge value is computed on-read
 * from the snapshot (no prom-client dependency).
 */
export function sloStatus(snapshot?: object): {
  timestamp: string;
  slos: SLOStatusEntry[];
} {
  const snap = snapshot ?? metrics.snapshot();
  const now = new Date().toISOString();

  const allSlos = SLO_DEFINITIONS.map((def) => evaluateSingle(def, snap));
  // Only live SLOs appear in /sloz; planned ones are omitted.
  const slos = allSlos.filter((s) => !s.planned);

  return { timestamp: now, slos };
}

/**
 * Full per-SLO status entry — used internally by `sloStatus` and
 * exposed for direct consumption when the caller needs the full payload.
 */
export function evaluateSingle(definition: SLODefinition, snapshot: object): SLOStatusEntry {
  const sli = computeSli(definition, snapshot);
  const burnRate = computeBurnRate(definition, sli);
  const budget = computeErrorBudget(definition, sli);

  return {
    id: definition.id,
    name: definition.name,
    sli,
    error_budget: budget,
    burnRate,
    severity: severityFor(sli, burnRate),
    ...(definition.owner ? { owner: definition.owner } : {}),
    ...(definition.runbook ? { runbook: definition.runbook } : {}),
    ...(definition.planned ? { planned: true } : {}),
  };
}

// ── Prometheus metric name (future mapping) ──────────────────────────

/**
 * Canonical name for the error-budget gauge that an external Prometheus
 * exporter would emit.  The internal Gauge class has no label support
 * and adding prom-client is out of scope, so we compute the value on-read
 * from the snapshot and leave the exporter to wire it.
 */
export const SLO_METRIC_NAME = `${METRIC_PREFIX}error_budget_remaining_pct`;

// ── Private: snapshot traversal ──────────────────────────────────────

/**
 * Navigate the snapshot object to locate the latency histogram.
 *
 * Structure mirrors `metrics.snapshot()`: `duels.resolutionLatency`.
 * We hard-code the path (there is exactly one latency histogram in the
 * worker) for simplicity and performance.
 */
function getLatencyHistogram(snapshot: object): HistogramSnapshot | null {
  const s = snapshot as Record<string, unknown>;
  const duels = s.duels as Record<string, unknown> | undefined;
  if (!duels) return null;
  const hist = duels.resolutionLatency;
  if (hist == null || typeof hist !== 'object') return null;
  return hist as HistogramSnapshot;
}
