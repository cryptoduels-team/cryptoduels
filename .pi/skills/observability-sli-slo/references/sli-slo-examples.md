# SLI/SLO Reference Examples — CryptoDuels

Three reference modules for the worker (`apps/worker/`):

1. `metrics.ts` — Custom metric definitions (Pino structured-logger bridge + prom-client)
2. `slo-config.ts` — SLO targets as code
3. `instrumentation-points.ts` — Where to call metrics in the worker

---

## metrics.ts

> **Ojo con estos ejemplos**: muestran la FORMA de llamada que se pretendía (`metricsEmitter.count(...)`,
> `metricsEmitter.distribution(...)`). Esa interfaz **no existe**: el registro real que hay en
> `apps/worker/src/infra/metrics.ts` se usa así — `metrics.<nombre>.increment({ labels }, delta)`,
> `metrics.<nombre>.set(valor)`, `metrics.<nombre>.observe(ms)` — y solo expone los ocho nombres listados
> en la skill (ver «Estado real» en `SKILL.md`). `slo-config.ts` e `instrumentation-points.ts` tampoco
> existen todavía: son los módulos que este documento describe como objetivo.

```typescript
/**
 * CryptoDuels custom metrics.
 * Vendor-neutral thin interface — backed by Pino structured-logger at MVP.
 * Can be bridged to any metrics backend (OTel SDK, vendor SDK) later.
 * prom-client (Prometheus/Grafana) is an optional secondary path.
 *
 * Usage:
 *   import { metrics } from './metrics';
 *   metrics.duelResolved('coin-flip', 'challenger_won');
 *   metrics.duelResolutionDuration('coin-flip', 6.3);
 */

// Thin metrics interface — the implementation can be swapped for any backend.
// At MVP: log to Pino structured logger wide events.
// Later: bridge to OTel SDK or vendor SDK.
// Example bridge:
// import { metricsClient } from '@some-metrics-sdk';
// const metrics = { ...metricsBridge(metricsClient) };

export const metrics = {
  // Counters
  duelResolved(game: string, outcome: 'challenger_won' | 'opponent_won') {
    // Emit via metrics.distribution interface — bridged to Pino wide events at MVP
    metricsEmitter.count('cryptoduels_duels_resolved_total', 1, { game, outcome });
  },

  duelCreated(game: string) {
    metricsEmitter.count('cryptoduels_duels_created_total', 1, { game });
  },

  operatorTx(status: 'success' | 'failed' | 'timeout' | 'replaced') {
    metricsEmitter.count('cryptoduels_operator_tx_total', 1, { status });
  },

  wsDisconnect(reason: string) {
    metricsEmitter.count('cryptoduels_ws_disconnects_total', 1, { reason });
  },

  vrfRequest(status: 'fulfilled' | 'timeout') {
    metricsEmitter.count('cryptoduels_vrf_requests_total', 1, { status });
  },

  apiRequest(method: string, path: string, statusCode: number) {
    metricsEmitter.count('cryptoduels_api_requests_total', 1, { method, path, status_code: String(statusCode) });
  },

  // Distributions (histogram equivalent — p50/p95/p99 computable)
  duelResolutionDuration(game: string, durationSeconds: number) {
    metricsEmitter.distribution(
      'cryptoduels_duel_resolution_duration_seconds',
      durationSeconds,
      { unit: 'second', attributes: { game } }
    );
  },

  matchmakingWait(game: string, tier: string, durationSeconds: number) {
    metricsEmitter.distribution(
      'cryptoduels_matchmaking_wait_seconds',
      durationSeconds,
      { unit: 'second', attributes: { game, tier } }
    );
  },

  vrfCallbackDuration(durationSeconds: number) {
    metricsEmitter.distribution(
      'cryptoduels_vrf_callback_duration_seconds',
      durationSeconds,
      { unit: 'second' }
    );
  },

  wsMessageLatency(durationMs: number) {
    metricsEmitter.distribution(
      'cryptoduels_ws_message_latency_ms',
      durationMs,
      { unit: 'millisecond' }
    );
  },

  // Gauges (point-in-time snapshots)
  wsConnectionsActive(count: number) {
    metricsEmitter.gauge('cryptoduels_ws_connections_active', count);
  },

  operatorNonceQueueDepth(depth: number) {
    metricsEmitter.gauge('cryptoduels_operator_nonce_queue_depth', depth);
  },

  operatorRonBalance(balanceWei: bigint) {
    // Convert to RON (18 decimals) for readable gauge
    const balanceRon = Number(balanceWei) / 1e18;
    metricsEmitter.gauge('cryptoduels_operator_ron_balance_ron', balanceRon);
  },

  matchmakingQueueDepth(game: string, tier: string, depth: number) {
    metricsEmitter.gauge('cryptoduels_matchmaking_queue_depth', depth, {
      attributes: { game, tier },
    });
  },
};

// ─── Metrics Emitter Interface ─────────────────────────────────────────────────
// The thin interface that all metric calls route through.
// At MVP: bridge to Pino structured logger wide events.
// Example MVP bridge:
//   const metricsEmitter = {
//     count: (name, value, attrs) => logger.info({ action: 'metric', name, value, ...attrs }),
//     distribution: (name, value, opts) => logger.info({ action: 'metric.dist', name, value, ...opts }),
//     gauge: (name, value) => logger.info({ action: 'metric.gauge', name, value }),
//   };
// When a backend is chosen (OTel, vendor SDK), replace the bridge implementation.

// ─── prom-client (optional, for self-hosted Prometheus/Grafana) ───────────────
// Uncomment if deploying alongside a Prometheus scrape endpoint.

/*
import { Counter, Histogram, Gauge, collectDefaultMetrics, register } from 'prom-client';

collectDefaultMetrics(); // Node.js GC, event loop lag, memory

export const promMetrics = {
  duelsResolvedTotal: new Counter({
    name: 'cryptoduels_duels_resolved_total',
    help: 'Total duels resolved',
    labelNames: ['game', 'outcome'] as const,
  }),

  duelResolutionDuration: new Histogram({
    name: 'cryptoduels_duel_resolution_duration_seconds',
    help: 'Duel resolution time: createDuel tx confirmed to DuelResolved event',
    labelNames: ['game'] as const,
    // Buckets tuned to expected range: VRF (3-5s) + tx (3s) + buffer
    buckets: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30],
  }),

  matchmakingWait: new Histogram({
    name: 'cryptoduels_matchmaking_wait_seconds',
    help: 'Matchmaking wait time: queue join to matched',
    labelNames: ['game', 'tier'] as const,
    buckets: [1, 2, 5, 10, 15, 20, 30, 60, 120],
  }),

  vrfCallbackDuration: new Histogram({
    name: 'cryptoduels_vrf_callback_duration_seconds',
    help: 'VRF request to fulfillment callback duration',
    labelNames: [] as const,
    buckets: [1, 2, 3, 4, 5, 6, 8, 10, 15],
  }),

  wsConnectionsActive: new Gauge({
    name: 'cryptoduels_ws_connections_active',
    help: 'Currently active WebSocket connections',
  }),

  operatorTxTotal: new Counter({
    name: 'cryptoduels_operator_tx_total',
    help: 'Operator transaction outcomes',
    labelNames: ['status'] as const,
  }),

  operatorNonceQueueDepth: new Gauge({
    name: 'cryptoduels_operator_nonce_queue_depth',
    help: 'Number of transactions pending in nonce queue',
  }),

  operatorRonBalance: new Gauge({
    name: 'cryptoduels_operator_ron_balance_ron',
    help: 'Operator wallet RON balance',
  }),

  matchmakingQueueDepth: new Gauge({
    name: 'cryptoduels_matchmaking_queue_depth',
    help: 'Players in matchmaking queue',
    labelNames: ['game', 'tier'] as const,
  }),

  vrfRequestsTotal: new Counter({
    name: 'cryptoduels_vrf_requests_total',
    help: 'VRF request outcomes',
    labelNames: ['status'] as const,
  }),
};

// Expose /metrics endpoint (add to your HTTP server):
// app.get('/metrics', async (_req, res) => {
//   res.set('Content-Type', register.contentType);
//   res.end(await register.metrics());
// });
*/
```

---

## slo-config.ts

```typescript
/**
 * SLO targets as code — single source of truth.
 * Reference these values in dashboards, alerts, and runbooks.
 */

export interface SLODefinition {
  name: string;
  description: string;
  metric: string;
  target: number;       // 0–1 (e.g. 0.995 = 99.5%)
  windowDays: number;
  errorBudget: number;  // computed: 1 - target
  unit?: string;
  threshold?: number;   // for latency SLOs: the latency threshold in seconds
  percentile?: number;  // for latency SLOs: p50=0.5, p95=0.95, p99=0.99
}

export const SLOs: Record<string, SLODefinition> = {
  // ─── NEVER-PAUSE: depends on Ronin chain uptime, not worker ─────────────────
  withdrawCancelAvailability: {
    name: 'Withdraw / cancelDuel Availability',
    description: '99.95% availability — depends on Ronin chain. Measurable but uncontrollable by worker. NEVER freeze deploys based on this SLO.',
    metric: 'cryptoduels_withdraw_availability',
    target: 0.9995,
    windowDays: 30,
    errorBudget: 0.0005, // ~21.6 minutes/month
    // NOTE: duration-based SLI. Do not trigger deploy freezes on budget exhaustion.
  },

  // ─── Controllable SLOs ──────────────────────────────────────────────────────
  depositCompletionP99: {
    name: 'Deposit Completion p99',
    description: 'p99 of full deposit funnel (approve → transferFrom → event observed) must be under 30s',
    metric: 'cryptoduels_deposit_completion_seconds',
    target: 0.99,       // 99% of deposits complete within threshold
    windowDays: 30,
    errorBudget: 0.01,  // 1% of deposits may exceed 30s
    unit: 'second',
    threshold: 30,
    percentile: 0.99,
    // SLI: Strict AND — only emitted when all 3 steps complete. Per-step metrics available for debug.
  },

  duelResolutionP99: {
    name: 'Duel Resolution Latency p99',
    description: 'p99 of duel resolution (matchmaking + VRF + resolve tx + confirmed) must be under 6s',
    metric: 'cryptoduels_duel_resolution_duration_seconds',
    target: 0.99,
    windowDays: 30,
    errorBudget: 0.01,
    unit: 'second',
    threshold: 6,
    percentile: 0.99,
    // Cross-ref: matchmaking-engine skill for internal latency budget breakdown
  },

  matchmakingWaitP99: {
    name: 'Matchmaking Wait p99',
    description: 'p99 of matchmaking wait time (queue join → match found) must be under 6s',
    metric: 'cryptoduels_matchmaking_wait_seconds',
    target: 0.99,
    windowDays: 30,
    errorBudget: 0.01,
    unit: 'second',
    threshold: 6,
    percentile: 0.99,
  },

  wsMessageLatencyP99: {
    name: 'WebSocket Message Latency p99',
    description: 'p99 of WS message round-trip (client send → server ACK) must be under 200ms',
    metric: 'cryptoduels_ws_message_latency_ms',
    target: 0.99,
    windowDays: 30,
    errorBudget: 0.01,
    unit: 'millisecond',
    threshold: 200,
    percentile: 0.99,
  },

  wsUptime: {
    name: 'WebSocket Connection Uptime',
    description: '99.5% of session time must have active WS connection',
    metric: 'cryptoduels_ws_connection_uptime',
    target: 0.995,
    windowDays: 30,
    errorBudget: 0.005, // ~3.6 hours/month (~216 minutes)
  },

  vrfCallbackP95: {
    name: 'VRF Callback Latency p95',
    description: 'p95 of VRF request-to-fulfillment must be under 8s',
    metric: 'cryptoduels_vrf_callback_duration_seconds',
    target: 0.95,
    windowDays: 30,
    errorBudget: 0.05,
    unit: 'second',
    threshold: 8,
    percentile: 0.95,
  },

  operatorTxSuccessRate: {
    name: 'Operator Transaction Success Rate',
    description: '99% of operator transactions must succeed',
    metric: 'cryptoduels_operator_tx_total',
    target: 0.99,
    windowDays: 30,
    errorBudget: 0.01, // 1 in 100 txs may fail
  },

  apiErrorRate: {
    name: 'API Error Rate',
    description: 'Less than 1% of HTTP responses must be 5xx',
    metric: 'cryptoduels_api_requests_total',
    target: 0.99,
    windowDays: 30,
    errorBudget: 0.01,
  },

  // ─── Legacy p95 targets (kept for alerting reference, not primary SLO) ──────
  duelResolutionP95: {
    name: 'Duel Resolution Latency p95 (legacy reference)',
    description: 'p95 reference — primary SLO is now p99 ≤ 6s',
    metric: 'cryptoduels_duel_resolution_duration_seconds',
    target: 0.95,
    windowDays: 30,
    errorBudget: 0.05,
    unit: 'second',
    threshold: 10,
    percentile: 0.95,
  },
};

/**
 * Burn rate thresholds for multi-window alerting.
 * Source: Google SRE Workbook "Alerting on SLOs" (validated 2026-05).
 *
 * Formula: burnRate = errorRate / (1 - SLO)
 * A burnRate of 1 = budget exhausted exactly at end of 30d window.
 * A burnRate of 14.4 = budget exhausted in ~2 days.
 *
 * Rule: BOTH long and short windows must exceed threshold to fire.
 * Short window = long window / 12 — prevents stale long-window re-alerting.
 *
 * CryptoDuels (low-traffic MVP caveat):
 * At < 50 duels/hour, a single failed tx can spike burn rate artificially.
 * Add minimum request volume condition before activating fast-burn alerts in staging.
 * Tune after 30 days of production data.
 */
export const BURN_RATE_ALERTS = [
  {
    severity: 'critical',
    action: 'page_oncall',
    description: 'Fast burn — 2% budget in 1h',
    longWindow: '1h',
    shortWindow: '5min',
    burnRate: 14.4,
    budgetConsumed: '~2% in 1h',
    applies_to: ['duelResolutionP99', 'depositCompletionP99', 'matchmakingWaitP99', 'wsMessageLatencyP99'],
  },
  {
    severity: 'high',
    action: 'notify_oncall',
    description: 'Medium burn — 5% budget in 6h',
    longWindow: '6h',
    shortWindow: '30min',
    burnRate: 6,
    budgetConsumed: '~5% in 6h',
    applies_to: ['operatorTxSuccessRate', 'wsUptime', 'vrfCallbackP95'],
  },
  {
    severity: 'warning',
    action: 'notify_channel',
    description: 'Slow burn — 10% budget in 1d',
    longWindow: '1d',
    shortWindow: '2h',
    burnRate: 3,
    budgetConsumed: '~10% in 1d',
    applies_to: 'all',
  },
  {
    severity: 'ticket',
    action: 'create_issue',
    description: 'Very slow burn — 10% budget in 3d',
    longWindow: '3d',
    shortWindow: '6h',
    burnRate: 1,
    budgetConsumed: '~10% in 3d',
    applies_to: 'all',
  },
] as const;

/**
 * Error budget reference table (30-day window = 43,200 minutes).
 * Use for quick budget calculations and deploy-freeze decisions.
 */
export const ERROR_BUDGET_REFERENCE = {
  '99.99%': { budget: 0.0001, minutesPerMonth: 4.32 },
  '99.95%': { budget: 0.0005, minutesPerMonth: 21.6, note: 'withdraw/cancelDuel NEVER-PAUSE' },
  '99.9%':  { budget: 0.001,  minutesPerMonth: 43.2, note: 'deploy freeze threshold at <10% = 4.3 min remaining' },
  '99.5%':  { budget: 0.005,  minutesPerMonth: 216 },
  '99%':    { budget: 0.01,   minutesPerMonth: 432 },
} as const;

/** Minimum operator RON balance before paging (not SLO, but critical operational signal) */
export const OPERATOR_RON_BALANCE_CRITICAL_RON = 0.5;
export const OPERATOR_RON_BALANCE_WARNING_RON = 1.0;
```

---

## instrumentation-points.ts

```typescript
/**
 * Instrumentation points for the CryptoDuels worker.
 * Shows WHERE to call metrics.ts functions, not how to implement the worker.
 *
 * Each section maps to a worker domain:
 *  - Operator sender (nonce queue + tx outcomes)
 *  - Matchmaking (queue depth + wait time)
 *  - Duel lifecycle (creation + resolution latency)
 *  - VRF (request + callback latency)
 *  - WebSocket server (connections + disconnects)
 *  - HTTP server (request counts)
 */

import { metrics } from './metrics';

// ─── Operator Sender ──────────────────────────────────────────────────────────

async function sendOperatorTx(txRequest: unknown): Promise<string> {
  metrics.operatorNonceQueueDepth(nonceQueue.length + 1); // before enqueue

  try {
    const txHash = await nonceQueue.submit(txRequest);
    metrics.operatorTx('success');
    metrics.operatorNonceQueueDepth(nonceQueue.length);
    return txHash;
  } catch (err) {
    const status = isTimeout(err) ? 'timeout' : 'failed';
    metrics.operatorTx(status);
    metrics.operatorNonceQueueDepth(nonceQueue.length);
    throw err;
  }
}

// Poll RON balance periodically (e.g. every 60s via setInterval in startup)
async function pollOperatorBalance(): Promise<void> {
  const balance = await provider.getBalance(operatorAddress);
  metrics.operatorRonBalance(balance);
}

// ─── Matchmaking ──────────────────────────────────────────────────────────────

function onPlayerJoinQueue(playerId: string, game: string, tier: string): void {
  playerJoinTimes.set(playerId, Date.now());
  metrics.matchmakingQueueDepth(game, tier, getQueueDepth(game, tier));
}

function onPlayersMatched(
  player1: string,
  player2: string,
  game: string,
  tier: string
): void {
  const now = Date.now();

  for (const playerId of [player1, player2]) {
    const joinTime = playerJoinTimes.get(playerId);
    if (joinTime !== undefined) {
      metrics.matchmakingWait(game, tier, (now - joinTime) / 1000);
      playerJoinTimes.delete(playerId);
    }
  }

  metrics.matchmakingQueueDepth(game, tier, getQueueDepth(game, tier));
}

// ─── Duel Lifecycle ───────────────────────────────────────────────────────────

async function createDuel(game: string, player1: string, player2: string): Promise<void> {
  duelCreateTimes.set(duelId, Date.now()); // store when tx is submitted
  metrics.duelCreated(game);
  await sendOperatorTx(/* createDuel calldata */);
}

// Called when DuelResolved event is received from chain
function onDuelResolved(
  duelId: string,
  game: string,
  winner: string,
  challenger: string
): void {
  const createTime = duelCreateTimes.get(duelId);
  if (createTime !== undefined) {
    const durationSeconds = (Date.now() - createTime) / 1000;
    metrics.duelResolutionDuration(game, durationSeconds);
    duelCreateTimes.delete(duelId);
  }

  const outcome = winner === challenger ? 'challenger_won' : 'opponent_won';
  metrics.duelResolved(game, outcome);
}

// ─── VRF ─────────────────────────────────────────────────────────────────────

async function requestVRF(duelId: string): Promise<void> {
  vrfRequestTimes.set(duelId, Date.now());
  await sendOperatorTx(/* VRF request calldata */);
}

// Called when _fulfillRandomSeed is triggered on-chain
function onVRFFulfilled(duelId: string): void {
  const requestTime = vrfRequestTimes.get(duelId);
  if (requestTime !== undefined) {
    const durationSeconds = (Date.now() - requestTime) / 1000;
    metrics.vrfCallbackDuration(durationSeconds);
    vrfRequestTimes.delete(duelId);
  }
  metrics.vrfRequest('fulfilled');
}

function onVRFTimeout(duelId: string): void {
  vrfRequestTimes.delete(duelId);
  metrics.vrfRequest('timeout');
}

// ─── WebSocket Server ─────────────────────────────────────────────────────────

function onWsConnect(ws: WebSocket): void {
  activeConnections.add(ws);
  metrics.wsConnectionsActive(activeConnections.size);
}

function onWsDisconnect(ws: WebSocket, reason: string): void {
  activeConnections.delete(ws);
  metrics.wsConnectionsActive(activeConnections.size);
  metrics.wsDisconnect(reason); // e.g. 'normal', 'timeout', 'error', 'kicked'
}

// ─── HTTP Server ──────────────────────────────────────────────────────────────

// Express/Fastify middleware example
function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startMs = Date.now();

  res.on('finish', () => {
    metrics.apiRequest(req.method, req.path, res.statusCode);
    // Optional: also record HTTP latency as distribution
    metrics.wsMessageLatency(Date.now() - startMs); // reuse or add dedicated metric
  });

  next();
}

// ─── Startup ─────────────────────────────────────────────────────────────────

export function startMetricsCollection(): void {
  // Poll operator balance every 60 seconds
  setInterval(pollOperatorBalance, 60_000);

  // Flush metrics on graceful shutdown (vendor-neutral)
  process.on('SIGTERM', async () => {
    // Flush pending metrics/logs before exit
    process.exit(0);
  });
}
```
