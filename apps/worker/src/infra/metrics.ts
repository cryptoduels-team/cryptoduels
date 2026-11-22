/**
 * In-process metrics — lightweight observability without external dependencies.
 *
 * Exposes counters and histograms as JSON at /metricsz (health server).
 * No Prometheus/OpenTelemetry dependency — just plain objects.
 *
 * Naming: every metric carries a canonical name prefixed `cryptoduels_`
 * (Prometheus/OpenTelemetry convention: `<namespace>_<subsystem>_<name>_<unit>`),
 * so a future exporter can map them 1:1 without renaming dashboards or alerts.
 *
 * Metrics:
 *   cryptoduels_rpc_requests_total          — counter by method + status
 *   cryptoduels_rpc_circuit_state           — gauge (0=closed, 1=open, 2=half_open)
 *   cryptoduels_matchmaking_matches_total   — counter
 *   cryptoduels_duel_resolution_latency_ms  — histogram (p50, p95, p99 + le buckets)
 *   cryptoduels_ws_connections_active       — gauge
 *   cryptoduels_ws_messages_total           — counter by type
 *   cryptoduels_delivery_pending            — gauge
 *   cryptoduels_redis_commands_total        — counter by command + status
 *   cryptoduels_engine_analysis_pending     — gauge (jobs waiting in queue)
 *   cryptoduels_engine_analysis_duration_ms — histogram (analysis wall-clock)
 *   cryptoduels_engine_analysis_jobs_total  — counter (completed / failed / dropped / skipped)
 */

/** Global metric-name namespace. Changing it is a breaking dashboard change. */
export const METRIC_PREFIX = 'cryptoduels_';

/**
 * Default latency buckets in milliseconds, aligned with the SLI targets of
 * `observability-sli-slo` (duel resolution p99 < 5s). Bucket edges are
 * cumulative `le` boundaries, exactly like Prometheus histograms, so p95/p99
 * can be estimated without the raw ring buffer.
 */
/**
 * Latency buckets in ms. 6 000 is not arbitrary: it is the duel-resolution SLO's
 * p99 threshold (see observability-sli-slo). The SLI reads cumulative buckets, so
 * a threshold falling between two edges can only be interpolated — the SLO would
 * measure the neighbouring bucket instead of its own guarantee.
 */
export const DEFAULT_LATENCY_BUCKETS_MS = [
  50, 100, 250, 500, 1000, 2500, 5000, 6000, 10000,
] as const;

// ── Counter ───────────────────────────────────────────────────────────

interface CounterEntry {
  value: number;
  labels: Record<string, string>;
}

class Counter {
  constructor(readonly name: string) {}

  private readonly entries = new Map<string, CounterEntry>();

  increment(labels: Record<string, string> = {}, delta = 1): void {
    if (delta < 0) throw new RangeError('Counter delta must be non-negative');
    const key = this.labelKey(labels);
    const entry = this.entries.get(key);
    if (entry) {
      entry.value += delta;
    } else {
      // Copy the labels: the caller owns its object and may reuse it (the
      // classic `labels.status = x; counter.increment(labels)` loop would
      // otherwise rewrite the labels of a series already counted).
      this.entries.set(key, { value: delta, labels: { ...labels } });
    }
  }

  toJSON(): {
    name: string;
    series: Array<{ value: number; labels: Record<string, string> }>;
  } {
    // Snapshot, do not alias: `Array.from(this.entries.values())` hands out the
    // live entries, so a consumer (or a test) editing a snapshot would corrupt
    // the in-memory store.
    return {
      name: this.name,
      series: Array.from(this.entries.values(), (entry) => ({
        value: entry.value,
        labels: { ...entry.labels },
      })),
    };
  }

  private labelKey(labels: Record<string, string>): string {
    return Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
  }
}

// ── Gauge ─────────────────────────────────────────────────────────────

class Gauge {
  constructor(readonly name: string) {}

  private value = 0;

  set(v: number): void {
    this.value = v;
  }
  inc(delta = 1): void {
    this.value += delta;
  }
  dec(delta = 1): void {
    this.value -= delta;
  }
  toJSON(): { name: string; value: number } {
    return { name: this.name, value: this.value };
  }
}

// ── Histogram ─────────────────────────────────────────────────────────

export interface HistogramSnapshot {
  name: string;
  count: number;
  p50: number;
  p95: number;
  p99: number;
  mean: number;
  /** Cumulative `le` buckets (Prometheus semantics) + +Inf. */
  buckets: Array<{ le: number; count: number }>;
  /**
   * Raw observations with their timestamps, oldest first (bounded by the ring
   * buffer). The alerting windows need time, and a bucket aggregate cannot be
   * un-aggregated: this is the data `slo.ts` filters per window.
   */
  observations: Array<{ value: number; at: number }>;
}

class Histogram {
  private values: Array<{ value: number; at: number }> = [];
  private readonly maxSize: number;
  private readonly buckets: readonly number[];

  constructor(
    readonly name: string,
    buckets: readonly number[] = DEFAULT_LATENCY_BUCKETS_MS,
    maxSize = 1000,
  ) {
    // Bucket edges must be ascending and finite, or `le` is meaningless.
    this.buckets = [...buckets].sort((a, b) => a - b).filter((b) => Number.isFinite(b) && b > 0);
    this.maxSize = maxSize;
  }

  /**
   * Record one observation. `at` is explicit so tests and replays can control
   * time — the alerting windows are defined in wall-clock terms, not in
   * "last N observations".
   */
  observe(value: number, at: number = Date.now()): void {
    if (!Number.isFinite(value)) return;
    this.values.push({ value, at });
    // Ring buffer — evict oldest when full
    if (this.values.length > this.maxSize) {
      this.values = this.values.slice(-this.maxSize);
    }
  }

  toJSON(): HistogramSnapshot {
    const empty: HistogramSnapshot = {
      name: this.name,
      count: 0,
      p50: 0,
      p95: 0,
      p99: 0,
      mean: 0,
      buckets: this.cumulativeBuckets([]),
      observations: [],
    };
    if (this.values.length === 0) return empty;

    const sorted = this.values.map((o) => o.value).sort((a, b) => a - b);
    const count = sorted.length;
    return {
      name: this.name,
      count,
      p50: sorted[Math.floor(count * 0.5)] ?? 0,
      p95: sorted[Math.floor(count * 0.95)] ?? 0,
      p99: sorted[Math.floor(count * 0.99)] ?? 0,
      mean: Math.round(sorted.reduce((a, b) => a + b, 0) / count),
      buckets: this.cumulativeBuckets(sorted),
      observations: this.values.map(({ value, at }) => ({ value, at })),
    };
  }

  private cumulativeBuckets(sorted: readonly number[]): Array<{ le: number; count: number }> {
    const out = this.buckets.map((le) => ({
      le,
      count: sorted.filter((v) => v <= le).length,
    }));
    out.push({ le: Number.POSITIVE_INFINITY, count: sorted.length });
    return out;
  }
}

// ── Metrics Registry ──────────────────────────────────────────────────

export const metrics = {
  // RPC
  rpcRequests: new Counter(`${METRIC_PREFIX}rpc_requests_total`),
  rpcCircuitState: new Gauge(`${METRIC_PREFIX}rpc_circuit_state`), // 0=closed, 1=open, 2=half_open

  // Matchmaking
  matchmakingMatches: new Counter(`${METRIC_PREFIX}matchmaking_matches_total`),

  // Duels
  duelResolutionLatency: new Histogram(
    `${METRIC_PREFIX}duel_resolution_latency_ms`,
    DEFAULT_LATENCY_BUCKETS_MS,
  ),

  // WebSocket
  wsConnectionsActive: new Gauge(`${METRIC_PREFIX}ws_connections_active`),
  wsMessages: new Counter(`${METRIC_PREFIX}ws_messages_total`),

  // Delivery
  deliveryPending: new Gauge(`${METRIC_PREFIX}delivery_pending`),

  // Redis
  redisCommands: new Counter(`${METRIC_PREFIX}redis_commands_total`),

  // Engine analysis
  engineAnalysisPending: new Gauge(`${METRIC_PREFIX}engine_analysis_pending`),
  engineAnalysisDuration: new Histogram(
    `${METRIC_PREFIX}engine_analysis_duration_ms`,
    [500, 1000, 2500, 5000, 10000, 20000, 30000, 60000],
  ),
  engineAnalysisJobsEnqueued: new Counter(`${METRIC_PREFIX}engine_analysis_jobs_enqueued_total`),
  engineAnalysisJobsCompleted: new Counter(`${METRIC_PREFIX}engine_analysis_jobs_completed_total`),
  engineAnalysisJobsFailed: new Counter(`${METRIC_PREFIX}engine_analysis_jobs_failed_total`),
  engineAnalysisJobsDropped: new Counter(`${METRIC_PREFIX}engine_analysis_jobs_dropped_total`),
  engineAnalysisJobsSkipped: new Counter(`${METRIC_PREFIX}engine_analysis_jobs_skipped_total`),

  /** Calibration-mode signal: engine-suspected side collected without scoring. Labels: `side` (white|black), `reason` (bounded codes). Never emits duelId, wallet, or move data. */
  engineCalibrationSignals: new Counter(`${METRIC_PREFIX}engine_calibration_signals_total`),

  /** Rate-limit gateway: requests served during Redis degradation (fail-open). */
  ratelimitDegraded: new Counter(`${METRIC_PREFIX}ratelimit_degraded_total`),

  /** Settlement submissions dropped by the ADR-0033 ladder (players saw "agreed" but the on-chain leg did not follow). Labels: `via` (attested|operator). */
  settleSubmissionsDropped: new Counter(`${METRIC_PREFIX}settle_submissions_dropped_total`),

  /** Snapshot all metrics as JSON — served at /metricsz */
  snapshot(): object {
    return {
      timestamp: new Date().toISOString(),
      rpc: {
        requests: metrics.rpcRequests.toJSON(),
        circuitState: metrics.rpcCircuitState.toJSON(),
      },
      matchmaking: {
        matches: metrics.matchmakingMatches.toJSON(),
      },
      duels: {
        resolutionLatency: metrics.duelResolutionLatency.toJSON(),
      },
      ws: {
        connectionsActive: metrics.wsConnectionsActive.toJSON(),
        messages: metrics.wsMessages.toJSON(),
      },
      delivery: {
        pending: metrics.deliveryPending.toJSON(),
      },
      redis: {
        commands: metrics.redisCommands.toJSON(),
      },
      settlement: {
        submissionsDropped: metrics.settleSubmissionsDropped.toJSON(),
      },
      engineAnalysis: {
        pending: metrics.engineAnalysisPending.toJSON(),
        duration: metrics.engineAnalysisDuration.toJSON(),
        enqueued: metrics.engineAnalysisJobsEnqueued.toJSON(),
        completed: metrics.engineAnalysisJobsCompleted.toJSON(),
        failed: metrics.engineAnalysisJobsFailed.toJSON(),
        dropped: metrics.engineAnalysisJobsDropped.toJSON(),
        skipped: metrics.engineAnalysisJobsSkipped.toJSON(),
        calibrationSignals: metrics.engineCalibrationSignals.toJSON(),
      },
    };
  },
} as const;
