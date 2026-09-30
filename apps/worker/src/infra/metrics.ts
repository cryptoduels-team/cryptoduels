/**
 * In-process metrics — lightweight observability without external dependencies.
 *
 * Exposes counters and histograms as JSON at /metricsz (health server).
 * No Prometheus/OpenTelemetry dependency — just plain objects.
 *
 * Metrics:
 *   rpc_requests_total          — counter by method + status
 *   rpc_circuit_state           — gauge (0=closed, 1=open, 2=half_open)
 *   matchmaking_queue_depth     — gauge by tier+gameType
 *   matchmaking_matches_total   — counter
 *   duel_resolution_latency_ms  — histogram (p50, p95, p99)
 *   ws_connections_active       — gauge
 *   ws_messages_total           — counter by type
 *   delivery_pending            — gauge
 *   redis_commands_total        — counter by command + status
 */

// ── Counter ───────────────────────────────────────────────────────────

interface CounterEntry {
  value: number;
  labels: Record<string, string>;
}

class Counter {
  private readonly entries = new Map<string, CounterEntry>();

  increment(labels: Record<string, string> = {}, delta = 1): void {
    if (delta < 0) throw new RangeError('Counter delta must be non-negative');
    // Prefix all label keys with the project namespace for consistency
    // with the observability-sli-slo convention (cryptoduels_ prefix).
    const prefixedLabels: Record<string, string> = {};
    for (const [k, v] of Object.entries(labels)) {
      prefixedLabels[`cryptoduels_${k}`] = v;
    }
    const key = this.labelKey(prefixedLabels);
    const entry = this.entries.get(key);
    if (entry) {
      entry.value += delta;
    } else {
      this.entries.set(key, { value: delta, labels: prefixedLabels });
    }
  }

  toJSON(): Array<{ value: number; labels: Record<string, string> }> {
    return Array.from(this.entries.values());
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
  toJSON(): number {
    return this.value;
  }
}

// ── Histogram ─────────────────────────────────────────────────────────

class Histogram {
  private values: number[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 1000) {
    this.maxSize = maxSize;
  }

  observe(value: number): void {
    this.values.push(value);
    // Ring buffer — evict oldest when full
    if (this.values.length > this.maxSize) {
      this.values = this.values.slice(-this.maxSize);
    }
  }

  toJSON(): { count: number; p50: number; p95: number; p99: number; mean: number } {
    if (this.values.length === 0) {
      return { count: 0, p50: 0, p95: 0, p99: 0, mean: 0 };
    }
    const sorted = [...this.values].sort((a, b) => a - b);
    const count = sorted.length;
    return {
      count,
      p50: sorted[Math.floor(count * 0.5)] ?? 0,
      p95: sorted[Math.floor(count * 0.95)] ?? 0,
      p99: sorted[Math.floor(count * 0.99)] ?? 0,
      mean: Math.round(sorted.reduce((a, b) => a + b, 0) / count),
    };
  }
}

// ── Metrics Registry ──────────────────────────────────────────────────

export const metrics = {
  // RPC
  rpcRequests: new Counter(),
  rpcCircuitState: new Gauge(), // 0=closed, 1=open, 2=half_open

  // Matchmaking
  matchmakingMatches: new Counter(),

  // Duels
  duelResolutionLatency: new Histogram(),

  // WebSocket
  wsConnectionsActive: new Gauge(),
  wsMessages: new Counter(),

  // Delivery
  deliveryPending: new Gauge(),

  // Redis
  redisCommands: new Counter(),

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
    };
  },
} as const;
