---
name: observability-sli-slo
description: >-
  SLI/SLO observability framework for CryptoDuels. Service Level
  Indicators (duel resolution latency, matchmaking wait, deposit completion,
  withdraw availability, WS latency, VRF callback time, operator tx success rate),
  SLO targets and error budgets, custom metrics (counters, histograms, gauges),
  alerting thresholds, burn rate alerts, multi-step SLI composition, and dashboard design.
  Triggers on SLI, SLO, SLA, error budget, metric, counter, histogram,
  gauge, alert, threshold, latency, availability, uptime, dashboard, deposit, withdraw.
trigger: "cuando se definen objetivos de servicio o métricas custom"
scope: shared
auto_invoke:
  - "Defining SLIs and SLOs for the platform"
  - "Implementing custom metrics for the worker"
  - "Setting up alerting thresholds"
  - "Designing observability dashboards"
  - "Deposit completion or withdraw availability monitoring"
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

> Verificado: 2026-09-08. Sentry v10.73.0 / v11-beta (OTel v1.44+). SLI/SLO core framework vigente. Updates 2026-Q2: SLOs reales CryptoDuels (deposit completion, withdraw NEVER-PAUSE, duel resolve p99 ≤6s, matchmaking p99 ≤6s, WS latency p99 ≤200ms), SLI composition multi-step funnel depósito, request-based vs duration-based SLI, error budget en minutos/mes, 4-tier MWMBR alerts confirmados Google SRE Workbook. Updates 2026-Q3: Sentry `dataCollection` privacy-compliant metrics (replaces deprecated `sendDefaultPii`), Orchestrion tracing + MongoDB/Redis auto-instrumentation, Seer Copilot handoff GA (Jun 30), Seer GitLab support GA (Jul 21), Log Pinning (Jul 21), Issue grouping mejorada (-20% duplicados), Low-Value Spans beta (Jul 8), Heatmaps Application Metrics (Jul 16), Dashboards equations (Jul 7), `@vercel/otel` OTel export (2 env vars), MongoDB Query Tracing full correlation, npm v12 `allowScripts: false` defaults. Updates 2026-Q3-late: `enableLogs` defaults `true` (10.71.0 — Sentry Logs work without opt-in; `enableLogs: false` to opt out), MCP SDK v2 stable support (10.70.0 — Sentry integration via MCP protocol), `@sentry/nextjs/config` entry point (10.73.0 — `withSentryConfig` import path for v11 compat, current path still works with deprecation warning). Updates 2026-Q4: Sentry `@sentry/node-core` deprecated (10.66.0, #22285), HTTP `http.route` attribute on routing spans (10.68.0, #22564) — habilita SLO by endpoint sin instrumentacion manual, NestJS WebSocket error capture (10.68.0, #22224 — no aplica a CryptoDuels), ioredis span dedup fix (10.67.0, #22279) — critico para queue depth metrics, OTel semantic conventions v1.43.0 (10.67.0, #22333), Autofix Browser Notifications (Aug 3), Sentinel Alerts for SLO, Dashboard QoL Improvements (Aug 10), Issue Activity Feed (Jul 28), `@sentry/node-core` removed in v11 (remove import before v11 upgrade). Updates k6 2.2.0 (Aug 10) — chromium CDP connect, log streaming, SharedArray 1GB→100MB fix.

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
| **Latency** | Time to complete | Duel resolution p99 |
| **Correctness** | Output matches expected | VRF result applied correctly |
| **Freshness** | How recent is the data | Time since last on-chain event synced |
| **Saturation** | Capacity headroom | Nonce queue depth < threshold |

### Request-based vs Duration-based SLIs

Hay dos formas de medir una SLI; la elección afecta cómo se gasta el error budget:

| Enfoque | Unidad | Fórmula | Cuándo usarlo |
|---------|--------|---------|---------------|
| **Request-based (event)** | Cada evento/petición | `good_events / total_events` | Servicios de alto tráfico; el budget se quema por volumen de fallos |
| **Duration-based (window)** | Intervalos de tiempo | `good_windows / total_windows` | Servicios de bajo tráfico o uptime puro; insensible al volumen |

> **CryptoDuels (MVP pre-launch)**: usar **request-based** para latencias (duel resolve, matchmaking, deposit), porque el número de duelos/hora será bajo pero cada evento tiene impacto real en fondos. Usar **duration-based** para WS uptime, donde lo que importa es el tiempo de sesión conectado.

### SLI Composition (multi-step funnel)

Para flujos que requieren N pasos encadenados, el SLI compuesto puede definirse de dos formas:

| Estrategia | Definición | CryptoDuels |
|------------|-----------|-------------|
| **Strict AND** | Evento "good" solo si TODOS los pasos completan correctamente | Deposit completion = approve OK AND transferFrom OK AND event observed |
| **Partial success** | Registrar fallo en el paso que falla; SLI por etapa | Útil para debug; monitorizar `deposit_step` label |

**Recomendado CryptoDuels**: Strict AND para el SLO de alto nivel (`deposit_completion_p99`), más métricas granulares por etapa para diagnóstico.

## 4. CryptoDuels SLIs

| SLI | Description | Measurement | Unit |
|-----|------------|-------------|------|
| `withdraw_cancel_availability` | % del tiempo que withdraw/cancelDuel están disponibles on-chain | ratio (duration-based) | % |
| `deposit_completion_latency` | USDC approve → transferFrom → DepositCompleted event observed | p99 | seconds |
| `duel_resolution_latency` | `createDuel` tx confirmed → `DuelResolved` event | p50, p95, p99 | seconds |
| `matchmaking_wait` | Player joins queue → matched with opponent | p50, p95, p99 | seconds |
| `ws_connection_uptime` | % of session time with WS connected | ratio (duration-based) | % |
| `vrf_callback_latency` | VRF request submitted → `_fulfillRandomSeed` callback | p50, p95 | seconds |
| `operator_tx_success_rate` | Successful txs / total tx attempts | ratio | % |
| `api_error_rate` | HTTP 5xx / total HTTP responses | ratio | % |
| `ws_message_latency` | Server sends event → client receives ACK | p99 | milliseconds |

## 5. CryptoDuels SLOs

Tabla de SLOs oficiales CryptoDuels (Q2 2026 — revisión trimestral). Los targets MVP son conservadores; ajustar con datos reales de producción tras 30 días.

| SLI | SLO Target | Window | Error Budget | Tipo control | Rationale |
|-----|-----------|--------|-------------|-------------|-----------|
| **Withdraw / cancelDuel availability** | ≥ 99.95% | 30 days | ~21.6 min/mes | NEVER-PAUSE (uncontrollable) | Depende del uptime de Ronin chain; el worker no controla esto. Medir para visibilidad, no para deploy freeze |
| **Deposit completion p99** | ≤ 30s | 30 days | 1% de depósitos | Controllable | approve → transferFrom → event observed (funnel completo) |
| **Duel resolve p99** | ≤ 6s | 30 days | 1% de duelos | Controllable | matchmaking + VRF request + fulfilled + resolve tx + confirmed. VRF tarda ~3-5s; margen de 1s |
| **Matchmaking p99** | ≤ 6s | 30 days | 1% de matches | Controllable | queue join → match found. Dependiente del player pool; pre-launch es conservador |
| **WS msg latency p99** | ≤ 200ms | 30 days | 1% de mensajes | Controllable | client send → server ACK |
| WS connection uptime | ≥ 99.5% | 30 days | ~3.6h/mes | Controllable | ~3.6h allowable downtime/month |
| VRF callback p95 | < 8s | 30 days | 5% de VRFs | Controllable | VRF target es 3-5s; buffer para network conditions |
| Operator tx success rate | ≥ 99% | 30 days | 1 de 100 txs | Controllable | Hard limit antes de que fondos del jugador estén en riesgo |
| API error rate | < 1% | 30 days | 1% de requests | Controllable | Solo 5xx cuenta; 1xx–4xx no son errores |

> **Nota NEVER-PAUSE — withdraw/cancelDuel**: Estos endpoints llaman directamente al smart contract on-chain; el worker no intermedia. Si Ronin chain está disponible, el jugador SIEMPRE puede recuperar sus fondos. El SLO es 99.95% porque así es el uptime típico de Ronin, pero si falla es un problema de la chain, no del worker. **No congelar deploys del worker por este SLO**.

> Start conservative. Tighten SLOs once you have 30 days of production data. Cross-ref `matchmaking-engine` skill para budget de latencia interno del motor de emparejamiento.

## 6. Error Budgets

**Formula:** `error_budget = (1 - SLO) × period`

Error budget en minutos/mes para SLOs de disponibilidad (30 días = 43.200 minutos):

| SLO | Error Budget (30 days) | En minutos/mes | Nota |
|-----|----------------------|----------------|------|
| 99.95% withdraw availability | 0.05% of 30d | ~21.6 min | NEVER-PAUSE — ver nota §5 |
| 99.9% (referencia) | 0.1% of 30d | **43.2 min** | Punto de decisión común: deploy freeze si <10% = 4.3 min restantes |
| 99.5% WS uptime | 0.5% of 30d | ~216 min (~3.6h) | — |
| 99% operator tx success | 1% of tx | 1 de 100 txs | — |
| Duel resolve p99 ≤ 6s | 1% de duelos | 1 de 100 duelos | — |
| Deposit completion p99 ≤ 30s | 1% de depósitos | 1 de 100 depósitos | — |

> **Referencia rápida**: Un SLO de 99.9% da **43.2 minutos/mes** de budget. Si consumes 43 minutos de downtime en un solo incidente, el budget del mes está agotado.

**Tiered policy (2026 SRE practice — graduated, not binary):**

| Budget consumed | Tier | Action |
|----------------|------|--------|
| < 50% | Normal | Proceed normally — deploys + features |
| 50%–80% | Warning | Proceed with caution; prioritize reliability fixes; require sign-off for risky deploys |
| > 80% | Critical | **Freeze non-critical deploys**; assign on-call to reliability work; only P0 / security fixes allowed |
| < 10% remaining | **Deploy freeze** | No deploys hasta siguiente ventana de 30 días, excepto hotfix P0/security |
| Exhausted | Hard freeze | Post-mortem required before resuming feature work |

**Special trigger — single-incident postmortem:**
If a single incident consumes > 20% of the 30d budget, postmortem is mandatory and must include at least one P0 action item targeting root cause.

**CryptoDuels-specific overrides:**
- If `operator_tx_success_rate` drops below 99% — halt duel creation, investigate nonce/RPC. Player funds at risk overrides normal policy gradient.
- If `deposit_completion_p99` exceeds 30s for >5% of deposits — pause deposit UI, escalate to P0. Users with funds in flight must not be left in limbo.
- Withdraw / cancelDuel budget exhaustion → notificar pero NO freeze deploys del worker (NEVER-PAUSE).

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
| `cryptoduels_ws_message_latency_ms` | Histogram | — | Server send event → client ACK (milliseconds) |
| `cryptoduels_operator_tx_total` | Counter | `status` (`success`\|`failed`\|`timeout`\|`replaced`) | Operator transaction outcomes |
| `cryptoduels_operator_nonce_queue_depth` | Gauge | — | Pending txs in nonce queue |
| `cryptoduels_operator_ron_balance` | Gauge | — | Operator wallet RON balance (wei) |
| `cryptoduels_vrf_callback_duration_seconds` | Histogram | — | VRF request → fulfillment callback |
| `cryptoduels_vrf_requests_total` | Counter | `status` (`fulfilled`\|`timeout`) | VRF request outcomes |
| `cryptoduels_matchmaking_queue_depth` | Gauge | `game`, `tier` | Players currently in queue |
| `cryptoduels_api_requests_total` | Counter | `method`, `path`, `status_code` | HTTP request volume |
| `cryptoduels_deposit_completion_seconds` | Histogram | `step` (`approve`\|`transfer`\|`event_observed`\|`complete`) | Deposit funnel duration per step (Strict AND: `complete` = todos OK) |
| `cryptoduels_deposit_total` | Counter | `status` (`success`\|`failed`\|`timeout`) | Deposit attempts por resultado |
| `cryptoduels_withdraw_availability` | Gauge | — | 1.0 = on-chain withdraw disponible, 0 = chain unreachable (proxy Ronin uptime) |

> **Cardinality warning:** Do NOT use `player_address` o `duel_id` como metric labels — cardinality explota. Usar `game` y `tier` (bounded sets). Para deposits, `step` tiene solo 4 valores posibles.

> **Deposit funnel SLI**: La métrica `deposit_completion_seconds{step="complete"}` implementa la SLI Strict AND — solo se emite cuando los 3 pasos completan. Las métricas por `step` son para diagnóstico, no para el SLO de alto nivel.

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

Requirements: `@sentry/node` v10.50.0+ (NEVER `@sentry/node-core` — deprecated v10.66+, removed v11). No extra setup beyond `Sentry.init()`. v10.73.0 latest stable.

#### Privacy-compliant SLO metrics with `dataCollection` (Sentry v10.54+)

`sendDefaultPii` is deprecated (removed in v11). Use `dataCollection` to control what auto-collected data Sentry attaches to metrics and traces — critical for SLO monitoring where IP addresses and request bodies are PII:

```ts
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  dataCollection: {
    userInfo: false,          // Don't auto-capture IP from request headers
    genAI: { inputs: false, outputs: false },
    httpBodies: [],           // Never capture request/response bodies in SLO traces
    httpHeaders: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
    cookies: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
    queryParams: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
    databaseQueryData: false,   // Don't capture SQL query parameters
    graphQL: { inputs: false, outputs: false }, // Don't capture GraphQL payloads
  },
});
```

- `dataCollection.userInfo` defaults to `true` when `dataCollection` is provided (Sentry v10.57+), so explicitly set `false` for privacy compliance.
- Explicitly-set user data via `Sentry.setUser()` is always sent regardless of `dataCollection`.
- Empty `dataCollection: {}` falls back to permissive defaults — always opt out explicitly with `dataCollection: { userInfo: false, ... }` to replicate `sendDefaultPii: false` behavior.
- `databaseQueryData: false` (10.66.0, #22219) — prevents SQL query parameters from appearing in traces/metrics
- `graphQL: { inputs: false, outputs: false }` (10.66.0, #22221) — prevents GraphQL payloads from being captured
- Source: [sentry-javascript v10.57.0 — `dataCollection` replaces `sendDefaultPii`](https://github.com/getsentry/sentry-javascript/releases/tag/10.57.0)

#### Orchestrion Tracing (Sentry v10.62+)

Sentry v10.62+ introduces Orchestrion — diagnostics-channel based auto-instrumentation that provides granular span attributes for SLO computation without manual instrumentation:

- **Node.js**: Auto-instruments Express, Koa, Hono, Redis (Redis), MongoDB (Mongoose, mongodb), PostgreSQL (pg, PostgresJs), Redis (ioredis), tedious (SQL Server), OpenAI, LangChain, LangGraph via diagnostics-channel channels.
- **AWS SDK**: Auto-instruments S3, Kinesis, DynamoDB, SecretsManager, StepFunctions, SQS, SNS, Lambda with trace propagation.
- **Cloudflare**: Workers AI, D1, rate limiter bindings.
- **Nuxt**: Experimental `useDiagnosticsChannelInjection` for finer-grained control.

For CryptoDuels SLO monitoring, Orchestrion gives you automatic span attributes like `ATTR_*` (OpenTelemetry semantic conventions v1.43.0 stable) on every RPC call — enabling SLO computation at the span level without manual `Sentry.metrics.*` calls:

**Notable integrations for CryptoDuels:**
- **ioredis**: Span dedup fix (10.67.0, #22279) — offline-queued commands no longer produce duplicate spans, critical for accurate `matchmaking_queue_depth` metrics
- **Express/Koa**: `http.route` attribute on HTTP server spans (10.68.0, #22564) — enables SLO computation by endpoint URL pattern without manual instrumentation

```ts
// No manual instrumentation needed — Sentry captures spans automatically
// for Ronin RPC calls, Redis operations, and WS message handling
// via Orchestrion diagnostics-channel injection.

// Explicit trace for critical fund operations (still recommended):
Sentry.startSpan({ name: 'createDuel', op: 'fund.operation' }, async (span) => {
  span.setAttribute('playerId', playerId);
  span.setAttribute('tier', tier);
  span.setAttribute('game', gameType);
  // ... duel creation logic
});
```

- **Opt-in**: Orchestrion features require explicit opt-in per integration (e.g., `{ experimental_useDiagnosticsChannelInjection: true }` for Nuxt).
- **Attribute naming**: Uses OpenTelemetry semantic conventions v1.43.0 (`ATTR_*` stable naming).
- Source: [sentry-javascript v10.67.0 — Orchestrion tracing](https://github.com/getsentry/sentry-javascript/releases/tag/10.67.0)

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

**Both windows must fire simultaneously** — prevents stale long-window data from re-alerting after an incident resolves. Short window ≈ long window / 12 (Google SRE guideline).

| Severity | Long window | Short window | Burn rate | Budget consumed | Action |
|----------|------------|--------------|-----------|-----------------|--------|
| Page (critical-fast) | 1h | 5min | 14.4 | ~2% in 1h | Wake on-call |
| Page (critical-medium) | 6h | 30min | 6 | ~5% in 6h | Notify on-call |
| Warning | 1d | 2h | 3 | ~10% in 1d | Notify channel, no page |
| Ticket (slow burn) | 3d | 6h | 1 | ~10% in 3d | Create issue |

> Source: Google SRE Workbook "Alerting on SLOs" (validated 2026-05). The 4-tier scheme replaces the older 3-tier — the new `Warning` level catches medium-speed burns that the 3d/6h ticket would miss for too long.

### CryptoDuels Alert Rules

| Alert | Condition | Severity | Cross-ref |
|-------|-----------|----------|-----------|
| Operator tx failure spike | `operator_tx_total{status="failed"}` burn rate > 6 (6h/30min) | **Page** | `operator-wallet-management` |
| Duel resolve p99 > 6s | 1% of duel resolutions exceed 6s over 1h burn rate > 14.4 | **Page** | `matchmaking-engine` latency budget |
| Deposit completion p99 > 30s | 1% of deposits exceed 30s over 1h burn rate > 14.4 | **Page** | `usdc-erc20-approval-flows` |
| VRF callback timeout | `vrf_requests_total{status="timeout"}` > 0 in 15min | **Page** | — |
| WS message latency p99 > 200ms | burn rate > 6 (6h/30min) over WS latency SLO | **Page** | `ws-protocol` |
| Matchmaking p99 > 6s | 1% of matches exceed 6s over 1h burn rate > 14.4 | Notify | `matchmaking-engine` |
| Operator RON balance low | `operator_ron_balance` < 0.5 RON | Ticket | `operator-wallet-management` |
| WS disconnect spike | `ws_disconnects_total{reason!="normal"}` burn rate > 6 | Ticket | `resilience-patterns` circuit breaker |
| Nonce queue depth | `operator_nonce_queue_depth` > 10 for 5min | Ticket | — |
| Error budget < 10% remaining | Cualquier SLO controllable consume >90% budget | **Deploy freeze** | Ver §6 política |

> **Low-traffic caveat (MVP pre-launch):** A < 50 duels/hour, un único tx fallido puede disparar burn rate artificialmente. Ajustar umbrales con datos reales tras 30 días de producción. Para las 1h fast-burn alerts, considerar minimum request volume antes de activar en staging.

> **Burn rate 2% en 1h = page inmediato** (burn rate 14.4x). **Burn rate 5% en 6h = notificar on-call** (burn rate 6x). Ambas ventanas deben dispararse simultáneamente — previene re-alertas por datos históricos del long window.

### Sentinel Alerts for SLO (2026)

Sentry Sentinel Alerts monitorean SLOs automáticamente vía machine learning — detectan desvíos de patrón en metrics sin configuración manual de thresholds. Para CryptoDuels:

| Tipo | Uso CryptoDuels | Config |
|------|-----------------|--------|
| **SLO Sentinel** | Detecta cuando burn rate aumenta automáticamente (sin threshold fijo) | Conectar directamente con dashboards de vault/invariants |
| **Anomaly Sentinel** | Detecta outliers en duel resolution, operator tx | Monitoreo baseline adaptativo, no fijo |
| **Threshold Sentinel** | Alertas simples (RON balance < 0.5) | Complemento a burn rate — capa mínima |

**CryptoDuels rule:** Sentinel Alerts NO reemplazan burn-rate MWMBR (Multi-Window Multi-Buffer Rate). Sentinel es capa de detección temprana; burn rate es capa de decisión de deploy. Sentinel puede pre-alertar 2-4h antes que el burn rate detecte el violation.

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

### Sentry Dashboard Equations — Vault Invariant Check (Jul 7+)

Dashboard Equations permite `error_rate / (1 - SLO)` directamente en dashboards sin Grafana/Prometheus. Para CryptoDuels, la ecuacion mas importante es la validacion del vault invariant:

```
// ecuacion SLO dashboard — vault invariant check_rate
vault_check_rate = vault_invariants_passed / (vault_invariants_passed + vault_invariants_failed)
vault_invariants_failed = error_rate(contract.vaultBalanceMismatch) 
vault_invariants_passed = total_events - vault_invariants_failed
```

```ts
// Panel de dashboard: vault invariant check rate
// ecuacion: vault_check_rate = 1.0 - (invariant_failures / total_events)
// Si vault_check_rate < 0.99 → CRITICAL: fondos del jugador en riesgo

// En Sentry Dashboards, escribir directo:
// error_rate(project:crypto, event.type:error, environment:production) / (1 - 0.9999)
// Esto es el burn_rate del vault SLO — si > 14.4, fundear page on-call

// ecuacion: vault_balance_drift — compara on-chain vs DB en tiempo real
// vault_balance_drift = | on_chain_usdc_balance - db_usdc_balance | / on_chain_usdc_balance
// Alerta si drift > 0.0001% (1 satoshi equiv — false positive risk bajo)
```

**Implementacion:** Crear dashboard `vault-invariants` con panel ecuacion que computa `vault_check_rate`. Monitorear via Sentry `@sentry/nextjs` para errores on-chain event parsing que indiquen drift. Este dashboard es la linea roja — si falla, PAUSE todos los deposits y withdrawals inmediatamente.

### Heatmaps — VRF & Matchmaking Wait Distribution (Jul 16+)

Heatmaps para Application Metrics muestran distribuciones de latencia. Para CryptoDuels:

```
// Heatmap VRF callback latency
// Muestra distribucion de tiempo: VRF request → fulfillment callback
// Eje X: latencia (s), Eje Y: densidad
// Ideal: concentracion en 3-5s (vRF computation time)
// Red en > 8s: problema RPC o chain congestion

// Heatmap matchmaking wait
// Eje X: latencia (s), Eje Y: densidad por tier
// Ideal: concentracion en < 6s (SLO p99)  
// Outliers > 15s: player pool bajo, ajustar tier pairing
```

**Implementacion:** Usar `Sentry.metrics.distribution()` con buckets que capturan la distribucion completa — no solo percentiles agregados. Los heatmaps revelan multi-modal distributions (ej: VRF a 3s y a 12s = dos flujos distintos).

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

## 13. Ronin L2 Hardfork — Latency Target Re-evaluation

> **TRIGGER (mandatory re-tuning event):** When Ronin migrates from current ~3s block times to L2-style 100–200ms block times, the latency-based SLOs in section 5 become artificially loose. Re-tune as follows:

| SLI | Current target (3s blocks) | Post-L2 target (100–200ms blocks) | Reason |
|-----|---------------------------|----------------------------------|--------|
| Duel resolution p95 | < 10s | **< 5s** | tx confirmation drops from ~3s to <1s; VRF still dominates |
| Duel resolution p99 | < 20s | **< 10s** | Tail bounded by VRF + 1 block buffer |
| VRF callback p95 | < 8s | **< 5s** | Block-time component shrinks; VRF computation unchanged |

**Process when L2 ships:**
1. Capture 7 days of post-L2 production data BEFORE adjusting SLOs
2. Set new targets at p95-actual × 1.3 (30% safety margin)
3. Update `references/sli-slo-examples.md` → `slo-config.ts`
4. Adjust burn-rate alert recording rules for the new windows
5. Reset error budgets — do NOT carry over budget across the hardfork

**Pitfall:** Do NOT pre-tune targets before measuring. Estimated targets diverge from actual L2 performance enough to mis-alert in week 1.

## 14. AI-Assisted SRE (Advisory)

2026 SRE practice increasingly augments humans with AI for triage and root-cause analysis. CryptoDuels can adopt selectively without replacing primary SLO/burn-rate alerting:

| Pattern | Use | Risk to manage |
|---------|-----|----------------|
| AI root-cause summary on alert fire | Reduce on-call MTTR by pre-correlating logs/traces/metrics | Hallucinated causes — always verify before acting |
| Anomaly detection on low-cardinality metrics | Catch slow burns before burn-rate alerts trigger | False positives in low-traffic periods (CryptoDuels pre-MVP) |
| Auto-generated postmortem drafts | Standardize incident write-ups | Engineer review mandatory before publication |
| Self-healing actions (auto-restart worker, auto-rotate operator key) | Reduce noise for known recoverable failures | NEVER auto-act on funds-affecting paths (deposits, withdrawals, duel resolution) |

**CryptoDuels rule**: AI-assisted SRE may **observe and recommend**, but humans approve any remediation that touches operator wallet, USDC vault, or VRF flow. Funds at risk = manual gate.

## 15. Reference Map

| Topic | Skill / File |
|-------|-------------|
| Sentry error tracking + performance | `sentry` skill |
| General monitoring patterns | `monitoring-observability` skill (cross-ref Q2 2026) |
| Core Web Vitals (frontend) | `core-web-vitals` skill |
| Retry/circuit breaker patterns (input a saturación SLI) | `resilience-patterns` skill (cross-ref Q2 2026) |
| Matchmaking latency budget (duel resolve p99 ≤ 6s) | `matchmaking-engine` skill |
| Deposit USDC approval flow (deposit completion p99 ≤ 30s) | `usdc-erc20-approval-flows` skill |
| Operator wallet / nonce queue (operator tx SLO) | `operator-wallet-management` skill |
| WS message latency (WS p99 ≤ 200ms) | `ws-protocol` skill |
| Vault invariant check (dashboard equations) | §11 Dashboard Design — ecuacion vault_check_rate |
| VRF/Matchmaking heatmaps (latency distribution) | §11 Dashboard Design — heatmaps section |
| Sentinel Alerts for SLO | §10 Alerting Strategy — Sentinel section |
| Sentry v11-beta migration plan | §19 — breaking changes checklist |
| k6 2.2.0 load testing | §20 — browser CDP + mem optimization |
| Full metrics code examples | `references/sli-slo-examples.md` |
| SLO targets defined as code | `references/sli-slo-examples.md` → `slo-config.ts` |
| Worker instrumentation points | `references/sli-slo-examples.md` → `instrumentation-points.ts` |

## 16. Sentry AI & Modern Features (Jul 2026)

### Seer Copilot Handoff (GA — Jun 30, 2026)

Seer puede analizar la root cause y pasarlo a GitHub Copilot para generar el fix PR automáticamente. Para CryptoDuels: error de fund operation → Seer analiza → Copilot genera PR → PR linked en Sentry.

### Seer GitLab Support (GA — Jul 21, 2026)

Seer ahora soporta GitLab: code files de GitLab en RCA + apertura de Merge Requests. CryptoDuels usa GitHub.

### Log Pinning (Jul 21, 2026)

Pinar log lines importantes mientras se debuguea. Los logs pinneados persisten en la URL — compartir findings con equipo.

### Low-Value Spans (Beta — Jul 8, 2026)

Sentry detecta spans high-volume low-signal automáticamente como `issue.category:configuration`. Muestra projected span volume, estimated cost, average duration. Seer aplica el fix directamente.

**CryptoDuels**: healthcheck, heartbeat ping/pong inflan span bill sin valor para SLO. Filtrar y remover.

### Heatmaps for Application Metrics (Jul 16, 2026)

Visualizaciones heatmap para Application Metrics — distribución de latencias en un vistazo.

### Dashboards Equations (Jul 7, 2026)

Custom Dashboards soportan equations para Application Metrics. Ecuaciones como `error_rate / (1 - SLO)` directamente en dashboards.

### Sentinel Alerts for SLO (2026)

Sentry Sentinel Alerts monitorean SLOs automáticamente vía machine learning — detectan desvíos de patrón sin configurar thresholds manuales. Útil para detectar slow burns sin MWMBR.

### Autofix Browser Notifications (Aug 3, 2026)

Sentry Autofix puede enviar browser notifications cuando un problema SLO se resuelve o escalona. Para CryptoDuels ops:

| Evento Notification | Uso CryptoDuels | Config |
|---------------------|-----------------|--------|
| **SLO breach detected** | Page on-call si burn_rate > 14.4 en 1h | En Sentry notification settings |
| **SLO breach resolved** | Confirmar al on-call que budget se recupera | Enable after fix deploy |
| **New high-impact issue** | Operator tx failure spike → notificar sin page | Config trigger on category |

**CryptoDuels rule:** Browser notifications son capa complementaria a PagerDuty/Opsgenie. NO reemplazan page para critical-fast (1h/5min burn rate). Solo para warning/ticket-level alerts y post-incident confirmations.

### Issue Activity Feed (Jul 28, 2026)

Sentry ahora muestra activity feed en issues — comentarios del equipo, commits linked, deploys que resuelven el issue. Para CryptoDuels SLO debugging:

```
// View en issue: "Duel resolve p99 spike — Aug 10"
// Activity feed muestra:
//   [Aug 10 14:32] on-call: "VRF gas price too low, bumping"
//   [Aug 10 14:45] deploy: fix-vrf-gas #412 → resolved
//   [Aug 10 15:00] SLO dashboard: burn rate back < 1
```

Esta es evidencia post-mortem automática — cada issue SLO tiene trail completo de who-what-when.

### Sentry MCP Server + MCP SDK v2 (10.70.0)

MCP en `https://mcp.sentry.dev/mcp` — query errores, issues y logs desde MCP clients. Tambien query SLO metrics y dashboard equations via Sentry API.

**MCP SDK v2 stable** (10.70.0): Sentry ahora soporta MCP SDK v2 como transport para MCP server. Para CryptoDuels, habilita integracion directa entre el Sentry MCP server y herramientas de observabilidad externas. Source: [sentry-javascript v10.70.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)

### Sentry Logs Enabled by Default (10.71.0)

`enableLogs` ahora es `true` por defecto. Esto no captura datos automaticamente — solo habilita la capacidad. Para que los logs se envíen a Sentry, se debe usar `Sentry.logger.*` APIs o agregar un integration como `consoleLoggingIntegration`, `pinoIntegration`, o el winston transport.

```ts
// Para opt-out si no se usan Sentry Logs:
Sentry.init({
  enableLogs: false,
  // ...rest of config
});
```

**CryptoDuels recomendacion**: Si el worker ya usa structured logging (JSON via `console.error`), habilitar `consoleLoggingIntegration` para correlacionar logs con traces de SLO. Si no, mantener `enableLogs: false` para reducir ruido. Source: [sentry-javascript v10.71.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.71.0)

### `@sentry/nextjs/config` Entry Point (10.73.0)

`withSentryConfig` ahora esta disponible desde `@sentry/nextjs/config` — la ruta que usara v11. El import desde `@sentry/nextjs` sigue funcionando en v10 pero lanza un warning. Cambiar ahora para evitar breaking changes en v11:

```js
// next.config.mjs — actual (funciona, pero warning en 10.73+):
import { withSentryConfig } from '@sentry/nextjs';

// next.config.mjs — preparado para v11:
import { withSentryConfig } from '@sentry/nextjs/config';
```

Source: [sentry-javascript v10.73.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0)

## 17. OTel Export

### @vercel/otel (Next.js — 2 env vars)

```bash
VERCEL_OTEL_EXPORTER_OTLP_ENDPOINT=https://otel-collector.example.com/v1/traces
VERCEL_OTEL_EXPORTER_OTLP_HEADERS="authorization=Bearer <token>"
```

Cualquier OTLP backend — Sentry, Datadog, Jaeger. Sin código adicional.

### MongoDB Query Tracing

Sentry OTLP correlation full: `Request → MongoDB → Sentry trace`. Debuggear latencia en queries que afectan duel resolution SLI.

## 18. npm v12 Security Defaults

`allowScripts` = `false` por defecto. Scripts post-install (node-gyp, native addons) NO se ejecutan automáticamente. Verificar dependencias de CryptoDuels — si alguna requiere post-install, justificar y documentar.

## 19. Sentry v11-beta Migration Plan

Sentry v11-beta confirma breaking changes. Planificar upgrade post-MVP (nunca pre-launch):

### Breaking Changes

| Cambio | v10 (actual) | v11 (breaking) | Acción |
|--------|-------------|----------------|--------|
| `sendDefaultPii` | deprecated en v10.54+ | **Eliminado** | Ya estamos usando `dataCollection` — sin impacto |
| `@sentry/node-core` | deprecated en v10.66+ | **Eliminado** | Quitar import de `apps/worker` antes de upgrade |
| `@sentry/nextjs` | v10.x → v11.x | `withSentryConfig` moves to `@sentry/nextjs/config` | Already supported in 10.73+ — migrate import now |
| `Sentry.addGlobalEventProcessor` | API antigua | **Eliminado** | Migrar a `addEventProcessor` callback |
| Transaction API | `startTransaction()` | `startSpan()` solo | Migrar spans explícitos (ya hecho en §9) |

### Checklist pre-upgrade

```bash
# 1. Buscar imports de @sentry/node-core (DEBE fallar tras migration)
grep -r "@sentry/node-core" apps/ worker/

# 2. Buscar uso deprecated de sendDefaultPii (DEBE desaparecer)
grep -r "sendDefaultPii" apps/ worker/

# 3. Buscar addGlobalEventProcessor (migrar a addEventProcessor)
grep -r "addGlobalEventProcessor" apps/ worker/

# 4. Buscar startTransaction (migrar a startSpan)
grep -r "startTransaction" apps/ worker/
```

### Rollback plan

Si post-upgrade hay regression en metrics/tracing:
1. `rm -rf node_modules && pnpm i` (limpieza total de lock)
2. Revertir a `sentry-javascript@10.73.0` — funcionalidad intacta
3. Revisar changelog de alpha releases incremental

## 20. k6 2.2.0 — Load Testing SLOs (Aug 10)

k6 2.2.0 introduce mejoras críticas para load testing de SLOs en CryptoDuels:

### chromium CDP connect

Conectar directo al browser via CDP para tests de frontend con estado real:

```js
import { browser } from 'k6/browser';

export const options = {
  scenarios: {
    browser_slo_check: {
      executor: 'shared-iterations',
      options: {
        browser: { type: 'chromium', cdpUrl: 'ws://localhost:9222' },
      },
    },
  },
};

export default async () => {
  const page = browser.newPage();
  try {
    await page.goto('https://duels.test/lobby');
    const lcp = page.metrics().paintingTimeMetrics?.largestContentfulPaint;
    // k6 metric custom para LCP — conectar con Sentry dashboard equation
    k6.metrics.add('duel_lobby_lcp_seconds', lcp);
  } finally {
    page.close();
  }
};
```

### log streaming

Capturar logs del browser para debuggear SLO violations en frontend:

```js
// En CI, stdout del browser → k6 logs → análisis post-run
// Útil para debuggear por qué un SLO fue violado (ej: timeout en lobby load)
```

### SharedArray memory fix (#6140)

**CRITICO para CryptoDuels:** SharedArray memory reducida de ~1 GB a ~100MB. Los tests de WebSocket concurrentes que generan shared arrays de datos de jugador ahora consumen ~90% menos memoria.

```js
// Antes de k6 2.2.0: 500 concurrent connections = ~500MBSharedArray + heap
// Después de k6 2.2.0: ~50MB SharedArray + heap (reducción ~90%)

// Para tests de WS load testing (matchmaking queue stress):
// k6 run --vus 500 --duration 5m ws-stress-test.js
// Antes: crash o swap thrashing
// Después: stable a 500 VUs concurrentes
```

**SLO Test Plan con k6 2.2.0:**

| Test | SLO objetivo | k6 scenario |
|------|-------------|-------------|
| WS connect storm (matchmaking peak) | p99 ≤ 200ms | 500 VUs, 5min duration |
| Duel creation under load | p99 ≤ 6s | 50 VUs, 10min duration |
| Deposit approval batch | p99 ≤ 30s | 20 VUs, 5min duration, HTTP |
| Lobby page load | LCP ≤ 2.5s | 50 browser VUs, 5min |
