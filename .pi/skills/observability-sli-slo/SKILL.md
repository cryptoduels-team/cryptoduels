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
verified: 2026-12-01
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/sli-slo-examples.md` — load only when defining specific SLIs, SLOs, or dashboard configurations
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-12-01. SLI/SLO core framework vigente. Updates 2026-12-01 (familia F7): MWMBR re-verificado contra SRE Workbook intacto (sin cambio de método); OTel JS SDK **3.0.0** stable + API 1.10.0 (2026-11-05) — 2.x soportado 1 año (≈nov-2027), Node ≥22.15.0 (el worker va en 24.x: no es bloqueo); advisory GHSA-qmwq (signed URLs en instrumentation-fetch/xhr) **no alcanza** al worker: esos paquetes no figuran en el lockfile (check 2026-12-01). Last update: 2026-09-20 OTel semconv v1.43.0 + trace logging + WS trace context. Updates 2026-Q2: SLOs reales CryptoDuels (deposit completion, withdraw NEVER-PAUSE, duel resolve p99 ≤6s, matchmaking p99 ≤6s, WS latency p99 ≤200ms), SLI composition multi-step funnel depósito, request-based vs duration-based SLI, error budget en minutos/mes, 4-tier MWMBR alerts confirmados Google SRE Workbook. Updates 2026-Q3: Orchestrion tracing + MongoDB/Redis auto-instrumentation (vendor-neutral OTel) — **corregido 2026-11-18**: Orchestrion es tooling Go de Datadog y el worker solo instala `HttpInstrumentation` (ver §9); npm v12 `allowScripts: false` defaults. Updates 2026-Q3-late: MCP SDK v2 stable support (10.70.0), `@vercel/otel` OTel export (2 env vars), MongoDB Query Tracing full correlation, npm v12 `allowScripts: false` defaults. Updates 2026-Q4: HTTP `http.route` attribute on routing spans — habilita SLO by endpoint sin instrumentacion manual (no aplica al worker: `ws` puro, ver §9), ioredis span dedup fix — relevante solo si se instala la instrumentación de ioredis (no está), OTel semantic conventions v1.43.0, Dashboard QoL Improvements (Aug 10), Issue Activity Feed (Jul 28). Updates k6 (retirado 2026-11-18: la versión 2.2.0 con esa URL de blog no se pudo verificar — vigente **v2.4.0**, ver §15). Updates 2026-09-20: @opentelemetry/instrumentation-pino para trace-connected structured logging (auto-injects trace_id/span_id in Pino logs — no adoptado: el repo usa `pino-opentelemetry-transport`), WS trace context propagation via W3C Trace Context headers on WS upgrade, OTel semconv v1.43.0 breaking renames (ATTR_HTTP_URL→ATTR_URL_FULL, ATTR_HTTP_METHOD→ATTR_HTTP_REQUEST_METHOD), pre-v1.26 SEMATTRS_* → ATTR_* migration. Updates 2026-11-18 (familia D): OTel semconv **1.45.0** — renames RPC/db/faas y spans RPC a stable; `@vercel/otel` **2.3.0** (solo peerDependencies, cero deps runtime); OTel JS core **3.1.1**; k6 **v2.4.0** (tracing experimental) con outputs InfluxDB y `experimental-prometheus-rw` deprecados para v3; Vercel Alerts gana Agent Investigation como capa de observación (web only, ver §14).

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

> **Estado real (2026-11-18)**: la tabla de arriba es el catálogo OBJETIVO, no lo que existe. El
> registro que hay hoy en `apps/worker/src/infra/metrics.ts` expone exactamente estos nombres (con el
> prefijo `cryptoduels_`): `rpc_requests_total`, `rpc_circuit_state`, `matchmaking_matches_total`,
> `duel_resolution_latency_ms`, `ws_connections_active`, `ws_messages_total`, `delivery_pending`,
> `redis_commands_total`, `engine_analysis_pending`, `engine_analysis_duration_ms`,
> `engine_analysis_jobs_enqueued_total`. Los SLIs que los leen viven en `apps/worker/src/infra/slo.ts`
> (`duel-resolution-latency`, `matchmaking-wait`, `rpc-availability`). Al consultar una métrica de la
> tabla que no esté en esa lista espera `0`, no un nombre distinto.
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

> **Por qué esto aguanta miles de conexiones**: el registro es in-process y sin I/O — counter/gauge/histogram guardan un `Map` por combinación de labels, la evaluación de un SLI es O(buckets) sobre aristas fijas (`DEFAULT_LATENCY_BUCKETS_MS`, 9 bordes) y el export va por OTLP en intervalo, no por petición. La cota real no es la CPU, es la **cardinalidad**: cada label nuevo multiplica series retenidas en memoria y en Axiom. `game` × `tier` son conjuntos cerrados; `duel_id` o `player_address` convertirían el histórico en O(n jugadores).

> **Deposit funnel SLI**: La métrica `deposit_completion_seconds{step="complete"}` implementa la SLI Strict AND — solo se emite cuando los 3 pasos completan. Las métricas por `step` son para diagnóstico, no para el SLO de alto nivel.

## 9. Instrumentation

### Vendor-neutral Metrics Interface (recommended — no infra required)

Use a thin metrics abstraction that can be backed by any emitter later (Pino structured-logger, OTel SDK, or vendor SDK):

```ts
// Thin metrics interface — implementation can be swapped
interface MetricsEmitter {
  count(name: string, value: number, attrs?: Record<string, string>): void;
  distribution(name: string, value: number, opts?: { unit?: string; attributes?: Record<string, string> }): void;
  gauge(name: string, value: number): void;
}

// Counter
metrics.count('cryptoduels_duels_resolved_total', 1, { game: 'coin-flip', outcome: 'challenger_won' });

// Distribution (histogram equivalent)
metrics.distribution('cryptoduels_duel_resolution_duration_seconds', durationSecs, {
  unit: 'second', attributes: { game: 'dice' },
});

// Gauge
metrics.gauge('cryptoduels_ws_connections_active', activeCount);
metrics.gauge('cryptoduels_operator_ron_balance', Number(ronWei));
```

Requirements: la interfaz no exige paquete nuevo — el registro real `metrics.ts` es in-process y el worker ya lo exporta por OTLP (`OTLPMetricExporter`). Si algún día se elige otro backend, se implementa `MetricsEmitter` sobre el registro existente y se cambia solo el exporter.

#### Privacy-compliant SLO metrics

For SLO monitoring where IP addresses and request bodies are PII, never attach raw user data to metrics or traces:

```ts
// When implementing the MetricsEmitter bridge:
// - Never include player_address, raw IPs, or request bodies as metric attributes
// - Use bounded label sets only (game, tier, status)
// - For trace-connected logs, inject trace_id/span_id from OTel context only
```

#### OTel auto-instrumentation — qué hay instalado de verdad

> **Corrección de nombre:** *Orchestrion* es la herramienta de instrumentación **en tiempo de compilación para Go** de Datadog ([repo](https://github.com/DataDog/orchestrion)) — no instrumenta Node y no tiene nada que ver con este repo. El equivalente en JS es `@opentelemetry/auto-instrumentations-node` (**0.83.1**, agrupa ~49 instrumentaciones, [npm](https://www.npmjs.com/package/@opentelemetry/auto-instrumentations-node)).

**Estado real del worker** (`apps/worker/src/infra/otel.ts`): el SDK arranca con **una sola** instrumentación, `HttpInstrumentation`, y el comentario del código explica por qué es una elección y no un default:

- `UndiciInstrumentation` está **deliberadamente ausente**: cada versión empareja con la línea core 3.x y este `node_modules` hoisteado admite un único `@opentelemetry/core`, que el transport de logs de Pino fija en 2.x. Añadirla rompe el envío de logs a Axiom.
- **ioredis no está instrumentado** → los spans de Redis y el «span dedup» no existen aquí; `matchmaking_queue_depth` sale del registro in-process (`metrics.ts`), no de spans.
- La latencia de RPC se mide con wide events `op.duration` alrededor de las operaciones que llaman a la cadena, y end-to-end con k6 desde `performance-load-testing`.

Consecuencia para SLIs: **no cuentes con atributos automáticos de span** (`http.route`, `db.*`) para calcular SLOs. Los SLIs del worker se computan sobre el registro `cryptoduels_*` (`apps/worker/src/infra/metrics.ts`) y `slo.ts`, que exportan por OTLP métricas (`OTLPMetricExporter`, `sdk-metrics` 2.12.0) a Axiom.

> **Advisories OTel nov-2026 — bump pendiente**: el repo pinnea `sdk-metrics` **2.12.0** y los exporters/instrumentación **0.223.0** (además `@opentelemetry/api` **1.10.0 exacto**, `sdk-node` 0.223.0, `sdk-metrics`/exporters vía `apps/worker/package.json`), por debajo de los parches de la familia de advisories de noviembre 2026 ([advisories](https://github.com/open-telemetry/opentelemetry-js/security/advisories): High GHSA-qrww-3xmv-qhgm + 2 Moderate), corregidos en **2.12.1 / 0.223.2 / 3.1.1**. Bump a `2.12.1` + `0.223.2` manteniendo el par core 2.x que fija `pino-opentelemetry-transport` — no mezclar la línea 3.x mientras el transport pino fije 2.x (ver §9). El bump de versión es trabajo del pipeline, no de esta skill. **GHSA-qmwq-c476-x7q2** (12-nov-2026, Moderate, CVSS 5.3: credenciales de signed URLs filtradas en `url.full` por `instrumentation-fetch`/`-xml-http-request` ≤0.223.1, parche 0.223.2 — [GHSA](https://github.com/open-telemetry/opentelemetry-js/security/advisories/GHSA-qmwq-c476-x7q2)) **no aplica**: ni `instrumentation-fetch` ni `instrumentation-xml-http-request` figuran en `pnpm-lock.yaml` (verificado 2026-12-01; el worker solo instala `instrumentation-http`). Si se añade alguna instrumentación fetch/undici, re-verificar este check.

Si algún día se adopta el paquete completo, lo que sí daría atributos útiles: `http.route` en spans de servidor (SLO por endpoint sin instrumentación manual) y dedup de spans de ioredis (comandos encolados offline dejan de duplicar). Hoy no aplica ninguno: no hay instrumentación de ioredis y el servidor del worker es `ws` puro, sin framework HTTP de aplicación.

> **OTel JS SDK 3.0 (2026-11-05) — ventana de soporte y breaking**
>
> Fuente: [blog SDK 3.0](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/) · [guía de migración 3.x](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md).
>
> Stable **v3.0.0** / experimental **v0.300.0** + API **1.10.0** (sin breaking). Breaking de la línea 3.x: mínimo **Node ≥22.15.0**, atributos complejos (OTEP 4485), api-logs fusionado en `@opentelemetry/api`, `sdk-trace` consolidado, eliminados `propagator-jaeger`, `exporter-jaeger`, `shim-opentracing`, `shim-opencensus`. Las tres señales (Traces, Metrics, Logs) pasan a stable en JS desde 3.0.
>
> **Adaptación CryptoDuels**: la línea 2.x stable tiene **un año de soporte desde la release de 3.0.0 (≈nov-2027)** — esa es la fecha límite real del pin 2.12.0/0.223.0 del worker. El único bloqueo para migrar a 3.x es el pin de `@opentelemetry/core` 2.x de `pino-opentelemetry-transport`; el Node no lo es: el worker corre en **Node 24.x** (`apps/worker/package.json` `engines.node: 24.x`, `Dockerfile` `node:24-bookworm-slim`), muy por encima de la cota 22.15.0. Antes de planificar el salto, revisar la guía de migración y re-verificar si el transport pino ya admite core 3.x.

> **OTel semconv 1.45.0 — qué cambia y si te toca**
>
> Fuente: [release v1.45.0](https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0) (2026-11-02).
>
> **Adopción:** el worker **no instala** `@opentelemetry/semantic-conventions` como dependencia directa; el lockfile solo la trae transitivamente a **1.43.0** (vía instrumentaciones) y escribe atributos con nombres propios (`action`, `op`, `op.outcome`). Ningún rename de abajo es una migración obligatoria hoy: aplican **si y solo si** se adopta el paquete. No inventes keys `ATTR_*` en código que no lo importa.
>
> Renames de 1.43 (naming `SEMATTRS_*` → `ATTR_*` desde 1.26):
> - `ATTR_HTTP_URL` → `ATTR_URL_FULL`
> - `ATTR_HTTP_METHOD` → `ATTR_HTTP_REQUEST_METHOD`
> - `ATTR_NET_PEER_NAME` → `ATTR_SERVER_ADDRESS`
>
> Renames de 1.45 que romperían dashboards nuestros si algún día se instrumenta el RPC interno o el keeper habla gRPC:
>
> | Antes | Después |
> |---|---|
> | `rpc.request.metadata.<key>` | `rpc.request.header.<key>` |
> | `rpc.response.metadata.<key>` | `rpc.response.header.<key>` **o** `rpc.response.trailer.<key>` (según si va antes o después del payload) |
> | `db.client.connection.max` | `db.client.connection.limit` |
> | `faas.invocation_id` | `faas.invocation.id` |
> | `faas.time` | `faas.invocation.start_time` |
>
> 1.45 también **estabiliza** los spans RPC y las métricas de duración de llamada, con los nombres stables **`rpc.client.call.duration`** / **`rpc.server.call.duration`** (histogramas) — y retira entidades (`android`, `aws.ecs`, `aws.log`, `gcp.gce`, `gcp.cloud_run`, `cloudfoundry.system`) — irrelevantes aquí: worker en Railway, sin FaaS ni entidades cloud. `messaging.*` pasa a ser específico por sistema y `enduser.*` se mueve al repo client-side.
>
> Detalle de familia y entry points (`stable` vs `/incubating`): `monitoring-observability` → `references/opentelemetry-nextjs.md`. No dupliques esa tabla aquí.
>
> **Aplicación a los SLIs CryptoDuels**: `rpc.client.call.duration` es el nombre canónico para instrumentar, con OTel, las llamadas RPC sobre las que hoy se apoyan `duel_resolution_latency_ms` y el SLI de VRF callback — **solo si** se añade una instrumentación RPC al worker; hoy esos SLIs se computan sobre el registro `cryptoduels_*` y `slo.ts`, y no se inventa un emisor OTel para nombres que nadie produce.

> **CWV (apps/web) — semconv 1.44.0**: las métricas `browser.web_vital.*` ([release v1.44.0](https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.44.0)) son la convención para los SLIs de Core Web Vitals de la web: atributos `name` (`cls`, `fcp`, `fid`, `inp`, `lcp`, `ttfb`), `rating`, `value` y `navigation_type`. Fuente de medición en producción: **Vercel Speed Insights** ([docs](https://vercel.com/docs/speed-insights)) — gratis en todos los planes; Speed Insights Plus añade CWV individuales + Drains; en soft navigations el filtro de navegación cambia y **TTFB no se mide en soft nav** (crítico si la web activa PPR/soft navigations). Los SLIs CWV son dominio de la skill `core-web-vitals`; aquí solo queda el nombre semconv para que dashboards y SLOs hablen el mismo idioma.

```ts
// Auto-instrumentation captures spans automatically
// for Ronin RPC calls, Redis operations, and WS message handling.

// Explicit span for critical fund operations (still recommended):
tracer.startSpan('createDuel').setAttribute('playerId', playerId);
// ... duel creation logic
tracer.endSpan();
```

### Trace-connected structured logging

2026 best practice: auto-inject `trace_id` and `span_id` into Pino log records so every log line is connected to its OTel trace without manual propagation.

> **Cómo lo hace el repo**: el worker **no** usa `@opentelemetry/instrumentation-pino`; usa `pino-opentelemetry-transport` `^4.0.2` (`apps/worker/package.json`), que enlaza el logger con OTLP sin parchear el módulo de Pino. Ese transport es también la razón de que `UndiciInstrumentation` no esté instalada (fija `@opentelemetry/core` 2.x). No cambies a `instrumentation-pino` sin resolver ese pin. El snippet de abajo queda como referencia del patrón, no como estado del repo:

```ts
import pino from 'pino';
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino';

// In worker startup:
const pinoInstrumentation = new PinoInstrumentation();
pinoInstrumentation.enable();
pinoInstrumentation.setTracerProvider(tracerProvider);

const logger = pino();
// Every log now includes trace_id and span_id from the active OTel context
logger.info({ duelId }, 'Duel resolved');
// Output: { "trace_id": "0xabc...", "span_id": "0x123...", "duelId": "...", "level": 30, "msg": "Duel resolved" }
```

**CryptoDuels usage:**
- No manual `span.setAttribute('traceId')` needed — `instrumentation-pino` hooks into OTel context propagation.
- On-call triage: search Grafana/CloudWatch by `trace_id` to follow a request through WS → operator tx → on-chain event → log line.
- **Never include player_address in log attributes** — only use bounded identifiers (`duelId`, `game`).

### WS Trace Context Propagation

WebSocket upgrade is the bridge between HTTP trace context and WS sessions. Propagate W3C Trace Context (`traceparent`) headers to correlate WS events with their originating HTTP requests:

```ts
// In ws server upgrade handler (ws library)
wsServer.handleUpgrade(request, socket, head, (ws) => {
  wsServer.emit('connection', ws, request);
});

wsServer.on('connection', (ws, request) => {
  // Extract trace context from HTTP upgrade headers
  const traceparent = request.headers['traceparent'];
  if (traceparent) {
    // Propagate into OTel context — all subsequent WS messages inherit this trace
    const ctx = traceapi.extractContext(traceparent, textMapGetter);
    // WS messages from this connection now carry trace_id automatically
  }

  ws.on('message', async (data) => {
    // Start a new span for each WS message within the propagated trace
    const span = tracer.startSpan('ws.message', { kind: SpanKind.SERVER });
    try {
      await handleMessage(ws, data, span);
      span.end();
    } catch (err) {
      span.recordException(err as Error);
      span.end();
      throw err;
    }
  });
});
```

**CryptoDuels usage:**
- SIWE auth flow: the `eth_sign` response triggers an HTTP request → WS upgrade inherits that trace context.
- Every WS message (duel created, result notification, balance update) connects back to the originating HTTP span.
- Critical for on-call: one `trace_id` in Grafana shows the full lifecycle from browser → WS → operator tx → on-chain.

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

> Source: Google SRE Workbook ["Alerting on SLOs"](https://sre.google/workbook/alerting-on-slos/) (re-verificado 2026-12-01: la práctica MWMBR sigue intacta — page 2%/1h @14.4× y 5%/6h @6×, ticket 10%/3d @1×, ventana corta = 1/12 de la larga). La tabla de abajo sigue siendo la referencia; el libro SRE de Google se reeditó por completo (foco en cloud reliability e impacto de la IA), pero el modelo SLO/error-budget no cambia ([sre.google/books](https://sre.google/books/)).

> **Qué implementa el worker hoy** (`apps/worker/src/infra/slo.ts`): MWMBR real — `getSeverity` exige que **ambas** ventanas (larga y corta ≈ larga/12) superen el mismo umbral antes de disparar. Los tiers en `BURN_TIERS` son 14.4 / 6 / 1; el tier `Warning` de 3× (1d/2h) que enseña esta tabla **aún no está en el array**. Si añades un SLO nuevo, recuerda: el umbral de latencia debe ser una de las aristas de `DEFAULT_LATENCY_BUCKETS_MS` o el SLI mide el bucket vecino.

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

### Anomaly Detection for SLO (2026)

Vendor-neutral anomaly detection monitors SLOs via machine learning — detects pattern deviations in metrics without manual threshold configuration. For CryptoDuels:

| Type | CryptoDuels use | Config |
|------|-----------------|--------|
| **SLO Anomaly** | Detects when burn rate increases automatically (no fixed threshold) | Connect directly to vault/invariant dashboards |
| **Anomaly Detection** | Detects outliers in duel resolution, operator tx | Adaptive baseline monitoring, not fixed |
| **Threshold Alert** | Simple alerts (RON balance < 0.5) | Complement to burn rate — minimum layer |

**CryptoDuels rule:** Anomaly detection does NOT replace burn-rate MWMBR (Multi-Window Multi-Buffer Rate). It is an early detection layer; burn rate is the deploy decision layer. Can pre-alert 2-4h before burn rate detects a violation.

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

### Dashboard Equations — Vault Invariant Check

Dashboard equations allow `error_rate / (1 - SLO)` directly in dashboards without Grafana/Prometheus. For CryptoDuels, the most important equation is the vault invariant validation:

```
// SLO dashboard equation — vault invariant check_rate
vault_check_rate = vault_invariants_passed / (vault_invariants_passed + vault_invariants_failed)
vault_invariants_failed = error_rate(contract.vaultBalanceMismatch) 
vault_invariants_passed = total_events - vault_invariants_failed
```

```ts
// Dashboard panel: vault invariant check rate
// equation: vault_check_rate = 1.0 - (invariant_failures / total_events)
// If vault_check_rate < 0.99 → CRITICAL: player funds at risk

// In any dashboard tool, write directly:
// error_rate(event.type:error, environment:production) / (1 - 0.9999)
// This is the vault SLO burn_rate — if > 14.4, page on-call

// equation: vault_balance_drift — compares on-chain vs DB in real time
// vault_balance_drift = | on_chain_usdc_balance - db_usdc_balance | / on_chain_usdc_balance
// Alert if drift > 0.0001% (1 satoshi equiv — low false positive risk)
```

**Implementation:** Create dashboard `vault-invariants` with equation panel computing `vault_check_rate`. Monitor via log/metric alerts for on-chain event parsing errors indicating drift. This dashboard is the red line — if it fails, PAUSE all deposits and withdrawals immediately.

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

**Implementation:** Use `metrics.distribution()` with buckets that capture the full distribution — not just aggregated percentiles. Heatmaps reveal multi-modal distributions (e.g., VRF at 3s and at 12s = two distinct flows).

## 12. Anti-Patterns

| Anti-pattern | Problem | Fix |
|-------------|---------|-----|
| Alerting on raw error count, not rate | Low volume = false quiet; high volume = alert spam | Alert on SLO burn rate |
| SLO on internal metric (CPU, memory) | Does not reflect user experience | SLO on user-facing latency / success rate |
| High cardinality labels (`duel_id`, `player_address`) | Metric explosion, kills Prometheus / any metrics backend storage | Use bounded label sets (`game`, `tier`) |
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
| **Agent Investigation en la alerta (Vercel, web)** | La web corre en Vercel: las detecciones que el agente marca como escalables abren una investigación **antes** de notificar, así el on-call recibe impacto ya evaluado en vez de un umbral crudo | Consume créditos de Vercel Agent (Observability Plus incluye 10 investigaciones por ciclo de facturación) → no enrutes aquí cada burn-rate del worker. Fuente: [Vercel Alerts](https://vercel.com/docs/alerts/configure-alerts) |
| AI root-cause summary on alert fire | Reduce on-call MTTR by pre-correlating logs/traces/metrics | Hallucinated causes — always verify before acting |
| Anomaly detection on low-cardinality metrics | Catch slow burns before burn-rate alerts trigger | False positives in low-traffic periods (CryptoDuels pre-MVP) |
| Auto-generated postmortem drafts | Standardize incident write-ups | Engineer review mandatory before publication |
| Self-healing actions (auto-restart worker, auto-rotate operator key) | Reduce noise for known recoverable failures | NEVER auto-act on funds-affecting paths (deposits, withdrawals, duel resolution) |

**CryptoDuels rule**: AI-assisted SRE may **observe and recommend**, but humans approve any remediation that touches operator wallet, USDC vault, or VRF flow. Funds at risk = manual gate.

**Frontera de zonas**: la observabilidad del **worker** (Railway) es Axiom (`ops/axiom-alerts.json` + `docs/runbooks/alerts-axiom.md`); la de la **web** es Vercel (Alerts, monitors custom hasta 50 por team en Observability Plus, destino nativo `incident.io`). Una alerta de worker **no** puede vivir en Vercel Alerts, y una investigación de agente sobre una página no dice nada sobre un callback de VRF. Procedimiento cuando ya hay incidente: `incident-response`.

## 15. Reference Map

| Topic | Skill / File |
|-------|-------------|
| Vendor-neutral metrics + error tracking | Custom metrics interface (see §9) |
| General monitoring patterns | `monitoring-observability` skill (cross-ref Q2 2026) |
| Core Web Vitals (frontend) | `core-web-vitals` skill |
| Retry/circuit breaker patterns (input a saturación SLI) | `resilience-patterns` skill (cross-ref Q2 2026) |
| Matchmaking latency budget (duel resolve p99 ≤ 6s) | `matchmaking-engine` skill |
| Deposit USDC approval flow (deposit completion p99 ≤ 30s) | `usdc-erc20-approval-flows` skill |
| Operator wallet / nonce queue (operator tx SLO) | `operator-wallet-management` skill |
| WS message latency (WS p99 ≤ 200ms) | `ws-protocol` skill |
| Vault invariant check (dashboard equations) | §11 Dashboard Design — equation vault_check_rate |
| VRF/Matchmaking heatmaps (latency distribution) | §11 Dashboard Design — heatmaps section |
| Anomaly detection for SLO | §10 Alerting Strategy — Anomaly Detection section |
| k6 **v2.4.0** load testing (tracing experimental de runs/scenarios/VUs) | `performance-load-testing` skill — dueño de escenarios k6 y carga WS |
| SLIs CWV apps/web: semconv 1.44.0 `browser.web_vital.*` + Vercel Speed Insights | `core-web-vitals` skill (SLIs) + §9 — «CWV (apps/web)» |
| Advisories OTel nov-2026 (parches 2.12.1 / 0.223.2 / 3.1.1) | §9 — nota de bump pendiente |
| semconv 1.45.0: renames, entry points `stable` vs `/incubating` | `monitoring-observability` → `references/opentelemetry-nextjs.md` |
| Instrumentación realmente instalada en el worker | §9 — «qué hay instalado de verdad» |
| Alertas de la web (Vercel Alerts, Agent Investigation, `incident.io`) | `monitoring-observability` (configuración) + `incident-response` (qué hacer al disparar) |
| Full metrics code examples | `references/sli-slo-examples.md` |
| SLO targets defined as code | `references/sli-slo-examples.md` → `slo-config.ts` |
| Worker instrumentation points | `references/sli-slo-examples.md` → `instrumentation-points.ts` |

> **k6 y nuestros SLOs**: v2.4.0 (2026-11-12) deprecia los outputs incorporados `influxdb` y `experimental-prometheus-rw` de cara a k6 v3 ([release](https://github.com/grafana/k6/releases/tag/v2.4.0)). Si un load test va a alimentar los mismos dashboards de SLO, exporta **OTLP a Axiom** (mismo destino que el worker) en vez de construir sobre un output con fecha de caducidad. Cambio de umbral a revisar al subir de versión: `browser_data_received` ahora usa el tamaño de transferencia codificado, así que los baselines del browser se mueven.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/sli-slo-examples.md`](references/sli-slo-examples.md): custom metrics code, SLO definitions as code, and instrumentation points.

## TODO claims

| Claim | Source | Status |
|-------|--------|--------|
| OTel semconv v1.43.0 renames | https://opentelemetry.io/docs/specs/semconv/http/ · https://opentelemetry.io/docs/specs/semconv/migration/ | ✅ merged 2026-09-22 |
| @opentelemetry/instrumentation-pino | https://github.com/open-telemetry/opentelemetry-js-contrib/tree/main/plugins/node/opentelemetry-instrumentation-pino · @opentelemetry/instrumentation-pino npm | ⚠️ no adoptado — el repo usa `pino-opentelemetry-transport` ^4.0.2 |
| WS trace context propagation | https://www.w3.org/TR/trace-context/ · https://opentelemetry.io/docs/specs/otel/context/ | ✅ merged 2026-09-22 |
| ioredis span dedup | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/plugins/node/opentelemetry-instrumentation-ioredis/CHANGELOG.md | ✅ merged 2026-09-20 |
| k6 chromium CDP + SharedArray | https://github.com/grafana/k6/releases · superseded por v2.4.0 (ver abajo) | ❌ retirado 2026-11-18 — la URL del blog no existe |
| OTel semconv **1.45.0** renames + RPC spans stable | https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0 | ✅ merged 2026-11-18 |
| `@vercel/otel` **2.3.0** — solo peers, `dependencies: {}` | https://unpkg.com/@vercel/otel@2.3.0/package.json | ✅ merged 2026-11-18 |
| OTel JS core **3.1.1** (2026-11-09) | https://api.github.com/repos/open-telemetry/opentelemetry-js/releases/latest | ✅ merged 2026-11-18 |
| k6 **v2.4.0** (2026-11-12): tracing experimental; outputs InfluxDB y `experimental-prometheus-rw` deprecados para v3 | https://github.com/grafana/k6/releases/tag/v2.4.0 | ✅ merged 2026-11-18 |
| Vercel Alerts: Agent Investigation antes de notificar, 10 investigaciones/ciclo con Observability Plus, 50 monitors custom/team, destino `incident.io` | https://vercel.com/docs/alerts/configure-alerts | ✅ merged 2026-11-18 |
| OTel advisories nov-2026 (High GHSA-qrww-3xmv-qhgm + 2 Moderate): parches en 2.12.1 / 0.223.2 / 3.1.1; el worker pinnea 2.12.0/0.223.0 | https://github.com/open-telemetry/opentelemetry-js/security/advisories | ⚠️ pendiente de bump (ver §9) |
| Semconv **1.44.0**: métricas `browser.web_vital.*` (`name`: cls/fcp/fid/inp/lcp/ttfb, `rating`, `value`, `navigation_type`) | https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.44.0 | ✅ merged 2026-11-24 |
| Semconv **1.45.0**: `rpc.client.call.duration` / `rpc.server.call.duration` stables | https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0 | ✅ merged 2026-11-24 |
| Vercel Speed Insights: gratis en todos los planes; Plus = CWV individuales + Drains; TTFB no medido en soft navigations | https://vercel.com/docs/speed-insights | ✅ merged 2026-11-24 |
| Orchestrion = instrumentación Go de Datadog (no Node); equivalente JS = `@opentelemetry/auto-instrumentations-node` 0.83.1 | https://github.com/DataDog/orchestrion · https://www.npmjs.com/package/@opentelemetry/auto-instrumentations-node | ✅ merged 2026-11-18 |
| Google SRE: edición reescrita (cloud reliability + IA), modelo SLO/error budget sin cambios | https://sre.google/books/ | ✅ merged 2026-11-18 |
| MWMBR intacto (page 2%/1h @14.4× y 5%/6h @6×, ticket 10%/3d @1×, short = long/12) | https://sre.google/workbook/alerting-on-slos/ | ✅ re-verificado 2026-12-01 (EJE 1 sin cambio) |
| OTel JS SDK 3.0.0 stable / 0.300.0 experimental + API 1.10.0 sin breaking (2026-11-05); Node ≥22.15.0; 2.x soportado 1 año desde 3.0.0 (≈nov-2027); api-logs → `@opentelemetry/api`; eliminados propagator-jaeger/exporter-jaeger/shims; 3 señales stable en JS | https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/ | ✅ merged 2026-12-01 (ver §9) |
| Guía de migración OTel JS 3.x | https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md | ✅ merged 2026-12-01 |
| GHSA-qmwq-c476-x7q2 (12-nov-2026, Moderate CVSS 5.3): signed URLs en `url.full` por instrumentation-fetch/-xml-http-request ≤0.223.1, parche 0.223.2 | https://github.com/open-telemetry/opentelemetry-js/security/advisories/GHSA-qmwq-c476-x7q2 | ✅ merged 2026-12-01 — **NO APLICA**: los paquetes no figuran en `pnpm-lock.yaml` (check 2026-12-01) |
