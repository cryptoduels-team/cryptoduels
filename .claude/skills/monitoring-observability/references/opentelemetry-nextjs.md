# OpenTelemetry para Next.js 16 + Worker

> Cargar cuando se configure OpenTelemetry en Next.js 16 (instrumentation hook), worker Node.js, o se necesite trace-correlation cross-runtime. Para Sentry standalone, ver skill `sentry`.

## Por que OpenTelemetry

OTel es el estandar **vendor-neutral** para emitir telemetria (logs, metrics, traces). Permite cambiar de proveedor (Sentry → Datadog → SigNoz) sin cambiar codigo de instrumentacion.

CryptoDuels lo usa **complementariamente** a Sentry:
- **Sentry**: errores + Session Replay + alertas (UI fina, integraciones)
- **OTel**: traces cross-service (Next.js ↔ Worker ↔ Ronin RPC) con span IDs unificados

## Setup Next.js 16 con `@vercel/otel`

Next.js 16 trae built-in support via instrumentation hook. `@vercel/otel` envuelve la complejidad:

```bash
pnpm add @vercel/otel @opentelemetry/api
```

```typescript
// instrumentation.ts (root del proyecto)
import { registerOTel } from '@vercel/otel'

export function register() {
  registerOTel({ serviceName: 'cryptoduels-web' })
}
```

`@vercel/otel` detecta runtime (Node.js vs Edge) y configura exporters apropiados. Forwards a Sentry si Sentry esta activo (auto-correlation).

## Setup Worker (Node.js 20+)

```bash
pnpm add @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node \
         @opentelemetry/semantic-conventions
```

```typescript
// apps/worker/src/instrumentation.ts — load FIRST en index.ts
import { NodeSDK } from '@opentelemetry/sdk-node'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions'

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: 'cryptoduels-worker',
    [ATTR_SERVICE_VERSION]: process.env.npm_package_version ?? 'dev',
  }),
  traceExporter: new OTLPTraceExporter({ url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT }),
  instrumentations: [getNodeAutoInstrumentations({
    '@opentelemetry/instrumentation-fs': { enabled: false }, // ruido
  })],
})
sdk.start()
```

## Semantic Conventions 1.41 — naming actual

`@opentelemetry/semantic-conventions` v1.41 (npm) tiene **dos entry points**:

| Entry point | Estabilidad | Uso |
|-------------|-------------|-----|
| `@opentelemetry/semantic-conventions` | **Stable** — semver 2.0 | Production code |
| `@opentelemetry/semantic-conventions/incubating` | **Experimental** — breaking en minor | Solo si necesitas conventions nuevas |

### Convencion de nombres `ATTR_*` (no `SEMATTRS_*`)

Pre-1.26: `SEMATTRS_HTTP_URL`. Actual (post-1.26): `ATTR_URL_FULL`.

```typescript
// VIEJO (deprecated, aun funciona en 1.x):
import { SEMATTRS_HTTP_URL } from '@opentelemetry/semantic-conventions'

// NUEVO (correcto):
import { ATTR_URL_FULL, ATTR_HTTP_REQUEST_METHOD } from '@opentelemetry/semantic-conventions'

span.setAttribute(ATTR_URL_FULL, 'https://api.cryptoduels.io/duel/42')
span.setAttribute(ATTR_HTTP_REQUEST_METHOD, 'POST')
```

Deprecaciones notables a tener en cuenta:
- `ATTR_HTTP_URL` → `ATTR_URL_FULL`
- `ATTR_HTTP_METHOD` → `ATTR_HTTP_REQUEST_METHOD`
- `ATTR_NET_PEER_NAME` → `ATTR_SERVER_ADDRESS`

## Trace-connected structured logging

Para que cada log incluya el `trace_id` actual (correlation cross-service), inyectar contexto OTel en el logger:

```typescript
import { trace, context } from '@opentelemetry/api'
import pino from 'pino'

const baseLogger = pino()

export function logger() {
  const span = trace.getSpan(context.active())
  const ctx = span?.spanContext()
  return baseLogger.child({
    trace_id: ctx?.traceId,
    span_id: ctx?.spanId,
  })
}

// Uso:
logger().info({ action: 'duel.resolved', duelId: 42 })
// → { trace_id: "abc...", span_id: "def...", action: "duel.resolved", duelId: 42 }
```

Esto permite query en Grafana/SigNoz: "dame TODOS los logs y spans del trace `abc...`" — visualizando el camino completo de un duelo (web crea → WS → worker → on-chain → callback → notify).

## Node.js runtime metrics (event loop)

Semconv define metricas estandar para event loop lag — utiles para detectar saturation del worker:

| Metric | Que mide | Alert si |
|--------|----------|----------|
| `nodejs.eventloop.delay.p99` | p99 de event loop lag | > 100ms (saturation) |
| `nodejs.eventloop.delay.mean` | Media | > 20ms (sostenido) |
| `nodejs.eventloop.utilization` | Fraccion CPU loop | > 0.9 |
| `nodejs.eventloop.time` | Total tiempo en loop | tendencia |

Implementacion via `perf_hooks.monitorEventLoopDelay()` (no via histogram OTel — Node solo expone snapshots).

```typescript
import { monitorEventLoopDelay } from 'node:perf_hooks'

const h = monitorEventLoopDelay({ resolution: 20 })
h.enable()

setInterval(() => {
  const p99Ms = h.percentile(99) / 1e6 // ns → ms
  Sentry.metrics.distribution('nodejs_eventloop_delay_p99_ms', p99Ms)
  if (p99Ms > 100) logger().warn({ action: 'eventloop.saturation', p99Ms })
  h.reset()
}, 30_000)
```

## Limites de la observabilidad built-in de Vercel

- **No hay end-to-end traces**: solo function-level timings, no se ve el lifecycle completo (middleware → DB → tercero)
- **Platform lock-in**: logs/metrics quedan en Vercel
- **Sin service correlation**: no se puede tracear cross-microservice
- **Sin debug context fino**: no slow query breakdowns, no cache hit/miss

→ Por eso para CryptoDuels (web + worker + Ronin) **OTel es necesario** mas alla de Vercel Analytics.

## Backends compatibles

OTLP (estandar) → cualquiera de:
- **Sentry** (acepta OTLP, integra con su error tracking)
- **SigNoz** (open-source, self-hosted)
- **Datadog**, **New Relic**, **Honeycomb** (commercial)
- **Grafana Tempo** + **Loki** + **Mimir** (self-hosted)

Para MVP de CryptoDuels: **Sentry como exporter OTLP** centraliza todo. Migrar a SigNoz/Grafana cuando volumen lo justifique.
