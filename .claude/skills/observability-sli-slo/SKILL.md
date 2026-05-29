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

## Critical Rules

- Track the 4 Golden Signals (Google SRE): Latency, Traffic, Errors, Saturation. For CryptoDuels these map to: duel resolution / VRF callback / matchmaking wait (Latency); duels created per hour / WS connections / queue depth (Traffic); operator tx failures / 5xx rate / VRF reverts (Errors); nonce queue depth / WS connection count / operator RON balance (Saturation).
- SLI formula is always `good_events / total_valid_events`. SLO is the target on the SLI ("p99 < 6s, 99.5% of time over 30d window"). CryptoDuels has NO formal SLA but operators move real USDC — treat SLOs as binding, freeze deploys when error budget is depleted.
- Pick the SLI shape by traffic profile: **request-based** (`good_events / total_events`) for high-impact-per-event paths even at low volume (deposit, duel resolve, matchmaking) — CryptoDuels MVP default; **duration-based** (`good_windows / total_windows`) for uptime/availability where volume is irrelevant (WS connection time, withdraw availability).
- Mandatory SLOs for CryptoDuels: `withdraw_cancel_availability` 99.9% duration-based (NEVER-PAUSE on-chain), `deposit_completion_latency` p99 ≤ 12s, `duel_resolution_latency` p99 ≤ 6s, `matchmaking_wait` p99 ≤ 6s, `ws_message_latency` p99 ≤ 200ms, `operator_tx_success_rate` ≥ 99.5%.
- Multi-step SLI composition: use STRICT AND for top-level user-facing SLOs (deposit = approve OK AND transferFrom OK AND DepositCompleted observed). Use per-step labels (`deposit_step="approve|transfer|event"`) for diagnostics — never publish per-step SLOs as if they were the whole funnel.
- Burn rate alerts: 4-tier MWMBR (Multi-Window Multi-Burn-Rate, Google SRE Workbook). Page on fast burn (2% budget in 1h with 5min window), ticket on slow burn (10% budget in 6h with 30min window). Pure threshold alerts (`latency > X`) are LAST resort — they page on noise, not on user-facing reliability degradation.
- Error budget math: 99.9% SLO over 30 days = 43.2 min/month of allowed downtime. Track in minutes consumed, not just percentage. When budget hits zero → freeze risky deploys, focus on reliability work. Reset on 30d rolling window, not calendar month.
- Cardinality discipline: NEVER tag metrics with high-cardinality dimensions (`playerId`, `duelId`, `txHash`). Use bucketed labels (`tier`, `gameType`, `endpoint`) and route per-entity context through traces (OTel `traceId`), not metric labels. Cardinality explosion takes down Prometheus / Sentry.
- Tooling: Sentry v10.47 (OTel v2 native) for traces + errors. Prometheus recording rules for burn rate windows (compute once, alert N tiers). OpenSLO v1 YAML spec for SLO definitions in repo (`.slo/` folder, committed). Dashboards: 1 per surface (lobby / duel-active / wallet), each shows the 4 signals + budget burn.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/sli-slo-examples.md` — load only when defining specific SLIs, SLOs, or dashboard configurations
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. Sentry v10.47 (OTel v2). SLI/SLO core framework vigente. Updates 2026-Q2: SLOs reales CryptoDuels (deposit completion, withdraw NEVER-PAUSE, duel resolve p99 ≤6s, matchmaking p99 ≤6s, WS latency p99 ≤200ms), SLI composition multi-step funnel depósito, request-based vs duration-based SLI, error budget en minutos/mes, 4-tier MWMBR alerts confirmados Google SRE Workbook. Delta 2026-05-22: OpenSLO v1 (§15), Prometheus recording rules para burn rate (§10.1). Delta 2026-05-29: tabla comparativa SLO tooling (Sloth / Pyrra / Grafana SLO / OpenSLO) añadida en §16. OpenSLO v1 apiVersion confirmado estable (v2alpha en draft). Prometheus 3.x recording rules sin cambios de sintaxis.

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

**Both windows must fire simultaneously** — prevents stale long-window data from re-alerting after an incident resolves. Short window ≈ long window / 12 (Google SRE guideline).

| Severity | Long window | Short window | Burn rate | Budget consumed | Action |
|----------|------------|--------------|-----------|-----------------|--------|
| Page (critical-fast) | 1h | 5min | 14.4 | ~2% in 1h | Wake on-call |
| Page (critical-medium) | 6h | 30min | 6 | ~5% in 6h | Notify on-call |
| Warning | 1d | 2h | 3 | ~10% in 1d | Notify channel, no page |
| Ticket (slow burn) | 3d | 6h | 1 | ~10% in 3d | Create issue |

> Source: Google SRE Workbook "Alerting on SLOs" (validated 2026-05). The 4-tier scheme replaces the older 3-tier — the new `Warning` level catches medium-speed burns that the 3d/6h ticket would miss for too long.

### 10.1 Prometheus Recording Rules (self-hosted stack)

Pre-compute burn rates como recording rules para no sobrecargar el engine en cada evaluación de alerta:

```yaml
# prometheus/rules/slo_burn_rates.yaml
groups:
  - name: slo_burn_rates
    interval: 30s
    rules:
      # Error ratio por ventana (adaptar expr a la métrica real)
      - record: slo:duel_resolve:error_ratio:5m
        expr: |
          1 - (
            sum(rate(cryptoduels_duel_resolution_duration_seconds_count{le="6"}[5m]))
            / sum(rate(cryptoduels_duel_resolution_duration_seconds_count[5m]))
          )
      - record: slo:duel_resolve:burn_rate:1h
        expr: avg_over_time(slo:duel_resolve:error_ratio:5m[1h]) / 0.01
      - record: slo:duel_resolve:burn_rate:6h
        expr: avg_over_time(slo:duel_resolve:error_ratio:5m[6h]) / 0.01
```

Patrón general: `burn_rate = error_ratio_over_window / (1 - SLO_target)`.
Para un SLO de 99% → divisor = `0.01`. Para 99.5% → `0.005`.

> Solo relevante si se añade Prometheus/Grafana al stack. Con Sentry-only, omitir — Sentry calcula burn rates internamente.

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

## 13. Ronin L2 Hardfork — Latency Target Re-evaluation

> **RE-TUNING REQUIRED:** Ronin migrated to L2 (OP Stack) on 2026-05-12. Deployed block time is ~2s (100–200ms was the marketing target, not the live cadence; measured 2026-05-28). The latency-based SLOs in section 5 are now artificially loose. Re-tune as follows:

| SLI | Pre-L2 target (~3s blocks) | Post-L2 target (~2s blocks) | Reason |
|-----|---------------------------|----------------------------------|--------|
| Duel resolution p95 | < 10s | **< 5s** | tx confirmation drops ~33% (~3s → ~2s); VRF still dominates |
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

## 15. OpenSLO — SLOs como Código (Estándar Vendor-Neutral)

[OpenSLO v1.0](https://openslo.com) es la especificación abierta (APLv2) para definir SLIs y SLOs en YAML, compatible con el formato de recursos de Kubernetes. Permite tratar las definiciones de SLO como código en Git y validarlas en CI/CD.

**Cuándo adoptarlo:** al integrar con múltiples plataformas de observabilidad (Datadog + Grafana + Sentry) o al querer definir SLOs una vez y exportar a varios backends.

**Kinds principales:**

| Kind | Propósito |
|------|-----------|
| `SLI` | Define cómo leer la métrica (`ratioMetric` o `thresholdMetric`) |
| `SLO` | Vincula un SLI a un target y ventana de tiempo |
| `DataSource` | Conexión reutilizable a la fuente de métricas |
| `AlertPolicy` + `AlertCondition` | Burn rate alerts declarativas; compatible con MWMBR |

**Ejemplo mínimo para duel resolve:**

```yaml
apiVersion: openslo/v1
kind: SLO
metadata:
  name: duel-resolve-p99
spec:
  service: cryptoduels-worker
  indicator:
    ratioMetric:
      good:
        metricSource:
          type: Prometheus
          spec:
            query: |
              sum(rate(cryptoduels_duel_resolution_duration_seconds_bucket{le="6"}[5m]))
      total:
        metricSource:
          type: Prometheus
          spec:
            query: sum(rate(cryptoduels_duel_resolution_duration_seconds_count[5m]))
  objectives:
    - displayName: p99 ≤ 6s
      target: 0.99
      timeWindow:
        - duration: 30d
          isRolling: true
```

> **CryptoDuels ahora (MVP)**: OpenSLO es overhead para un equipo de 1 dev. Adoptar si/cuando se integren múltiples backends de observabilidad. Guardar la definición en `apps/worker/observability/slos/` cuando llegue el momento.

## 16. SLO Tooling Landscape (2026)

Cuándo usar cada herramienta para implementar SLOs con Prometheus/Grafana. OpenSLO es la capa de definición; el resto son generadores o plataformas.

| Herramienta | Tipo | Stack | Cuándo usarla | CryptoDuels |
|-------------|------|-------|---------------|-------------|
| **OpenSLO v1** | Spec YAML | Vendor-neutral | Definir SLOs como código, exportar a múltiples backends | Guardar en `apps/worker/observability/slos/` si se adoptan múltiples backends |
| **Sloth** | Generator CLI/Operator | Prometheus (bare-metal, Docker, K8s) | Auto-genera recording rules + MWMBR alerts desde YAML simple; soporte OpenSLO nativo; built-in UI (`server` cmd) | Mejor opción si se añade Prometheus self-hosted en Railway |
| **Pyrra** | K8s Operator | Prometheus / Thanos / Mimir en K8s | CRD `ServiceLevelObjective`; genera PrometheusRules; soporte `latencyNative` (histogramas nativos Prometheus 3.x) | Relevante solo si CryptoDuels migra a K8s |
| **Grafana SLO** | Managed app | Grafana Cloud exclusivo | UI guiada; auto-genera dashboards + alertas + recording rules; API + Terraform; ventana por defecto **28 días** (≠ 30d) | Relevante si se migra a Grafana Cloud; nota la diferencia de ventana vs SLOs definidos en §5 |
| **Sentry Metrics** | Managed SDK | Sentry Cloud | Distribuciones + gauges sin infra; burn rate calculado internamente | **Stack actual CryptoDuels MVP** — no requiere ninguno de los anteriores |

> **CryptoDuels ahora (MVP Railway + Sentry)**: ninguna herramienta adicional necesaria. Si se añade Prometheus self-hosted → **Sloth** es la elección natural (más simple que Pyrra, soporta OpenSLO, sin K8s requerido). Pyrra queda para cuando haya un clúster K8s. Grafana SLO queda si se adopta Grafana Cloud.

## 17. Reference Map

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
| OpenSLO spec v1.0 | [openslo.com](https://openslo.com) / [github.com/OpenSLO/OpenSLO](https://github.com/OpenSLO/OpenSLO) |
| Full metrics code examples | `references/sli-slo-examples.md` |
| SLO targets defined as code | `references/sli-slo-examples.md` → `slo-config.ts` |
| Worker instrumentation points | `references/sli-slo-examples.md` → `instrumentation-points.ts` |
