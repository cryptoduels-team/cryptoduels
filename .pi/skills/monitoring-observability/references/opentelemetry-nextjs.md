# OpenTelemetry para Next.js 16 + Worker

> Cargar cuando se configure OpenTelemetry en Next.js 16 (instrumentation hook), worker Node.js, o se necesite trace-correlation cross-runtime.

## Por que OpenTelemetry

OTel es el estandar **vendor-neutral** para emitir telemetria (logs, metrics, traces). Permite cambiar de backend (Datadog → Axiom → SigNoz) sin cambiar codigo de instrumentacion.

## Setup Next.js 16 con `@vercel/otel`

Next.js 16 trae built-in support via instrumentation hook. `@vercel/otel` envuelve la complejidad.

> **Estado en el repo (2026-11-18)**: `apps/web` **no** instala `@vercel/otel` ni tiene `instrumentation.ts`. Latest upstream: **2.3.0**, sin dependencias de runtime y con peers `@opentelemetry/api >=1.9.0 <2.0.0`, `api-logs/sdk-logs >=0.200.0 <0.300.0`, `resources/sdk-metrics/sdk-trace-base >=2.0.0 <3.0.0` ([package.json](https://unpkg.com/@vercel/otel@2.3.0/package.json)). El worker pinnea `api` 1.10.0, asi que el peer se cumple si algun dia se comparte. El snippet siguiente es la guia de instalacion, no codigo existente.

```bash
pnpm --filter web add @vercel/otel @opentelemetry/api
```

```typescript
// instrumentation.ts (root del proyecto)
import { registerOTel } from '@vercel/otel'

export function register() {
  registerOTel({ serviceName: 'cryptoduels-web' })
}
```

`@vercel/otel` detecta runtime (Node.js vs Edge) y configura exporters apropiados.

## Setup Worker (Node 24) — patron real del repo

El worker **ya esta instrumentado**: `apps/worker/src/infra/otel.ts` arranca `NodeSDK` (traces + metrics), `apps/worker/src/otel-bootstrap.ts` es el preload, y ambos se cargan con `node --import ./dist/otel-bootstrap.js dist/index.js` (script `start`).

```jsonc
// apps/worker/package.json — el --import va ANTES del proceso
"start": "node --import ./dist/otel-bootstrap.js dist/index.js",
"dev": "tsx --import ./src/otel-bootstrap.ts watch src/index.ts"
```

Por que un entry point aparte y no un import arriba de `index.ts`: la instrumentacion parchea los hooks de carga de Node, asi que tiene que estar instalada **antes** de que `undici`/`http` (y por tanto viem) se importen. Un import dentro de `index.ts` llega cuando el grafo de modulos ya se resolvio y no mide nada.

**Politica de fallo: fail-open.** Si la telemetria no arranca, el worker arranca igual — un proceso que liquida fondos no se cae porque su observador no puede conectar. `describeMisconfiguration()` reporta la variable mal formada y desactiva solo esa senal.

Packages pinneados hoy: `@opentelemetry/sdk-node` 0.223.0, `exporter-trace-otlp-proto` 0.223.0, `exporter-metrics-otlp-proto` 0.223.0, `instrumentation-http` 0.223.0, `sdk-metrics` 2.12.0, `api` 1.10.0, `pino-opentelemetry-transport` ^4.0.2. OTel JS core va por **3.1.1** (2026-11-09, [release](https://api.github.com/repos/open-telemetry/opentelemetry-js/releases/latest)); los paquetes `sdk-node`/exporters siguen su propia linea 0.22x — no alinear versiones a ojo entre ambos esquemas.

> **Advisories nov-2026 — el repo pinnea versiones por debajo del parche** ([advisories](https://github.com/open-telemetry/opentelemetry-js/security/advisories), [releases](https://github.com/open-telemetry/opentelemetry-js/releases)):
>
> | GHSA | Severidad | Afecta | Fijado en | Versión del repo |
> |------|-----------|--------|-----------|------------------|
> | GHSA-qrww-3xmv-qhgm (9-nov) | High | untrusted search path en el detector host de `resources` | **2.12.1** / 3.1.1 | `sdk-metrics` 2.12.0 → bump a **2.12.1** |
> | GHSA-qmwq-c476-x7q2 (12-nov) | Moderate | `instrumentation-fetch`/`xhr` exportan credenciales en `url.full` | **0.223.2** / 0.301.2 | linea 0.223.0 → parche **0.223.2** |
> | GHSA-3v2p-hm54-8qcq (9-nov) | Moderate | info sensible en logs de `instrumentation-http` | ver advisory | `instrumentation-http` 0.223.0 (directamente afectado) |
>
> Acción mínima: sube los 4 paquetes 0.223.0 a **0.223.2** y `sdk-metrics` a **2.12.1** — el worker no instrumenta fetch/XHR de clientes, pero `instrumentation-http` está en el camino caliente (viem → RPC) y es el paquete nombrado en el GHSA-3v2p.

> **Breaking de la linea 3.x** (migration guide [doc/3.x/migration-guide.md](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/3.x/migration-guide.md)): `envDetector` deprecado → `resourceAttributesEnvDetector` + `serviceNameEnvDetector`; peer dep mínima `@opentelemetry/api` **1.10.0** (el worker ya pinnea 1.10.0). La linea stable 2.x se soporta **un año desde la release de 3.0.0 (2026-11-05, [blog](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/))** — el repo vive en 0.223/2.12 con fecha de caducidad conocida (≈nov-2027), no infinita. No aplica hoy — la migration es lo que hay que resolver si algún día se migra a core 3.x.
>
> **pino**: latest 10.4.0 ([registry](https://registry.npmjs.org/pino/latest)), compatible con el pin `^10.4.0` del worker — sin acción.

## Semantic Conventions 1.45.0 — naming actual

`@opentelemetry/semantic-conventions` **1.45.0** (2026-11-02) tiene **dos entry points**:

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

### Breaking changes de 1.45.0 que tocan a este repo

Fuente: [release v1.45.0](https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0) (2026-11-02). Si algun dia se instrumenta el RPC interno del worker (o el keeper habla gRPC), estas son las que rompen dashboards:

| Antes | Despues |
|---|---|
| `rpc.request.metadata.<key>` | `rpc.request.header.<key>` |
| `rpc.response.metadata.<key>` | `rpc.response.header.<key>` **o** `rpc.response.trailer.<key>` (segun si va antes o despues del payload) |
| `db.client.connection.max` | `db.client.connection.limit` |
| `faas.invocation_id` | `faas.invocation.id` |
| `faas.time` | `faas.invocation.start_time` |

Entidades eliminadas (`android`, `aws.ecs`, `gcp.gce`, `gcp.cloud_run`, `cloudfoundry.system` partida): irrelevantes para CryptoDuels — worker en Railway, sin FaaS ni cloud entities. Los spans RPC y las metricas de duracion de llamada pasaron a **stable** en esta version.

El worker **no instala** `@opentelemetry/semantic-conventions` hoy: escribe atributos como strings propios (`action`, `op`, `op.outcome`). Estos nombres reservados solo aplican si se adopta el paquete — no inventes `ATTR_*` sin tenerlo instalado.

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
  // Emit via metrics interface or structured log wide event
  logger().info({ action: 'eventloop.delay.p99', p99Ms })
  if (p99Ms > 100) logger().warn({ action: 'eventloop.saturation', p99Ms })
  h.reset()
}, 30_000)
```

## Limites de la observabilidad built-in de Vercel

- **No hay end-to-end traces**: solo function-level timings, no se ve el lifecycle completo (middleware -> worker -> Ronin)
- **Sin service correlation**: el worker no corre en Vercel, asi que su latencia no aparece en ningun panel de Vercel
- **Sin debug context fino**: no slow query breakdowns, no cache hit/miss
- **El tab Monitoring ya no existe** (Pro: fin de noviembre 2025; Enterprise conserva la version deprecada). Lo que queda es Observability Query + Notebooks — https://vercel.com/docs/query/monitoring/

→ Por eso para CryptoDuels (web + worker + Ronin) **OTel en el worker es la pieza que da la traza real**; Vercel Speed Insights/Analytics solo describen el navegador.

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
// Errors: 100% coverage from structured logs regardless of OTel sample rate
```

Limitacion: no puedes "guardar siempre los errores" a nivel OTel puro sin tail sampling. Para error coverage 100% en MVP: confiar en logs estructurados (Pino wide events) que registran todo. Tail sampling puede agregarse post-MVP si se necesita.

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

Para CryptoDuels MVP: head-based (10% prod) es suficiente. Escalar a tail-based post-MVP si se necesita.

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
- **Axiom** — el elegido en el repo: datasets separados para logs, trazas y metricas, verificado contra la doc oficial el 2026-11-11 (`https://axiom.co/docs/send-data/opentelemetry`). Ojo: metrics usa la cabecera `x-axiom-metrics-dataset`, **no** `x-axiom-dataset`. Ver `docs/runbooks/performance-measurement.md`
- **Honeycomb** (free tier: 20M events/mes — encaja con wide events + tail sampling)
- **SigNoz** (open-source, self-hosted)
- **Datadog**, **New Relic** (commercial, caros)
- **Grafana Tempo** + **Loki** + **Mimir** (self-hosted)

Los exporters leen las variables estandar de la spec (`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` > `OTEL_EXPORTER_OTLP_ENDPOINT`), asi que cambiar de backend es cambiar variables de Railway, no codigo.
