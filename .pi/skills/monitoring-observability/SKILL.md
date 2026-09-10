---
name: monitoring-observability
description: Monitoring y observabilidad para Next.js en produccion con Sentry, Vercel Analytics, Speed Insights, alertas, accounting invariant monitoring, y game analytics. Use when setting up error tracking, performance monitoring, Core Web Vitals, alerting, production dashboards, log aggregation, fund safety checks, or game event analytics. Triggers on Sentry, error-tracking, monitoring, observability, Core-Web-Vitals, alerting, performance-dashboard, tracing, Speed-Insights, production-health, invariant, accounting, game-analytics, win-rate, sybil, anomaly-detection.
trigger: "cuando configures monitoring, observabilidad, alertas, o dashboards de produccion"
scope: shared
auto_invoke:
  - "configurar error tracking"
  - "implementar monitoring produccion"
  - "crear alertas/dashboards"
  - "integrar Vercel Analytics/Speed Insights"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/alerting-strategy.md` — alerting thresholds, severity tiers (P0-P3), pagerduty/on-call rules
> - `references/custom-performance-metrics.md` — frontend custom timings (VRF wait, WS latency, LoAF, sendBeacon)
> - `references/opentelemetry-nextjs.md` — OTel setup (Next.js instrumentation hook + worker), semconv 1.43 ATTR_* naming, trace-connected logging, Node event-loop metrics
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Monitoring & Observability

## Contexto CryptoDuels

Stack de observabilidad recomendado para SaaS B2B en Vercel:

| Capa | Herramienta | Coste |
|------|-------------|-------|
| Error tracking | **Sentry** ^10.71 (free tier: 5K errors/mes) | Gratis → $26/mes |
| Web Vitals | **Vercel Speed Insights** (incluido en Pro) | Incluido |
| Analytics | **Vercel Analytics** (incluido en Pro) | Incluido |
| Logs | **Vercel Logs** + logger estructurado existente | Incluido |
| Uptime | **Vercel Checks** o BetterUptime free | Gratis |
| Tracing cross-service | **OpenTelemetry** (`@vercel/otel`) → Sentry OTLP | Gratis (parte del plan Sentry) |

No necesitamos Datadog/Grafana/Prometheus para MVP. Sentry + Vercel + OTel cubren el 95%.

> **Versiones actuales (2026-09-08):** `@sentry/nextjs` ^10.73, `@sentry/node` ^10.73, `@vercel/analytics` v2.0.0, `@vercel/speed-insights` v2.0.0 (resilient intake — endpoints dinamicos, licencia MIT), `@opentelemetry/semantic-conventions` v1.43 (naming `ATTR_*`, stable + `/incubating`), `@opentelemetry/sdk-node` v0.57+ (defecto OTLP `http/protobuf` + `BatchSpanProcessor`).
>
> **Jul 2026 updates**:
> - **Log structure best practices** (Jul 21 blog): stable event names, scalar attrs, dot-notation scoped keys, primitive values. Ver skill `sentry` para ejemplos
> - **MongoDB query tracing con OTLP** (Jul 20 blog): Sentry + OTLP para trace queries DB con correlation a errors y replays
> - **Next.js OTel export** (Jun 29 blog): `@vercel/otel` + env vars para exportar traces de Next.js a cualquier backend OTLP
> - **Issue grouping mejorado** (Jun 12): 20% menos duplicados, nuevo modelo de grouping — impacta la calidad del debug workflow
> - **Agent Tracing** (GA): product page en sentry.io — tracing para AI agents
> - **Snapshots beta** (Jun 11): diff screenshots por commit — puede bloquear PR con cambios visuales
> - **Log Pinning** (Jul 21): pin log lines para debug rapido
> - **Sentry MCP Server** (mcp.sentry.dev): acceso programático a Sentry via MCP
>
> **Vercel Agent (Public Beta)**: puede instalar Analytics + Speed Insights automaticamente abriendo un PR. Util para bootstrap inicial — el codigo manual abajo sigue siendo valido.
>
> **Aug 2026 updates**:
> - **Sentry ^10.66**: `@sentry/node-core` y `@sentry/tanstackstart` deprecated — no usar en proyectos nuevos
> - **Sentry ^10.66**: nuevos campos `dataCollection.databaseQueryData` y `dataCollection.graphQL` (default false) — utiles si se usan Supabase filters/mutation bodies o GraphQL queries en el worker
> - **Sentry ^10.66**: `@sentry/bundlers` package con orchestrion bundler plugins para Vite/Webpack
> - **Sentry ^10.66**: Next.js opt-in para orchestrion instrumentation (`instrumentationMode: 'orchestrion'`)
> - **Sentry ^10.67**: `queryParams` → `urlQueryParams` rename en `dataCollection` (BREAKING si se usa config manual). Reemplazar si existe config custom de `dataCollection.queryParams` a `dataCollection.urlQueryParams`
> - **Sentry ^10.67**: MongoDB y Mongoose migrados a integraciones orchestrion (reemplazan `@opentelemetry/instrumentation-mongodb`/`@opentelemetry/instrumentation-mongoose`)
> - **Sentry ^10.68**: `http.route` attribute en `http.server` spans con parameterized routes, `url.full` y `url.path` en `http.server` spans
> - **Sentry ^10.68**: NestJS WebSocket errors capturados en `SentryGlobalFilter`
> - **Sentry ^10.69**: `ioredis` spans deduplicados para comandos offline-queued (`fix(server-utils): Dedupe ioredis orchestrion span for offline-queued commands`)
> - **Sentry ^10.69**: `@sentry/node-core` removed (deprecated en 10.66) — migrar a `@sentry/node`
>
> **v10.70 (2026-08):** sin breaking changes — mejoras de rendimiento en orchestrion spans, ioredis dedup refinado
>
> **v10.71 (2026-08-24):**
> - `enableLogs` por defecto `true` (antes `false`) — ya no requiere opt-in manual para structured logging en Sentry. Ver `sentry` skill para ejemplos. [fuente: PR #23311](https://github.com/getsentry/sentry-javascript/pull/23311)
> - `scope.clear()` **deprecated** — migrar a `scope.setAttribute()` / `scope.removeAttribute()`. Si el worker usa scopes custom para VRF callbacks o duel resolution context, actualizar. [fuente: PR #23231](https://github.com/getsentry/sentry-javascript/pull/23231)
> - **Bound child span tracking** en spans long-lived — mejora precision de metricas para VRF callbacks y duel resolution (spans que persisten entre eventos). [fuente: PR #23406](https://github.com/getsentry/sentry-javascript/pull/23406)
>
> ### v10.71.0 — Notable changes
>
> | Cambio | Detalle | Impacto CryptoDuels |
> |--------|---------|---------------------|
> | `enableLogs` default `true` | Antes `false` — requiere opt-in manual. Ahora `true` por defecto. | Sin acción requerida — la config actual ya tiene `enableLogs: true`. Los logs estructurados via `Sentry.logger` se activan automaticamente. |
> | `scope.clear()` deprecated | Migrar a `scope.setAttribute()` / `scope.removeAttribute()` | Si el worker usa scopes custom para VRF/duel context, actualizar. Ver `sentry` skill para patron de scopes. [fuente: PR #23231](https://github.com/getsentry/sentry-javascript/pull/23231) |
> | Bound child span tracking | Spans long-lived mantienen tracking de hijos (VRF callbacks, duel resolution) | Mejora precision de metricas de VRF wait y duel resolution. No requiere cambio. [fuente: PR #23406](https://github.com/getsentry/sentry-javascript/pull/23406) |
>
> **v10.71 no breaking** — todos los cambios son backwards compatible.

> **v10.72 (2026-08-28):** sin breaking changes — mejoras internas de orchestrion.
>
> **v10.73 (2026-08-31):**
> - **Forward-compat import path**: `withSentryConfig` ahora tambien importable desde `@sentry/nextjs/config` (preparacion para v11). El import actual `@sentry/nextjs` sigue funcionando pero emite deprecation warning. Accion: migrar imports gradualmente cuando sea conveniente. [fuente: https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0]
> - Sin breaking changes — todos los cambios son backwards compatible.
>
> > **TLS CA change (Feb 2027)**: Sentry migrara sus certificados TLS de DigiCert a Let's Encrypt + Google Trust Services en febrero 2027. Solo relevante si se usa self-hosted Sentry o se pinnean certificates. Para SaaS (nuestro caso), no requiere accion. [fuente: https://sentry.io/changelog/we-re-changing-our-tls-certificate-authority-in-february-2027/]
>
> ### Aug 2026 product updates
>
> | Feature | Fecha | Relevancia CryptoDuels |
> |---------|-------|----------------------|
> | **Dashboard Equations** | Jul 7 | Ecuaciones directas en dashboards: `error_rate / (1 - SLO)` para burn rate sin exporter externo. Crear dashboard `vault.invariant.check_rate` con ecuacion de `% checks exitosos` |
> | **Heatmaps for Application Metrics** | Jul 16 | Distribuciones de latencia en vez de averages. Relevante: VRF wait distribution, matchmaking wait distribution |
> | **Autofix Browser Notifications** | Aug 3 | Notificaciones de browser para autofix events |
> | **Dashboard QoL** | Aug 10 | Mejor discoverability, faster filtering, mejor pagination en dashboards de Sentry |
> | **Issue Activity Feed** | Jul 28 | PRs linked aparecen en issue feed — traceabilidad de fixes |
> | **Search & Aggregate Errors** | Jul 28 | mejor search/aggregation en developer plans |
> | **Weekly Report Revamp** | Aug 2 | Mejor resumen de trends, menos noise en reporte semanal |
>
> **Fuentes**: [Dashboard Equations](https://sentry.io/changelog/dashboards-with-equations/) | [Heatmaps](https://sentry.io/changelog/heatmaps-for-application-metrics/) | [Autofix Notifications](https://sentry.io/changelog/autofix-browser-notifications/) | [Dashboard QoL](https://sentry.io/changelog/dashboard-quality-of-life-improvements/) | [Issue Activity Feed](https://sentry.io/changelog/issue-activity-feed-enhancements/) | [Search & Aggregate](https://sentry.io/changelog/search-and-aggregate-errors-on-developer-plans/) | [Weekly Report](https://sentry.io/changelog/weekly-report-revamp/)
>
> ### Sentry v11-alpha — Roadmap (2026-08)
>
> Sentry esta en v11-alpha (beta.1 desde Sep 3). Breaking changes clave:
>
> | v10 (actual) | v11 (breaking) | Impacto CryptoDuels |
> |--------------|----------------|---------------------|
> | `sendDefaultPii` (deprecated en 10.66) | **removido** | Ya usamos `dataCollection` — sin impacto |
> | `@sentry/node-core` | **removido** (removed en 10.69) | Ya migrado a `@sentry/node` — sin impacto |
> | `scope.clear()` | **deprecated** (en 10.71) | Migrar a `scope.setAttribute()` / `scope.removeAttribute()` si se usan scopes custom |
> | Sentry 11: nueva architecture de integrations | Breaking — nuevas import paths | Migrar cuando stable (estimado Q1 2027) |
>
> **Action para v11**: cuando v11 llegue a stable:
> 1. Actualizar `@sentry/nextjs` a `^11.x`
> 2. Verificar que NO se usa nada de los packages removidos
> 3. Migrar imports a `@sentry/nextjs/config` (ya disponible como forward-compat en 10.73)
> 4. No es urgente — v10.x se mantiene compatible mientras v11 es alpha/beta

## Wide Events (Canonical Log Lines) — Patron Principal

> **Observability 2.0**: los 3 pilares (logs/metrics/traces) son *como almacenas* datos. Los wide events son *como los emites*. Un wide event = un log por request/accion con TODOS los atributos relevantes en una sola fila. A partir de esa fila, puedes derivar metricas y traces.

Patron originado en Stripe/Honeycomb: al terminar cada request o accion significativa, emitir **un solo evento** con business context + execution context + correlation IDs. Ejemplo para `duel.resolved`: `{ action, trace_id, requestId, duelId, gameType, tierId, winner, prizeAmount, resolutionMs, vrfRequestId, operatorNonce, retries }` — todo en una fila, sin logs separados.

Anti-patron: logs separados sin correlacion (`logger.info('VRF received')`, luego `logger.info('winner set')` — sin trace_id ni duelId comun). Ver `logging-best-practices` para formato y convenciones completas.

## Log Structure Best Practices (Jul 2026)

Sentry publica guia oficial sobre estructura de logs estructurados. [fuente: https://blog.sentry.io/structure-a-log/]

Patrones que aplican a CryptoDuels (complementan el patron wide events):

- **Event names**: `domain.action` en snake_case — ej. `duel.resolved`, `auth.login`, `deposit.completed`
- **Attribute keys**: dot-notation scoped — ej. `duel.result`, `duel.winner_address`, `player.tier`
- **Primitivos solo**: strings, numbers, booleans, arrays de primitivos. NUNCA objetos anidados
- **Inline attributes**: no spreads ni helper-returned attributes — cada log self-contained
- **Low-cardinality result**: `succeeded`, `failed`, `retried`, `canceled` para aggregation/alerting
- **Units en numericos**: `entry_cents`, `prize_cents`, `latency_ms` (nunca sin unidad)
- **No timing en logs**: timing va en spans (tracing), no en logs. Logs son trace-connected con spans

## Los 3 Pilares de Observabilidad

**Logs** (que paso), **Metricas** (tendencias), **Traces** (el camino completo de una request). Para entender el **por que**, necesitas los 3.

- **Logs**: Wide events estructurados (ver patron arriba + skill `logging-best-practices`). NEVER `console.log("error en algo")`.
- **Metricas**: Agregaciones — latencia p99, error rate, RPM. RED method para servicios (Rate/Errors/Duration), USE para infraestructura (Utilization/Saturation/Errors).
- **Traces**: Request path con tiempos. Sentry Performance con `tracesSampleRate` + OTel para cross-service.
- **OTel**: Estandar abierto — instrumentar con OpenTelemetry permite cambiar proveedor sin cambiar codigo.

| Pilar | Herramienta | Estado |
|---|---|---|
| Logs | Wide events Pino JSON → Railway stdout | Implementado |
| Metricas | Vercel Speed Insights + Analytics + Sentry metrics | Setup basico |
| Traces | Sentry Performance + OTel cross-service | Pendiente config |

---

## SLI / SLO / SLA

**SLI** mide (la metrica concreta), **SLO** aspira (objetivo interno), **SLA** compromete (contractual). No necesitas SLAs dia 1 — empieza con SLIs y SLOs internos. Ver skill `observability-sli-slo` para framework detallado.

| SLI | SLO Sugerido |
|---|---|
| Disponibilidad (% no 5xx) | 99.9% mensual |
| Latencia API p99 | < 500ms |
| LCP | < 2.5s en 90% de pageviews |
| Error rate | < 0.1% |

---

## Arbol de Decision

```
¿Que necesitas monitorear?
  ├─ Errores JS (client + server) → Sentry
  ├─ Performance (TTFB, LCP, FCP, CLS, INP) → Vercel Speed Insights
  ├─ Trafico y pageviews → Vercel Analytics
  ├─ Trace cross-service (web → worker → Ronin) → OpenTelemetry (`@vercel/otel`)
  ├─ Custom timings (VRF wait, WS latency) → Performance API + Sentry.metrics
  ├─ Logs de API/services → Vercel Logs (ya usamos logger estructurado)
  └─ Uptime / health check → Vercel Checks o cron /api/health
```

> **OTel cross-service**: cuando se necesite seguir un duelo desde el click del usuario en web hasta el callback VRF del worker, ver `references/opentelemetry-nextjs.md`. Vercel Speed Insights cubre Web Vitals y Sentry cubre errores, pero **no hay traces end-to-end** sin OTel.

## Sentry

> **Skill dedicada**: ver skill `sentry` para setup completo, configuracion, error tracking, Sentry.logger, crons, Session Replay GDPR, span metrics, AI agent monitoring, y orchestrion tracing.

Resumen rapido (^10.73, OTel v2):
- `npx @sentry/wizard@latest -i nextjs` — genera 5 archivos (incluye `instrumentation-client.ts`)
- `tunnelRoute: '/monitoring'` — evita ad-blockers
- `tracesSampleRate: 0.1` en produccion
- `maskAllText: true` + `blockAllMedia: true` para GDPR
- `Sentry.captureException(error, { tags, extra })` para contexto
- `Sentry.logger.info('msg', { attrs })` para structured logging
- Turbopack: `thirdPartyErrorFilterIntegration` experimental con Next.js 16+ (`_experimental: { turbopackApplicationKey }`)
- `sourcemaps.filesToDeleteAfterUpload` ahora top-level option

### dataCollection — PII Filtering (Sentry ^10.54+)

Nuevo client option `dataCollection` que centraliza el control de datos enviados a Sentry, reemplazando el booleano `sendDefaultPii` (deprecated). Permite filtrado granular a nivel SDK — utile para GDPR y compliance de datos sensibles.

> **BREAKING en ^10.67**: `queryParams` renombrado a `urlQueryParams`. Si existe config manual de `dataCollection.queryParams`, migrar a `dataCollection.urlQueryParams`.

```typescript
// sentry.client.config.ts / sentry.server.config.ts
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
  // Reemplaza sendDefaultPii — control granular por feature
  dataCollection: {
    captureExceptions: true,      // default
    captureLookup: true,          // default
    captureRejection: true,       // default
    captureUnhandledRejections: true, // default
    enableTracing: true,          // default
    enableMetrics: true,          // default
    enableLogs: true,             // default desde v10.71 (antes false, requería opt-in)
    enableReplay: true,           // default
    enableSessionReplay: true,    // default
    enableFeedback: true,         // default
    enableHTTPContext: true,      // default — headers, cookies, user-agent
    urlQueryParams: true,         // default (renamed from queryParams en ^10.67)
    // Nuevos en ^10.66 — default false
    databaseQueryData: false,     // Supabase filter values / mutation bodies
    graphQL: false,               // GraphQL query data
  },
})
```

> **Fuente**: [sentry-javascript 10.54.0 — Add `dataCollection` client option](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0) | [10.66.0 — `databaseQueryData` + `graphQL`](https://github.com/getsentry/sentry-javascript/releases/tag/10.66.0) | [10.67.0 — `queryParams` → `urlQueryParams` rename](https://github.com/getsentry/sentry-javascript/releases/tag/10.67.0)

### AI Agent Monitoring (GA en Sentry 2026)

Sentry ahora soporta instrumentacion automatica de agentes AI (OpenAI, Anthropic, LangChain, LangGraph) via **Orchestrion** — genera spans `gen_ai.*` con trace de prompts, completions, tool calls, y errores.

```typescript
// sentry.server.config.ts — se activa automaticamente si detecta frameworks AI
// No requiere config adicional — instrumentacion via diagnostics-channel
// Los spans aparecen en Sentry con:
//   - gen_ai.request.model
//   - gen_ai.request.max_tokens
//   - gen_ai.response.id
//   - gen_ai.usage.input_tokens / output_tokens
//   - gen_ai.usage.total_tokens
```

Para CryptoDuels: si usas AI para analitica de juegos, deteccion de sybil, o generacion de contenido, los spans de AI se correlacionan automaticamente con traces de request via `traceparent`.

> **Fuente**: [sentry-javascript 10.67.0 — Orchestrion-based AI instrumentation](https://github.com/getsentry/sentry-javascript/releases/tag/10.67.0)

### Orchestrion Tracing (Sentry ^10.67+)

Sentry 10.67 migro instrumentaciones a **Orchestrion** — un framework de instrumentacion basado en `diagnostics-channel` que proporciona spans mas precisos para DB, frameworks, y servicios cloud. Reemplaza el vendor lock-in de `@opentelemetry/instrumentation-*` packages.

Migraciones en 10.67:
- **MongoDB** → orchestrion integration (reemplaza `@opentelemetry/instrumentation-mongodb`)
- **Mongoose** → orchestrion integration
- **Remix** → orchestrion instrumentation
- **Tedious** (SQL Server) → orchestrion tracing channels
- **AWS SDK** → extensions para S3, Kinesis, DynamoDB, SQS, SNS, Lambda, con trace propagation
- **LangChain / LangGraph** → rewrite a orchestrion
- **Express / Koa / Fastify** → collapse a un canal orchestrion por framework

Beneficio para CryptoDuels: los spans de base de datos y framework son mas precisos y con menos overhead que la instrumentacion manual via OTel. Tambien se eliminan las dependencias de `@opentelemetry/instrumentation-*` directas.

> **ioredis dedup** (10.69 fix): spans de `@sentry/node` deduplican comandos ioredis offline-queued (relevant para worker con Redis). Ver [PR #22279](https://github.com/getsentry/sentry-javascript/pull/22279)
>
> **Bound child span tracking** (10.71): spans long-lived (VRF callbacks, duel resolution) mantienen tracking de hijos automaticamente — mejora precision de metricas y tracing para operaciones multi-paso. Ver [PR #23406](https://github.com/getsentry/sentry-javascript/pull/23406). No requiere cambio de codigo.

```typescript
// No requiere config adicional — Sentry detecta y auto-instrumenta
// Los spans de DB/framework aparecen automaticamente con:
//   - db.system (mongodb, postgres, etc.)
//   - db.operation (find, insert, etc.)
//   - server.address / server.port
//   - net.peer.name (para Redis, Ronin RPC)
```

> **Fuente**: [sentry-javascript 10.67.0 — Orchestrion integrations](https://github.com/getsentry/sentry-javascript/releases/tag/10.67.0)

## Vercel Speed Insights — Core Web Vitals

> **v2.0.0** (2026-03): Resilient intake — endpoints dinamicos en vez de path predecible. Mejor cobertura de datos. Solo actualizar paquete y deploy, sin cambios de config. Licencia: MIT.

### Setup

```bash
npm install @vercel/speed-insights@latest
```

```tsx
// src/app/layout.tsx
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  )
}
```

### Metricas rastreadas

| Metrica | Bueno | Necesita mejora | Malo |
|---------|-------|-----------------|------|
| **LCP** (Largest Contentful Paint) | < 2.5s | 2.5-4.0s | > 4.0s |
| **INP** (Interaction to Next Paint) | < 200ms | 200-500ms | > 500ms |
| **CLS** (Cumulative Layout Shift) | < 0.1 | 0.1-0.25 | > 0.25 |
| **FCP** (First Contentful Paint) | < 1.8s | 1.8-3.0s | > 3.0s |
| **TTFB** (Time to First Byte) | < 800ms | 800ms-1.8s | > 1.8s |

Dashboard: Vercel → proyecto → Speed Insights tab.

## Vercel Analytics — Trafico

> **v2.0.0** (2026-03): Resilient intake — misma mejora que Speed Insights. Sin cookies, datos anonimizados. Licencia: MIT.

```bash
npm install @vercel/analytics@latest
```

```tsx
// src/app/layout.tsx
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
```

Opciones v2:
- `beforeSend`: filtrar/modificar eventos antes de enviar (redactar datos sensibles)
- `sampleRate`: porcentaje de eventos enviados (default: 1.0 = 100%). Bajar para reducir costes

Eventos custom:

```typescript
import { track } from '@vercel/analytics'

// Trackear acciones de negocio
track('duel_created', { gameType: 'CoinFlip', tierId: 'tier-1' })
track('withdrawal_completed', { amount: '10.00', currency: 'USDC' })
```

> **Tip**: Vercel Agent puede instalar Analytics + Speed Insights automaticamente via PR (Public Beta).

## Health Check Endpoint

```typescript
// src/app/api/health/route.ts
export async function GET() {
  try {
    // Verificar conectividad con Ronin RPC
    const res = await fetch(process.env.RONIN_RPC_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
    })
    const data = await res.json()

    return Response.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
      blockNumber: data.result,
    })
  } catch {
    return Response.json(
      { status: 'unhealthy', timestamp: new Date().toISOString() },
      { status: 503 },
    )
  }
}
```

## Alertas Sentry

> Ver `references/alerting-strategy.md` para la estrategia completa (P0-P3, canales, anti-fatigue).
> Ver skill `sentry` para anti-patrones y checklist de produccion.

## Issue Grouping Mejorada (Jun 2026)

Sentry desplego nuevo modelo de issue grouping: 20% menos duplicados, halves incorrect merges. [fuente: https://sentry.io/changelog/enhancing-issue-grouping/]

- Impacto en CryptoDuels: los errores de contratos (reverts similares) se agruparan mejor, menos ruido en el issue stream
- Los errores de VRF callbacks (late, callback_late, resolved) se agrupan correctamente, no se duplican
- El nuevo modelo usa ML para mejor clasificacion — ver https://blog.sentry.io/enhancing-issue-grouping/

## Snapshots para Visual Regression (beta, Jun 2026)

Diff screenshots por commit, puede bloquear PR con cambios visuales no intencionales. [fuente: https://sentry.io/changelog/snapshots-available-beta/]

- Se integra con GitHub — los diffs aparecen como comentarios de PR
- Puede configurar branch protection para bloquear PRs con cambios visuales
- Los snapshots tambien se usan como contexto para Seer/Copilot agents
- **Relevante**: detectar regresiones visuales en game UI, lobby, wallet flows antes de merge a main

## Accounting Invariant Monitoring

The critical fund-safety invariant for CryptoDuels Vault:

```
sum(balances[all_players]) + sum(activeEscrows[all_duels]) == USDC.balanceOf(vaultAddress)
```

If this breaks, funds are either lost, stuck, or being drained. This is the **single most important health check** in the system.

### Why It Can Break

| Cause | Example |
|-------|---------|
| Bug in duel resolution | Winner credited but escrow not released |
| Reentrancy / double-spend | `withdraw()` called before state update |
| VRF late callback | Callback arrives after duel cancelled, credits winner twice |
| Operator bug | `createDuel` called with wrong escrow amount |
| Upgrade regression | UUPS upgrade changes storage layout |

### Verification Script (viem)

```typescript
// scripts/verify-invariant.ts — uses viem multicall + readContract
export async function checkInvariant(vault: `0x${string}`, usdc: `0x${string}`, players: `0x${string}`[]) {
  const client = createPublicClient({ chain: ronin, transport: http() })
  // 1. Sum player balances via multicall on vault.balances(addr)
  const results = await client.multicall({ contracts: players.map((addr) => ({
    address: vault, abi: VAULT_ABI, functionName: 'balances' as const, args: [addr],
  }))})
  const totalBalances = results.reduce((sum, b) => sum + (b.result as bigint ?? 0n), 0n)
  // 2. Sum active escrows: vault.getActiveDuelIds() → vault.duels(id).amount × 2
  const duelIds = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'getActiveDuelIds' })
  let totalEscrows = 0n
  for (const id of duelIds) {
    const duel = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'duels', args: [id] })
    totalEscrows += (duel[2] as bigint) * 2n
  }
  // 3. Compare: expected == USDC.balanceOf(vault)
  const usdcBalance = await client.readContract({ address: usdc, abi: ERC20_ABI, functionName: 'balanceOf', args: [vault] })
  const delta = usdcBalance - (totalBalances + totalEscrows)
  return { totalBalances, totalEscrows, usdcBalance, delta, ok: delta === 0n }
}
```

### Periodic Verification + Sentry Alert

Run every ~5 min (100 blocks on Ronin) via `setInterval` in the worker or Railway cron:

```typescript
async function invariantCheckLoop() {
  const result = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!result.ok) {
    Sentry.captureMessage('INVARIANT_VIOLATION', {
      level: 'fatal',
      tags: { component: 'vault', check: 'accounting-invariant' },
      extra: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, String(v)])),
    })
    logger.fatal({ action: 'invariant.violation', ...result })
  }
}
setInterval(invariantCheckLoop, 5 * 60 * 1000)
```

### Railway Health Check Integration

Expose the invariant status in the worker health endpoint so Railway restarts on persistent failure:

```typescript
// GET /health — extend existing endpoint
app.get('/health', async (req, res) => {
  const invariant = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!invariant.ok) {
    return res.status(503).json({
      status: 'unhealthy',
      reason: 'INVARIANT_VIOLATION',
      delta: invariant.delta.toString(),
    })
  }
  res.json({ status: 'healthy', invariantDelta: '0' })
})
```

### Dashboard Metric

Track `vault.invariant.delta` as a time-series gauge. Any non-zero value triggers P0 alert. Recommended SLO: `delta == 0` at 100% of checks (no error budget — fund safety is binary).

---

## Game Analytics Events

### Event Definitions

| Event | When | Key Properties |
|-------|------|----------------|
| `game_selected` | Player clicks a game card | `gameType`, `source` (lobby/featured) |
| `queue_joined` | Player enters matchmaking | `gameType`, `tierId`, `entryAmount` |
| `queue_left` | Player leaves queue (timeout/cancel) | `gameType`, `tierId`, `waitDurationMs`, `reason` |
| `duel_created` | Operator creates on-chain duel | `duelId`, `gameType`, `tierId`, `entryAmount`, `player1`, `player2` |
| `duel_resolved` | VRF callback resolves duel | `duelId`, `gameType`, `tierId`, `winner`, `loser`, `prizeAmount`, `resolutionMs`, `vrfRequestId` |
| `verification_completed` | Player verifies result on-chain | `duelId`, `gameType`, `verified` (bool), `verificationMethod` |

### Implementation (Vercel Analytics + structured log)

```typescript
import { track } from '@vercel/analytics'

// Frontend — user-facing events
track('game_selected', { gameType: 'CoinFlip', source: 'lobby' })
track('queue_joined', { gameType: 'CoinFlip', tierId: 'tier-2', entryAmount: '5.00' })

// Backend — system events (structured log, forwarded to Sentry breadcrumbs)
logger.info({
  action: 'duel.resolved',
  duelId: '42',
  gameType: 'CoinFlip',
  tierId: 'tier-2',
  winner: '0xabc...',
  loser: '0xdef...',
  prizeAmount: '9.50',
  resolutionMs: 3200,
})
```

### Win Rate Anomaly Detection

Track per-address win rate to detect manipulation or collusion:

```typescript
interface PlayerStats {
  address: string
  wins: number
  losses: number
  winRate: number  // wins / (wins + losses)
}

function detectWinRateAnomaly(
  player: PlayerStats,
  globalStats: { meanWinRate: number; stdDev: number },
  sigmaThreshold = 3,
): boolean {
  if (player.wins + player.losses < 20) return false  // minimum sample size
  const zScore = (player.winRate - globalStats.meanWinRate) / globalStats.stdDev
  return Math.abs(zScore) > sigmaThreshold
}

// On anomaly detection:
if (detectWinRateAnomaly(player, globalStats)) {
  Sentry.captureMessage('WIN_RATE_ANOMALY', {
    level: 'warning',
    tags: { component: 'analytics', detection: 'win-rate' },
    extra: {
      address: player.address,
      winRate: player.winRate,
      totalDuels: player.wins + player.losses,
      zScore,
    },
  })
}
```

Expected win rate for fair VRF games is ~50%. Alert thresholds:
- **> 3 sigma** (win rate > ~65% over 20+ duels): `warning` — flag for review
- **> 4 sigma** (win rate > ~70% over 50+ duels): `error` — auto-restrict from matchmaking

### Sybil Detection Signals

Track patterns that suggest one person controlling multiple accounts:

| Signal | How to detect | Action |
|--------|---------------|--------|
| Same IP in same queue | Two addresses from same IP join same tier queue | Log + flag |
| Device fingerprint overlap | Same browser fingerprint across addresses | Log + flag |
| Coordinated queue timing | Addresses consistently queue within < 2s of each other | Statistical alert |
| One-sided duels | Same pair of addresses repeatedly, same winner | Block pair |

Implementation: maintain `Map<hashedIP, Set<address>>` in worker memory. On `queue_joined`, check if multiple addresses share the same hashed IP in the same tier queue. Log `sybil.signal` with `hashForPrivacy(ip)` — **never store raw IPs**. Discard map entries after session/TTL.

---

## Frontend Performance Metrics

Custom performance measurement para timings especificos de CryptoDuels: VRF wait, WS latency, animation smoothness (LoAF), envio en page unload (`sendBeacon`).

> **Detalle completo + snippets**: ver `references/custom-performance-metrics.md`. Cargar solo cuando se vaya a instrumentar este bloque.

Resumen de targets:

| Metric | Expected range | Alert threshold |
|--------|---------------|-----------------|
| VRF wait (duel created → result WS msg) | 3-9s | p95 > 15s |
| WS latency (send → ACK) | 20-100ms | p95 > 500ms |
| Animation FPS (rAF loop) | 55-60 fps | < 30 fps sustained |
| LoAF (browser API, automatic) | < 50ms | > 100ms frames |

Stack: `performance.mark/measure` + `PerformanceObserver({ buffered: true })` → `Sentry.metrics.distribution()`. En page unload usar `navigator.sendBeacon()` con `visibilitychange` (NO `beforeunload`).

---

## OpenTelemetry (cross-service tracing)

Para correlacionar el flujo completo `web → worker → Ronin RPC → callback VRF` con un solo `trace_id`, se usa **OpenTelemetry** complementariamente a Sentry. Es el estandar 2026 vendor-neutral.

> **Detalle completo + snippets** (Next.js 16 instrumentation hook, `@vercel/otel`, worker SDK, semconv 1.43 `ATTR_*` naming, trace-connected logs, Node event-loop metrics, sampling strategies, Pino bridge, WS envelope): ver `references/opentelemetry-nextjs.md`.

Quick facts:
- Next.js 16 trae **instrumentation hook** built-in (`instrumentation.ts` en root con `register()`)
- `@vercel/otel` envuelve el setup (Node + Edge auto-detect) — abstrae la verbosidad de OTel raw
- **`@opentelemetry/semantic-conventions` v1.43** usa naming `ATTR_*` (post-1.26). El antiguo `SEMATTRS_*` esta deprecated. Especificamente: `ATTR_HTTP_URL` → `ATTR_URL_FULL`, `ATTR_HTTP_METHOD` → `ATTR_HTTP_REQUEST_METHOD`. La version 1.43 mantiene `ATTR_*` estable sin cambios de naming.
- Importar **solo** desde el entry point estable. `@opentelemetry/semantic-conventions/incubating` puede romper en minor releases
- Trace-connected logs: inyectar `trace_id` y `span_id` del span activo en cada log line — permite correlacionar logs cross-service
- Sentry acepta exportar OTLP, asi que OTel + Sentry coexisten sin doble instrumentacion
- **Sampling CryptoDuels**: prod `tracesSampleRate: 0.1` (10%), dev `1.0` (100%), errors siempre 100% — head-based es suficiente para MVP (ver referencia para tail-based cuando el volumen crezca)
- **WS trace propagation**: embed `traceparent` como campo en el envelope de cada mensaje WS (WebSocket no tiene headers por mensaje). Cross-ref `message-protocol-design` para schema del envelope.

### Next.js OTel export via `@vercel/otel` (Jun 2026 blog)

Next.js 16 ya crea traces para tus requests. Con `@vercel/otel` + variables de entorno, se exportan a cualquier backend OTLP compatible. [fuente: https://blog.sentry.io/nextjs-export-traces-opentelemetry/]

- Setup: `npm install @vercel/otel`, luego configurar `otel_exporter_otlp_endpoint` + `otel_service_name`
- No requiere configuracion compleja — 2 env vars + package install
- Exporta tanto HTTP traces como DB queries si estan instrumentados
- **Relevante para CryptoDuels**: complementar `@sentry/nextjs` con `@vercel/otel` para exportar traces a Sentry OTLP endpoint, o a otro backend (Jaeger, Honeycomb, etc.)

### MongoDB Query Tracing con Sentry OTLP (Jul 2026 blog)

MongoDB query tracing con Sentry + OTLP. [fuente: https://blog.sentry.io/mongodb-query-tracing-dotnet-sentry/]

- Patrón: instrumentar DB queries via OTel instrumentation, correlacionar con errors y replays en Sentry
- Full correlation: cada query traceable desde el error hasta el replay de la sesion del usuario
- **Relevante para CryptoDuels**: si se usa MongoDB (o cualquier DB) en el worker o infra, este pattern aplica
- Los traces de DB aparecen automaticamente en el trace view de Sentry, correlacionados con errors

### MongoDB query tracing pattern (generico)

Para cualquier DB en el worker (ioredis, PostgreSQL, etc.), el pattern es exactamente el mismo que MongoDB query tracing arriba: instrumentar via OTel instrumentation > correlacionar con errors > full correlation en Sentry trace view.

### Load Testing con k6 (2.2.0 — Aug 2026)

Para verificar SLOs de latencia y error rate antes de deploy, se usa k6. Ver skill `performance-load-testing` para scripts y patrones completos.

**k6 2.2.0** (2026-08-10) trae mejoras críticas para CryptoDuels:
- **Chromium CDP connect**: conectar con Chrome DevTools Protocol para tests mas precisos de rendimiento web
- **Log streaming**: logs en tiempo real durante el load test — sin esperar al final
- **WritableStream API**: escritura eficiente de resultados a disco
- **SharedArray memory fix**: resuelto problema de memory leak en tests de larga duracion

**Scripts de referencia para CryptoDuels** (ver `performance-load-testing` para implementacion completa):
- `load/duel-creation.k6.ts`: simula 50 concurrent users creando duelos (p95 < 500ms)
- `load/vrf-wait.k6.ts`: simula VRF wait de 3-9s — verificar que no se pierden WebSocket connections
- `load/withdraw-flow.k6.ts`: validacion de throughput de withdrawals (>= 99% success rate)

### Metricas criticas CryptoDuels

| Metrica | Metodo | Alert threshold |
|---------|--------|-----------------|
| Deposit rate (USDC/hora) | Counter | Caida > 50% vs p1h anterior |
| Withdraw success rate | Counter + error rate | < 99% en ventana 5m |
| Duel completion rate | Counter | < 98% en ventana 15m |
| VRF callback latency p50/p95/p99 | Histogram | p95 > 15s |
| Operator nonce queue depth | Gauge | > 10 pendientes |
| WS connections activas | Gauge | > 500 (escalar), < 1 (down) |
| Accounting invariant delta | Gauge | != 0 → P0 inmediato |

---

## Checklist de Produccion (Observabilidad)

- [ ] Sentry configurado (ver skill `sentry`)
- [ ] SpeedInsights + Analytics en root layout
- [ ] `/api/health` endpoint con verificacion BD
- [ ] Alertas configuradas en Sentry (error spike, new issue, cron failure)
- [ ] Accounting invariant check running every 5 min in worker
- [ ] `INVARIANT_VIOLATION` Sentry alert configured as P0/fatal
- [ ] Game analytics events emitting (game_selected, queue_joined, duel_resolved)
- [ ] Win rate anomaly detection active (3-sigma threshold, 20+ duel minimum)
- [ ] Wide events emitidos con `trace_id` + `requestId` en TODAS las acciones criticas (deposit/withdraw/duel.resolved/vrf.callback)
- [ ] OpenTelemetry instrumentado en web + worker (si se quiere trace cross-service)
- [ ] Logger inyecta `trace_id`/`span_id` del contexto OTel activo (trace-connected logging)
- [ ] WS message envelope incluye campo `traceparent` (cross-ref `message-protocol-design`)
- [ ] Worker emite `nodejs.eventloop.delay.p99` cada 30s — alerta si > 100ms
- [ ] Sampling configurado: prod 10%, dev 100%, errors 100%

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/alerting-strategy.md` | Estrategia de alertas por severidad (P0-P3), canales, anti-fatigue | Configurar alertas en Sentry |
| `references/custom-performance-metrics.md` | Performance API custom marks/measures, LoAF, sendBeacon, Speed Insights config | Instrumentar timings frontend (VRF wait, WS latency) |
| `references/opentelemetry-nextjs.md` | OTel setup Next.js 16 + worker, semconv 1.43 ATTR_*, trace-connected logs, Node event-loop metrics, sampling head/tail, Pino bridge, WS envelope traceparent | Configurar tracing cross-service, WS propagation, sampling, o migrar de SEMATTRS_* |

## Related Skills

| Necesidad | Skill |
|---|---|
| Logs estructurados (wide events, AsyncLocalStorage, redact) | `logging-best-practices` |
| Performance testing (k6 2.2.0, Lighthouse CI, Chromium CDP) | `performance-load-testing` |
| Core Web Vitals — diagnostico profundo | `core-web-vitals` |
| Deploy seguro con rollback | `deployment-strategies` |
| SLI/SLO framework detallado | `observability-sli-slo` |
| Error handling y fail-fast patterns | `error-handling-patterns` |
| Autenticación SIWE — errores de sesión a monitorear | `siwe-authentication` |
| Operator wallet — monitorear nonce queue y txs | `operator-wallet-management` |
| On-chain events — monitorear VRF callbacks | `on-chain-event-listener` |
| Sentry — error tracking, Session Replay, crons, GDPR | `sentry` |
| Circuit breaker metrics, retry budget tracking | `resilience-patterns` |
| WS message envelope con campo `traceparent` | `message-protocol-design` |
