---
name: observability-sli-slo
description: >-
  SLI/SLO observability framework for CryptoDuels. Service Level
  Indicators (duel resolution latency, matchmaking wait, WS uptime,
  VRF callback time, operator tx success rate), SLO targets and error
  budgets, custom metrics (counters, histograms, gauges), alerting
  thresholds, burn rate alerts, and dashboard design.
  Triggers on SLI, SLO, SLA, error budget, metric, counter, histogram,
  gauge, alert, threshold, latency, availability, uptime, dashboard.
trigger: "cuando se definen objetivos de servicio o métricas custom"
scope: shared
auto_invoke:
  - "Defining SLIs and SLOs for the platform"
  - "Implementing custom metrics for the worker"
  - "Setting up alerting thresholds"
  - "Designing observability dashboards"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*metric*"
    - "**/*sli*"
    - "**/*slo*"
    - "**/*alert*"
    - "**/*dashboard*"
  priority: 60
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/sli-slo-examples.md` — load only when defining specific SLIs, SLOs, or dashboard configurations
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-02. Sentry v10.47 (OTel v2, FID→INP). Railway: DB metrics + network flows (Jan 2026). SLI/SLO framework vigente.

# Observability: SLI/SLO Framework for CryptoDuels

## 1. SLI vs SLO vs SLA

| Term | Definition | Owner | Consequence if missed |
|------|-----------|-------|----------------------|
| **SLI** (Indicator) | Quantitative measure of a service aspect (ratio of good events / total events) | Engineering | Visibility only |
| **SLO** (Objective) | Internal target for an SLI over a time window ("p95 < 10s, 99.5% of time") | Engineering | Error budget depleted → freeze deploys |
| **SLA** (Agreement) | External contract with users; includes financial penalties | Legal + Eng | Compensation, churn, reputation |

> CryptoDuels currently has **no formal SLA** — users deposit real USDC and trust the platform. SLOs are internal reliability contracts enforced via error budgets. Treat them as serious as an SLA.

**SLI formula:** `SLI = (good events) / (total valid events)`

## 2. Four Golden Signals

| Signal | What it measures | CryptoDuels mapping |
|--------|-----------------|---------------------|
| **Latency** | Time to serve a request | Duel resolution, VRF callback, matchmaking wait |
| **Traffic** | Request / event volume | Duels created/hr, WS connections, matchmaking queue depth |
| **Errors** | Fraction of failed requests | Operator tx failures, HTTP 5xx rate, VRF reverts |
| **Saturation** | Resource utilization | Nonce queue depth, WS connection count, operator RON balance |

## 3. SLI Types

| Type | Measures | Example |
|------|---------|---------|
| **Availability** | % successful requests | Operator tx success rate |
| **Latency** | Time to complete | Duel resolution p95 |
| **Correctness** | Output matches expected | VRF result applied correctly |
| **Freshness** | How recent is the data | Time since last on-chain event synced |
| **Saturation** | Capacity headroom | Nonce queue depth < threshold |

## 4. CryptoDuels SLIs

| SLI | Description | Measurement | Unit |
|-----|------------|-------------|------|
| `duel_resolution_latency` | `createDuel` tx confirmed → `DuelResolved` event | p50, p95, p99 | seconds |
| `matchmaking_wait` | Player joins queue → matched with opponent | p50, p95 | seconds |
| `ws_connection_uptime` | % of session time with WS connected | ratio | % |
| `vrf_callback_latency` | VRF request submitted → `_fulfillRandomSeed` callback | p50, p95 | seconds |
| `operator_tx_success_rate` | Successful txs / total tx attempts | ratio | % |
| `api_error_rate` | HTTP 5xx / total HTTP responses | ratio | % |
| `ws_message_latency` | Server sends event → client receives ACK | p95 | milliseconds |

## 5. CryptoDuels SLOs

| SLI | SLO Target | Window | Rationale |
|-----|-----------|--------|-----------|
| Duel resolution p95 | < 10s | 30 days | VRF ~3-5s + tx ~3s + buffer. Players waiting real USDC outcomes |
| Duel resolution p99 | < 20s | 30 days | Handles Ronin congestion spikes |
| Matchmaking wait p95 | < 30s | 30 days | Player pool dependent; 30s is acceptable pre-MVP |
| WS connection uptime | ≥ 99.5% | 30 days | ~3.6h allowable downtime/month |
| VRF callback p95 | < 8s | 30 days | VRF target is 3-5s; buffer for network conditions |
| Operator tx success rate | ≥ 99% | 30 days | 1 failed tx per 100 is hard limit before player funds at risk |
| API error rate | < 1% | 30 days | 1xx–4xx are not errors; only 5xx counts |

> Start conservative. Tighten SLOs once you have 30 days of production data.

## 6. Error Budgets

**Formula:** `error_budget = (1 - SLO) × period`

| SLO | Error Budget (30 days) | In hours |
|-----|----------------------|---------|
| 99.5% WS uptime | 0.5% of 30d | ~3.6h |
| 99% operator tx success | 1% of tx | 1 in 100 |
| < 1% API error rate | 1% of requests | — |
| Duel resolution p95 < 10s | 5% of duels may exceed 10s | — |

**Policy when budget is exhausted:**
1. Freeze non-critical deploys
2. Assign on-call engineer to reliability work
3. Post-mortem required before resuming feature work
4. If operator tx success drops below 99%: halt duel creation, investigate nonce/RPC

## 7. Metric Types

| Type | Behavior | When to use | Never use for |
|------|---------|------------|---------------|
| **Counter** | Monotonically increasing; resets on restart | Events that accumulate (tx sent, duels created, errors) | Values that can decrease |
| **Gauge** | Snapshot value, up or down | Current state (active WS connections, queue depth, RON balance) | Cumulative totals |
| **Histogram / Distribution** | Bucketed observations; compute percentiles | Durations, latencies, wait times | Simple counts |

## 8. CryptoDuels Custom Metrics

| Metric name | Type | Labels | Description |
|-------------|------|--------|-------------|
| `cryptoduels_duels_resolved_total` | Counter | `game`, `outcome` | Total duels resolved |
| `cryptoduels_duels_created_total` | Counter | `game` | Total duels created |
| `cryptoduels_duel_resolution_duration_seconds` | Histogram | `game` | Time from `createDuel` tx → `DuelResolved` event |
| `cryptoduels_matchmaking_wait_seconds` | Histogram | `game`, `tier` | Time from queue join → matched |
| `cryptoduels_ws_connections_active` | Gauge | — | Current active WS connections |
| `cryptoduels_ws_disconnects_total` | Counter | `reason` | WS disconnections by reason |
| `cryptoduels_operator_tx_total` | Counter | `status` (`success`\|`failed`\|`timeout`\|`replaced`) | Operator transaction outcomes |
| `cryptoduels_operator_nonce_queue_depth` | Gauge | — | Pending txs in nonce queue |
| `cryptoduels_operator_ron_balance` | Gauge | — | Operator wallet RON balance (wei) |
| `cryptoduels_vrf_callback_duration_seconds` | Histogram | — | VRF request → fulfillment callback |
| `cryptoduels_vrf_requests_total` | Counter | `status` (`fulfilled`\|`timeout`) | VRF request outcomes |
| `cryptoduels_matchmaking_queue_depth` | Gauge | `game`, `tier` | Players currently in queue |
| `cryptoduels_api_requests_total` | Counter | `method`, `path`, `status_code` | HTTP request volume |

> **Cardinality warning:** Do NOT use `player_address` or `duel_id` as metric labels — cardinality explodes. Use `game` and `tier` (bounded sets) only.

## 9. Instrumentation

### Sentry Metrics (primary — no infra required)

```ts
import * as Sentry from '@sentry/node';

// Counter
Sentry.metrics.count('cryptoduels_duels_resolved_total', 1, {
  attributes: { game: 'coin-flip', outcome: 'challenger_won' },
});

// Distribution (histogram equivalent)
Sentry.metrics.distribution('cryptoduels_duel_resolution_duration_seconds', durationSecs, {
  unit: 'second',
  attributes: { game: 'dice' },
});

// Gauge
Sentry.metrics.gauge('cryptoduels_ws_connections_active', activeCount);
Sentry.metrics.gauge('cryptoduels_operator_ron_balance', Number(ronWei));
```

Requirements: `@sentry/node` v10.25.0+. No extra setup beyond `Sentry.init()`.

### prom-client (if self-hosted Prometheus/Grafana)

```ts
import { Counter, Histogram, Gauge, register } from 'prom-client';

export const duelResolutionDuration = new Histogram({
  name: 'cryptoduels_duel_resolution_duration_seconds',
  help: 'Duel resolution time from createDuel tx to DuelResolved event',
  labelNames: ['game'],
  buckets: [1, 2, 3, 5, 8, 10, 15, 20, 30],
});

export const operatorTxTotal = new Counter({
  name: 'cryptoduels_operator_tx_total',
  help: 'Operator transaction outcomes',
  labelNames: ['status'],
});

export const wsConnectionsActive = new Gauge({
  name: 'cryptoduels_ws_connections_active',
  help: 'Active WebSocket connections',
});

// Expose /metrics endpoint
app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});
```

## 10. Alerting Strategy

### Burn Rate Alerts (Multi-Window)

Burn rate = `error_rate / (1 - SLO)`. A burn rate of 1 = budget consumed at exactly the SLO-allowed pace over 30 days. A burn rate of 14.4 = budget consumed in ~2 days.

**Both windows must fire simultaneously** — prevents stale long-window data from re-alerting after an incident resolves.

| Severity | Long window | Short window | Burn rate threshold | Budget consumed | Action |
|----------|------------|--------------|--------------------|-----------------|----|
| Page (critical) | 1h | 5min | 14.4 | ~2% | Wake on-call |
| Page (high) | 6h | 30min | 6 | ~5% | Notify on-call |
| Ticket | 3d | 6h | 1 | ~10% | Create issue |

### CryptoDuels Alert Rules

| Alert | Condition | Severity |
|-------|-----------|----------|
| Operator tx failure spike | `operator_tx_total{status="failed"}` burn rate > 6 (6h/30min) | Page |
| Duel resolution p95 > 10s | 5% of duel resolutions exceed 10s over 1h | Page |
| VRF callback timeout | `vrf_requests_total{status="timeout"}` > 0 in 15min | Page |
| Operator RON balance low | `operator_ron_balance` < 0.5 RON | Ticket |
| WS disconnect spike | `ws_disconnects_total{reason!="normal"}` burn rate > 6 | Ticket |
| Nonce queue depth | `operator_nonce_queue_depth` > 10 for 5min | Ticket |

> **Low-traffic caveat:** CryptoDuels is early-stage. At < 50 duels/hour, a single failed tx can spike burn rate artificially. Tune thresholds after 30 days of production data.

## 11. Dashboard Design

### Ops Dashboard Layout

| Row | Panels | Purpose |
|-----|--------|---------|
| **Row 1 — SLO Status** | WS uptime SLO gauge, Operator tx SLO gauge, Error rate SLO gauge | At-a-glance reliability health |
| **Row 2 — Error Budgets** | Remaining budget % per SLO (30d rolling), burn rate sparkline | Budget management |
| **Row 3 — Duel Latency** | Duel resolution p50/p95/p99 over time, VRF callback p95 | Player experience |
| **Row 4 — Matchmaking** | Matchmaking wait p95, queue depth by game+tier | Match quality |
| **Row 5 — Infrastructure** | Active WS connections, operator nonce queue depth, RON balance | Operational risk |

### Dashboard Principles
- Use **red/yellow/green** status for SLO panels. Red = budget < 20% remaining.
- Show **30-day rolling window** for SLO compliance, not just current rate.
- Include **annotation overlays** for deploys and incidents on latency graphs.
- Separate dashboards for: (1) executive SLO summary, (2) engineering ops detail.

## 12. Anti-Patterns

| Anti-pattern | Problem | Fix |
|-------------|---------|-----|
| Alerting on raw error count, not rate | Low volume = false quiet; high volume = alert spam | Alert on SLO burn rate |
| SLO on internal metric (CPU, memory) | Does not reflect user experience | SLO on user-facing latency / success rate |
| High cardinality labels (`duel_id`, `player_address`) | Metric explosion, kills Prometheus / Sentry storage | Use bounded label sets (`game`, `tier`) |
| Too many SLOs | Alert fatigue, unclear ownership | Max 5-7 SLOs covering critical user paths |
| No error budget policy | Budget depleted silently, no action | Write policy before launch, enforce it |
| Same threshold for all environments | Prod paged on staging noise | Separate alert rules per environment |
| Histogram without meaningful buckets | Percentiles computed incorrectly | Set buckets around expected range (1-30s for duel resolution) |
| Alerting without runbook | On-call doesn't know what to do | Every alert must link to a runbook |
| Ignoring slow burns | 1x burn rate drains budget in 30d with no pages | Add ticket-level 3d/6h burn rate alert |
| Measuring only happy path | Misses partial failures | Instrument error paths explicitly |

## 13. Reference Map

| Topic | Skill / File |
|-------|-------------|
| Sentry error tracking + performance | `sentry` skill |
| General monitoring patterns | `monitoring-observability` skill |
| Core Web Vitals (frontend) | `core-web-vitals` skill |
| Retry/circuit breaker patterns | `resilience-patterns` skill |
| Full metrics code examples | `references/sli-slo-examples.md` |
| SLO targets defined as code | `references/sli-slo-examples.md` → `slo-config.ts` |
| Worker instrumentation points | `references/sli-slo-examples.md` → `instrumentation-points.ts` |
