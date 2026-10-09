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

/**
 * Google SRE Workbook, "Multiwindow, Multi-Burn-Rate Alerts" (Table 5-8).
 *
 * A tier fires only when BOTH its long window and its short window exceed the
 * burn rate. The short window (1/12 of the long one) is what stops the alert
 * ~5 minutes after the incident instead of an hour later — it exists to cut the
 * reset time, so dropping it is not a simplification. Tiers are ordered most
 * severe first: the first match wins, which is the Workbook's alert suppression.
 *
 * The third row is a "ticket" there. Our severity model has page/warn and a
 * ticket means exactly "tell someone, do not wake them", which is what `warn`
 * already means here.
 */
const BURN_TIERS = [
  {
    severity: 'page' as const,
    longMs: 3_600_000, // 1 hour
    shortMs: 300_000, // 5 minutes
    burnRate: 14.4, // 2 % of a 30-day budget
    label: 'fast-burn-2pct-1h',
  },
  {
    severity: 'page' as const,
    longMs: 21_600_000, // 6 hours
    shortMs: 1_800_000, // 30 minutes
    burnRate: 6, // 5 % of a 30-day budget
    label: 'slow-burn-5pct-6h',
  },
  {
    severity: 'warn' as const,
    longMs: 259_200_000, // 3 days
    shortMs: 21_600_000, // 6 hours
    burnRate: 1, // 10 % of a 30-day budget
    label: 'ticket-10pct-3d',
  },
] as const;

/**
 * Minimum observations the SHORT window needs before a tier may fire.
 *
 * The Workbook's "Low-Traffic Services" section is explicit about why: at ~10
 * requests an hour, a single failure is a 10 % error rate and a 1000x burn,
 * which pages immediately — and a budget that allows seven failures a month is
 * not a budget anyone can defend. CryptoDuels launches with exactly that traffic
 * profile, so the guard is not optional: an alert needs a sample to stand on.
 */
const MIN_SHORT_WINDOW_SAMPLES = 10;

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
      'p99 ≤ 6 000 ms for duel resolution (matchmaking + VRF + on-chain tx) — the objective the ' +
      'observability-sli-slo skill documents. With four sequential dependent stages the tail ' +
      'compounds (Dean & Barroso, The Tail at Scale), so a p95 objective hides exactly the duels ' +
      'that hang with funds in escrow. Measured from the duelResolutionLatency histogram ' +
      'cumulative buckets, observed in duels/state.ts resolveDuel() — the single choke point ' +
      'every resolution path passes through.',
    sliKind: 'latency',
    sloTarget: 0.99,
    threshold: 6_000,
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
/**
 * The tier verdict for a definition, or `null` when it cannot be evaluated.
 * Shared by the alerts and by /sloz so an on-call never sees two answers.
 */
function windowsSeverity(
  definition: SLODefinition,
  snapshot: object,
  now: number,
): SLOSeverity | null {
  if (definition.planned || definition.sliKind !== 'latency') return null;

  // Not enough data to speak is NOT health. An empty histogram used to fall
  // through to 'ok' here, which is the one thing this module refuses to do:
  // reporting a healthy SLO on no evidence. Same for a window too thin to
  // evaluate — the Workbook's low-traffic section is about a service that pages
  // on a single failure, and the honest answer there is "we cannot tell yet".
  const observations = getLatencyObservations(snapshot);
  if (observations == null || observations.length < MIN_SHORT_WINDOW_SAMPLES) return 'unknown';

  // Most severe tier first: the first one whose LONG and SHORT windows both
  // exceed its burn rate wins, and the rest are suppressed by construction.
  for (const tier of BURN_TIERS) {
    const longSli = computeSliInWindow(definition, snapshot, now, tier.longMs);
    const shortSli = computeSliInWindow(
      definition,
      snapshot,
      now,
      tier.shortMs,
      MIN_SHORT_WINDOW_SAMPLES,
    );
    if (longSli == null || shortSli == null) continue;

    const longBurn = computeBurnRate(definition, longSli);
    const shortBurn = computeBurnRate(definition, shortSli);
    if (longBurn == null || shortBurn == null) continue;

    if (longBurn >= tier.burnRate && shortBurn >= tier.burnRate) return tier.severity;
  }
  return 'ok';
}

/**
 * Severity from a single burn-rate number.
 *
 * Falls back to the tiers' own rates, so a change in the alerting table cannot
 * leave this out of step. Note that the two page rows (14.4 and 6) collapse here:
 * with one window and no short-window confirmation, 14.4x is simply a special
 * case of 6x. The distinction only exists in `windowsSeverity`.
 */
function severityFor(sli: number | null, burnRate: number | null): SLOSeverity {
  if (sli == null) return 'unknown';
  if (burnRate == null) return 'ok';
  if (burnRate >= BURN_TIERS[1].burnRate) return BURN_TIERS[1].severity; // 6x → page
  if (burnRate >= BURN_TIERS[2].burnRate) return BURN_TIERS[2].severity; // 1x → warn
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
  now: number = Date.now(),
  snapshot: object = metrics.snapshot(),
): Array<{ id: string; severity: SLOSeverity; reason?: string; tier?: string }> {
  return SLO_DEFINITIONS.map((def) => {
    // A ratio SLI has no computation behind it yet. Marked `planned` it is
    // honestly absent from the catalog; unmarked it would report `unknown`,
    // which reads exactly like "no samples" to an on-call. Say which it is.
    if (def.sliKind === 'ratio' && !def.planned) {
      return { id: def.id, severity: 'unknown' as const, reason: 'ratio_sli_not_implemented' };
    }
    if (def.planned) {
      return { id: def.id, severity: 'unknown' as const, reason: 'planned_metric_not_emitted' };
    }

    const severity = windowsSeverity(def, snapshot, now) ?? 'unknown';
    const tier = BURN_TIERS.find((t) => t.severity === severity)?.label;
    return { id: def.id, severity, ...(tier && severity !== 'ok' ? { tier } : {}) };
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
export function evaluateSingle(
  definition: SLODefinition,
  snapshot: object,
  now: number = Date.now(),
): SLOStatusEntry {
  const sli = computeSli(definition, snapshot);
  const burnRate = computeBurnRate(definition, sli);
  const budget = computeErrorBudget(definition, sli);

  // The severity shown on /sloz is the SAME multi-window verdict the alerts use:
  // an on-call reading this must not see a different answer from the page they
  // just received. Planned and ratio SLIs have no windows to evaluate.
  const severity = windowsSeverity(definition, snapshot, now) ?? severityFor(sli, burnRate);

  return {
    id: definition.id,
    name: definition.name,
    sli,
    error_budget: budget,
    burnRate,
    severity,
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
/**
 * The latency observations of the duel-resolution histogram, or null.
 */
function getLatencyObservations(snapshot: object): Array<{ value: number; at: number }> | null {
  const hist = getLatencyHistogram(snapshot);
  if (hist == null) return null;
  return Array.isArray(hist.observations) ? hist.observations : null;
}

/**
 * SLI observed INSIDE a window, computed from the raw timestamped observations.
 *
 * Returns null when the window holds fewer than `minSamples` observations — the
 * caller must never turn "not enough data to know" into "healthy" or into a
 * page, which is the failure mode the Workbook's low-traffic section describes.
 */
function computeSliInWindow(
  definition: SLODefinition,
  snapshot: object,
  nowMs: number,
  windowMs: number,
  minSamples = 1,
): number | null {
  const threshold = definition.threshold;
  if (threshold == null) return null;
  const observations = getLatencyObservations(snapshot);
  if (observations == null) return null;

  const from = nowMs - windowMs;
  const inWindow = observations.filter((o) => o.at >= from);
  if (inWindow.length < minSamples) return null;

  const within = inWindow.filter((o) => o.value <= threshold).length;
  return within / inWindow.length;
}

function getLatencyHistogram(snapshot: object): HistogramSnapshot | null {
  const s = snapshot as Record<string, unknown>;
  const duels = s.duels as Record<string, unknown> | undefined;
  if (!duels) return null;
  const hist = duels.resolutionLatency;
  if (hist == null || typeof hist !== 'object') return null;
  return hist as HistogramSnapshot;
}
