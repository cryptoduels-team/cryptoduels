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

## OTel JS SDK 2.0 (2025-03 — en producción en 2026)

La migración principal afecta a los paquetes del worker, no a `@vercel/otel` (que gestiona su propia versión internamente):

| Cambio | Detalle |
|--------|---------|
| Versiones estables | `>=2.0.0` (antes `1.x`); inestables `>=0.200.0` (antes `0.x`) |
| Node.js mínimo | 18+ (dropeado 14/16); worker CryptoDuels usa Node 24 ✓ |
| `sdk-logs` env vars | Las variables de entorno ya NO se aplican automáticamente al instanciar `LoggerProvider` directamente — usar siempre `NodeSDK` de `@opentelemetry/sdk-node` |
| `@opentelemetry/api` | Sin breaking changes — código existente compatible |
| `OTEL_METRICS_EXPORTER` | Nuevo valor `"prometheus"` — activa `PrometheusExporter` automáticamente |

### Nuevas features 2.0 relevantes para CryptoDuels

**PrometheusExporter via NodeSDK** (exposición de métricas en `/metrics`):

```typescript
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus'

const sdk = new NodeSDK({
  resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: 'cryptoduels-worker' }),
  metricReader: new PrometheusExporter({ port: 9464 }), // Railway puede scrapearlo
  instrumentations: [getNodeAutoInstrumentations()],
})
```

**ComposableAnnotatingSampler + ComposableRuleBasedSampler** (sampling avanzado post-MVP):

```typescript
// Permite samplear diferente según tipo de span — útil cuando se quiera
// guardar siempre los spans de accounting invariant sin OTel Collector
import { ComposableRuleBasedSampler } from '@opentelemetry/sdk-trace-base'
```

**Logs Bridge API**: `@opentelemetry/api-logs` sigue siendo **alpha** (sin garantía de estabilidad). Para CryptoDuels: mantener Pino → stdout → ingestion Railway/Axiom. No instrumentar vía Logs Bridge en producción hasta que alcance stable en `@opentelemetry/api`.

Referencia: [blog OTel JS SDK 2.0](https://opentelemetry.io/blog/2025/otel-js-sdk-2-0/)

---

## Setup Worker (Node.js 20+ / 24)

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
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  ATTR_SERVICE_INSTANCE_ID,  // nuevo en semconv 1.41 stable
} from '@opentelemetry/semantic-conventions'

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: 'cryptoduels-worker',
    [ATTR_SERVICE_VERSION]: process.env.npm_package_version ?? 'dev',
    [ATTR_SERVICE_INSTANCE_ID]: process.env.RAILWAY_REPLICA_ID ?? 'local',
  }),
  traceExporter: new OTLPTraceExporter({ url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT }),
  instrumentations: [getNodeAutoInstrumentations({
    '@opentelemetry/instrumentation-fs': { enabled: false }, // ruido
  })],
})
sdk.start()
```

### ESM con Node 24 (worker CryptoDuels)

El worker usa ESM. Node 24 soporta `module.register()` sin necesitar `--experimental-loader`:

```typescript
// apps/worker/src/otel-esm-hook.mts — ejecutar ANTES del entry point
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'

// Registra el hook OTel para que la auto-instrumentacion pueda parchear imports ESM
register('@opentelemetry/instrumentation/hook.mjs', pathToFileURL('./'))
```

```jsonc
// package.json — scripts
{
  "start": "node --import ./src/otel-esm-hook.mts --import ./src/instrumentation.ts src/index.ts"
}
```

Alternativa (`--experimental-loader`, compatible con todos los Node >= 18):

```bash
NODE_OPTIONS="--experimental-loader=@opentelemetry/instrumentation/hook.mjs" node src/index.ts
```

> Gotcha: `--import` solo carga el archivo, pero **no registra el loader ESM**. Para auto-instrumentacion correcta en ESM se necesita el hook además del `--import`. Si el worker usa CJS (compilado por tsc), este paso no es necesario.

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

Nuevos exports **stable** en v1.41 (no estaban en versiones anteriores):
- `ATTR_SERVICE_INSTANCE_ID` → `service.instance.id` (útil en Railway para identificar replica)
- `ATTR_SERVICE_NAMESPACE` → `service.namespace` (útil para separar prod/staging en dashboards)

**Migración gradual**: la mayoría de SDKs siguen emitiendo atributos HTTP legacy por defecto. Para activar semconv stable HTTP:

```bash
# Sólo stable HTTP:
OTEL_SEMCONV_STABILITY_OPT_IN=http

# Dual-emit (legacy + stable) para migración gradual:
OTEL_SEMCONV_STABILITY_OPT_IN=http/dup
```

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

## Pino + OTel Bridge (trace-correlation automatica)

Dos opciones para inyectar `trace_id`/`span_id` en cada log Pino:

### Opcion A: `@opentelemetry/instrumentation-pino` (recomendada — main thread)

```bash
pnpm add @opentelemetry/instrumentation-pino
```

```typescript
// instrumentation.ts — agregar al array de instrumentations
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino'

const sdk = new NodeSDK({
  // ...
  instrumentations: [
    getNodeAutoInstrumentations({ '@opentelemetry/instrumentation-fs': { enabled: false } }),
    new PinoInstrumentation(),  // inyecta trace_id + span_id automaticamente en cada log
  ],
})
```

Con esto, cada `logger.info(...)` emitido dentro de un span activo incluye automaticamente `trace_id`, `span_id` y `trace_flags` — sin cambiar ningun sitio de llamada.

### Opcion B: child logger manual (compatible si no se usa OTel SDK)

```typescript
// Ver SKILL.md seccion trace-connected logging — patron basico con trace.getSpan()
```

Ambas opciones son compatibles con el patron de wide events: el `trace_id` llega como un campo mas del evento amplio.

---

## Sampling Strategy

### Head-based (MVP — recomendado para CryptoDuels)

Decision de sampling al inicio de la request/trace. Simple, sin infraestructura extra, determinista por `traceId`:

```typescript
// En NodeSDK (worker) o registerOTel (web):
tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
// Errors: Sentry captura 100% independientemente del OTel sample rate
```

Limitacion: no puedes "guardar siempre los errores" a nivel OTel puro sin tail sampling. Solucion CryptoDuels: Sentry cubre 100% de errores; OTel head-based cubre el 10% de traces normales.

### Tail-based (post-MVP — requiere OTel Collector)

Decision de sampling DESPUES de que toda la traza esta disponible — permite guardar siempre errores y trazas lentas:

```yaml
# otel-collector-config.yaml (si se usa OTel Collector)
processors:
  tail_sampling:
    decision_wait: 10s
    policies:
      - name: errors-policy
        type: status_code
        status_code: { status_codes: [ERROR] }
      - name: slow-traces
        type: latency
        latency: { threshold_ms: 5000 }
      - name: probabilistic-rest
        type: probabilistic
        probabilistic: { sampling_percentage: 10 }
```

Para CryptoDuels MVP: head-based (10% prod) es suficiente. Escalar a tail-based si se necesita 100% de errores sin depender de Sentry.

---

## WS Trace Context Propagation

WebSocket no tiene headers por mensaje (solo en el handshake inicial HTTP). Para propagar `trace_id` entre web y worker por mensajes WS, embeber el contexto W3C en el envelope del mensaje:

```typescript
// Formato del envelope (cross-ref message-protocol-design)
interface WSMessage<T> {
  type: string
  payload: T
  traceparent?: string   // "00-{traceId}-{spanId}-01" — W3C Trace Context
  tracestate?: string    // vendor-specific, opcional
  requestId: string      // correlacion de session (siempre presente)
}

// Worker — extraer contexto al recibir mensaje
import { propagation, context } from '@opentelemetry/api'

function handleWSMessage(raw: WSMessage<unknown>) {
  const carrier = { traceparent: raw.traceparent, tracestate: raw.tracestate }
  const ctx = propagation.extract(context.active(), carrier)
  context.with(ctx, () => {
    // Todo lo que se ejecute aqui tiene el trace_id del cliente
    processMessage(raw)
  })
}

// Web — inyectar contexto al enviar mensaje
import { propagation, context } from '@opentelemetry/api'

function sendWSMessage<T>(ws: WebSocket, type: string, payload: T, requestId: string) {
  const carrier: Record<string, string> = {}
  propagation.inject(context.active(), carrier)
  ws.send(JSON.stringify({ type, payload, requestId, ...carrier }))
}
```

Overhead: ~80 bytes por mensaje (55 bytes `traceparent` + 25 bytes `tracestate`). Para juegos con mensajes frecuentes (> 10/s por cliente), omitir `traceparent` en updates de estado y solo incluirlo en acciones de negocio (join queue, resolve duel, etc.).

---

## Backends compatibles

OTLP (estandar) → cualquiera de:
- **Sentry** (acepta OTLP, integra con su error tracking) — MVP
- **Axiom** (free tier generoso: 500GB/mes — recomendado si se quiere vendor-agnostic barato)
- **Honeycomb** (free tier: 20M events/mes — ideal para wide events + tail sampling)
- **SigNoz** (open-source, self-hosted)
- **Datadog**, **New Relic** (commercial, caros)
- **Grafana Tempo** + **Loki** + **Mimir** (self-hosted)

Para MVP de CryptoDuels: **Sentry como exporter OTLP** centraliza todo. Si se quiere vendor-agnostic desde el inicio: **Axiom** (precio) o **Honeycomb** (wide events nativos) con tiers gratuitos generosos.
