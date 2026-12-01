---
name: logging-best-practices
description: Logging best practices focused on wide events (canonical log lines) for powerful debugging and analytics
trigger: "cuando implementes logging, wide events, canonical log lines, o structured logging"
scope: shared
auto_invoke:
  - "implementar structured logging"
  - "disenar canonical log lines"
  - "configurar wide events"
  - "mejorar debugging con logs"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
verified: 2026-12-01
---

> Verificado: 2026-12-01 (pino 10.4.0 = npm `latest`, 0 advisories; OTel JS 3.1.1 stable (9 nov) y experimental 0.223.2 / 0.301.2 (12 nov) — worker pinnea `sdk-node 0.223.0`, sin el fix de redaction de 0.223.2; `sdk-metrics 2.12.0`; pino-pretty 13.2.0; Node 24)

# Logging Best Practices

## Purpose

This skill provides guidelines for implementing effective logging in applications. It focuses on **wide events** (also called canonical log lines) - a pattern where you emit a single, context-rich event per request per service, enabling powerful debugging and analytics.

## When to Apply

Apply these guidelines when:
- Writing or reviewing logging code
- Adding console.log, logger.info, or similar
- Designing logging strategy for new services
- Setting up logging infrastructure

## Core Principles

### 1. Wide Events (CRITICAL)

Emit **one context-rich event per request per service**. Instead of scattering log lines throughout your handler, consolidate everything into a single structured event emitted at request completion.

```typescript
// Next.js API Route — wide event pattern
export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const wideEvent: Record<string, unknown> = {
    method: 'POST',
    path: '/api/duels',
    requestId: request.headers.get('x-request-id') ?? crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };

  try {
    const session = await getSession();
    wideEvent.user = { id: session?.user?.id, address: session?.user?.address };

    const body = await request.json();
    wideEvent.input = { playerId: body.playerId, gameType: body.gameType, tierId: body.tierId };

    const result = await duelService.create(body);
    wideEvent.status_code = 201;
    wideEvent.outcome = 'success';
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    wideEvent.status_code = 500;
    wideEvent.outcome = 'error';
    wideEvent.error = { message: (error as Error).message, type: (error as Error).name };
    throw error;
  } finally {
    wideEvent.duration_ms = Date.now() - startTime;
    logger.info(wideEvent);
  }
}
```

### 2. High Cardinality & Dimensionality (CRITICAL)

Include fields with high cardinality (user IDs, request IDs - millions of unique values) and high dimensionality (many fields per event). This enables querying by specific users and answering questions you haven't anticipated yet.

### 3. Business Context (CRITICAL)

Always include business context: user subscription tier, cart value, feature flags, account age. The goal is to know "a premium customer couldn't complete a $2,499 purchase" not just "checkout failed."

### 4. Environment Characteristics (CRITICAL)

Include environment and deployment info in every event: commit hash, service version, region, instance ID. This enables correlating issues with deployments and identifying region-specific problems.

### 5. Single Logger (HIGH)

Use one logger instance configured at startup and import it everywhere. This ensures consistent formatting and automatic environment context.

### 6. Middleware Pattern (HIGH)

Use middleware to handle wide event infrastructure (timing, status, environment, emission). Handlers should only add business context.

### 7. Structure & Consistency (HIGH)

- Use JSON format consistently
- Maintain consistent field names across services
- Use a minimal, purposeful level set (see CryptoDuels 4-level model below — avoid inventing a 6-level taxonomy)
- Never log unstructured strings

## Anti-Patterns to Avoid

1. **Scattered logs**: Multiple console.log() calls per request
2. **Multiple loggers**: Different logger instances in different files
3. **Missing environment context**: No commit hash or deployment info
4. **Missing business context**: Logging technical details without user/business data
5. **Unstructured strings**: `console.log('something happened')` instead of structured data
6. **Inconsistent schemas**: Different field names across services
7. **Logging hot loops without sampling**: heartbeat ping/pong (every 30s × N clients) floods logs silently — gate behind counter or level filter
8. **Raw WS messages with secrets**: never log full WS message payloads; redact before serialize (signatures, private inputs, authorization headers)

## Guidelines

### Wide Events (`rules/wide-events.md`)
- Emit one wide event per service hop
- Include all relevant context
- Connect events with request ID
- Emit at request completion in finally block

### Context (`rules/context.md`)
- Support high cardinality fields (user_id, request_id)
- Include high dimensionality (many fields)
- Always include business context
- Always include environment characteristics (commit_hash, version, region)

### Structure (`rules/structure.md`)
- Use a single logger throughout the codebase
- Use middleware for consistent wide events
- Use JSON format
- Maintain consistent schema
- Use minimal levels: debug / info / warn / error (see CryptoDuels model)
- Never log unstructured strings

### Common Pitfalls (`rules/pitfalls.md`)
- Avoid multiple log lines per request
- Design for unknown unknowns
- Always propagate request IDs across services

## Next.js / Vercel

### Logger recomendado: Pino

- JSON estructurado en produccion, pretty-print en desarrollo
- Configurar una sola instancia en `src/lib/logger.ts` e importar en toda la app
- **Pino 10.4.0** es la version `latest` en npm (`dist-tags`) y la que pinnea `apps/worker` (`^10.4.0`). El paquete **no declara `engines`**: la unica restriccion publicada es la del release [v10.0.0](https://github.com/pinojs/pino/releases/tag/v10.0.0).
- **Breaking change de v10.0.0: solo se elimina el soporte de Node 18** (textual del release). Los demas movimientos son bumps de dependencia dentro de la misma API: `pino-std-serializers ^7` y `thread-stream ^4` (verificables en el `package.json` de 10.4.0), no roturas que obliguen a migrar codigo propio.
- **`timestamp` NO es ISO por defecto**: el default de pino sigue siendo epoch en milisegundos — `pino.stdTimeFunctions.epochTime` esta documentado como *Default*; ISO 8601 requiere `timestamp: pino.stdTimeFunctions.isoTime`. El worker no pasa `timestamp` al `pino()`, asi que la clave `time` sale numerica.
  - Impacto CryptoDuels: el contrato de fund-move (`timestamp` ISO 8601 de AGENTS.md) lo cumple el campo del wide event, no la clave `time`. Consecuencia practica: los filtros de rango sobre `time` en Railway son numericos; los de `timestamp` son strings ISO. Elegir uno por query, no mezclarlos.
  - Coste: cada linea paga su propio formateo; los bindings de un child se serializan **una sola vez** al crearlo. Por eso el contexto de entorno va en `child()` (como hace `logAt`) y no en cada llamada.
- **v10.1.0**: `redact` se extrajo a `@pinojs/redact` ([#2321](https://github.com/pinojs/pino/releases/tag/v10.1.0)). En 10.4.0 es dependencia dura (`@pinojs/redact ^0.4.0`), o sea la opcion `redact` del logger pasa por ese paquete **aunque el worker no lo importe nunca**. Sin migracion: `redact.paths` sigue siendo la API publica y la capa `redactDeep()` no cambia.
- **v10.1.1 / v10.2.0**: mejora de perf de `JSON.stringify` (solo Node 25+, no aplica a Node 24) y fix de memory leak con preload `--import` + transports (aplica si el OTLP transport se mueve a `--import`; hoy se instancia con `pino.transport`). Fuente: [releases](https://github.com/pinojs/pino/releases).
- **v10.4.0** (la version que pinnea `apps/worker` via `^10.4.0`) trae dos cambios directamente ligados a loguear datos sin validar de cadena: fix para loguear objetos con una clave own `proto` en vez de crashing ([#2457](https://github.com/pinojs/pino/releases/tag/v10.4.0)) y aviso en la doc **contra claves top-level no confiables** ([#2450](https://github.com/pinojs/pino/releases/tag/v10.4.0)). Impacto CryptoDuels: un evento WS o payload on-chain con un campo `__proto__` ya no rompe la serializacion (el worker esta sobre el fix); pero es defensa en profundidad, no sustituto de proyectar solo los campos conocidos antes de loguear — las claves top-level ajenas al schema siguen entrando al record tal cual, y `redact.paths` no las cubre si no estan en la lista.
- **Advisories**: cero advisories publicados en el repo de pino ([security advisories](https://github.com/pinojs/pino/security/advisories)). Cuando aparezca el primero entra por `pnpm audit` / `vulnerability-scanner`, no por esta skill.
- **pino-pretty 13.2.0** (devDependency del worker): pretty-print para desarrollo local. Nunca en el path de produccion — Railway parsea JSON, y pretty-print rompe el parseo.
- Referencias:
  - Pino npm latest: `https://registry.npmjs.org/-/package/pino/dist-tags`
  - Pino API docs (fuente primaria, Markdown del repo): `https://raw.githubusercontent.com/pinojs/pino/main/docs/api.md`
  - Pino docs: `https://getpino.io`

### Opciones de pino que cambian el diseno de un wide event

Tres semantica verificadas en la API oficial que afectan directamente al worker:

1. **Multi-target limita `formatters.level`.** El worker usa `pino.multistream([stdout, otlpStream])` cuando hay OTLP configurado, y eso es *multi-target*. En ese modo el record debe conservar un `level` **numerico** para el routing por target: `formatters.level` no puede reemplazarlo por un string ni renombrarlo. La personalizacion de `timestamp` si sigue funcionando. Si algun dia se quiere `level` como string legible, hay que apagar el segundo target.
2. **`depthLimit` (5) y `edgeLimit` (100) no son limites de tamano.** Pino usa el fallback serializer —y por lo tanto esos limites— **solo despues de que `JSON.stringify` lanza**. Un grafo sin ciclos con referencias repetidas se serializa entero, sin aplicar ninguno de los dos. Corolario para CryptoDuels: un wide event que meta un payload WS grande se emite completo; el limite lo pone la proyeccion de campos en el callsite, no pino.
3. **`mixin` muta el objeto que devuelve** (por performance; se controla con `mixinMergeStrategy`). Para metadata estatica la doc recomienda child logger. El worker no usa `mixin`: usa `child()` por llamada, que es el camino barato (bindings serializados una vez).

Fuente: [pino docs/api.md](https://raw.githubusercontent.com/pinojs/pino/main/docs/api.md)

### Vercel Observability

- Logs en Vercel tienen retencion de 1 hora — necesita log drain para long-term (Datadog, Axiom, Logtail)
- Configurar drain via Vercel Dashboard > Project > Settings > Log Drains

### OpenTelemetry

- Next.js tiene soporte built-in para OpenTelemetry via `@vercel/otel`
- Configurar en `instrumentation.ts` (archivo de convencion Next.js)
- **Estado real en CryptoDuels**: `apps/web` no tiene SDK OTel (ni `@vercel/otel` ni `@opentelemetry/*` en su `package.json`). `apps/worker` **si pinnea el SDK explicitamente**: `@opentelemetry/api 1.10.0` (= `latest`), `@opentelemetry/sdk-node 0.223.0`, `@opentelemetry/sdk-metrics 2.12.0`, exporters `0.223.0` (trace/metrics OTLP-proto, instrumentation-http) y `pino-opentelemetry-transport ^4.0.2`. Salvo `api`, esos pines estan en la **linea anterior** (`latest-2` en npm): `sdk-node` ya va por `0.301.x` y `sdk-metrics` por `3.1.1`. Los breaking changes de OTel v3 de abajo aplican a un pin nuestro, no a una dependencia transitiva — la migracion es opt-in, pero un bump sin rango fijo la cruza.
- **Estado del pin — `sdk-node 0.223.0` exacto**: la linea experimental `0.223.x` publico dos patches posteriores, **0.223.1 y 0.223.2** (9 y 12 nov 2026). **0.223.2 redacta credenciales y query params sensibles en `url.full` en `instrumentation-fetch` / `instrumentation-xml-http-request`** ([experimental/v0.223.2](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.223.2)) — un fix de seguridad de datos en spans. Como el worker pinnea exactamente `0.223.0`, el fix **no esta activo**: si una llamada RPC HTTP del viem client aparece como span con `url.full`, un query param confidencial podria filtrarse a la traza. Esto se documenta como estado del pin, no como recomendacion: el bump a `>= 0.223.2` es un cambio de version propio (con tests del worker), no parte de esta skill. Sin bump, la mitigacion sigue siendo no meter credenciales en query strings de las URLs que traza el worker (los endpoints RPC de Ronin no llevan tokens en query — los van en headers). La linea experimental nueva **0.301.2** (12 nov) **hereda el mismo fix de redaction** de 0.223.2 y anade lazy-load de `@grpc/grpc-js` ([experimental/v0.301.2](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.301.2)): si algun dia el bump es a `0.301.x` en vez de `>= 0.223.2`, el fix va junto y ademas cruza las breaking de v0.301.0 (abajo).
- Proporciona traceId/spanId automaticos para correlacion de requests
- Combinar con wide events: incluir `traceId` en cada wide event para unir logs con traces
- **OTel JS v3.0.0** (2026-10-20): breaking changes — ver migracion abajo
- **OTel JS v3.1.1** (2026-11-09) latest stable; semconv v1.45.0
- Source: [OTel JS v3.1.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.1.0) · [semconv v1.45.0](https://github.com/open-telemetry/opentelemetry-js/releases/tag/semconv/v1.45.0)

#### Migracion OTel JS v3.0.0 (breaking)

OTel JS v3.0.0 rompio compatibilidad con v2.x:

| Cambio v3.0.0 | Impacto CryptoDuels | Accion |
|---|---|---|
| `sdk-trace-node`, `sdk-trace-base` y `sdk-trace-web` eliminados; todos pasan a `@opentelemetry/sdk-trace` | Ningun archivo del repo los importa, pero `sdk-node@0.223.x` **depende** de `sdk-trace-node@2.12.x`; `sdk-node@0.301.2` ya depende de `sdk-trace@3.1.1` | Subir `sdk-node` (0.223.x → 0.301.x) y `sdk-metrics` (2.12.x → 3.1.1) junto con los exporters a la misma linea, y correr los tests del worker |
| Subpath exports `./platform` y `./platform/browser` removidos | Deep imports del SDK dejan de resolver | Importar solo desde el root del paquete, nunca `.../build/...` ni `.../platform` |
| OpenTracing shim y exporter/propagator Jaeger removidos | CryptoDuels no los usa (exporters: OTLP-proto) | Nada que hacer |
| `TracerProviderOptions.forceFlushTimeoutMillis` removido | Solo aplica si se construye el `TracerProvider` a mano | El worker usa `sdk-node`; no construye providers propios |
| `tsc → tsdown` en el build de los paquetes | Los nombres de archivo internos del SDK cambian | Misma regla: import publico |

Requisito de runtime: `sdk-node@0.301.2` y `sdk-metrics@3.1.1` declaran `engines.node >= 22.15.0` (la linea `sdk-node 0.223.x` declara `^18.19 || >=20.6`). CryptoDuels corre Node 24, ✅.

Evidencia: [v3.0.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.0.0) · `dist-tags` de [sdk-node](https://registry.npmjs.org/-/package/@opentelemetry/sdk-node/dist-tags) y [sdk-metrics](https://registry.npmjs.org/-/package/@opentelemetry/sdk-metrics/dist-tags).

Source: [OTel JS v3.0.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.0.0)

#### OTel JS v3.1.0 (stable) — deprecations

- `envDetector` **deprecated** en favor de `resourceAttributesEnvDetector` + `serviceNameEnvDetector`; `serviceInstanceIdDetector` pasa a stable. Solo afecta si se compone el SDK a mano con detectors — hoy no aplica al worker.

Source: [OTel JS v3.1.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.1.0)

#### OTel JS experimental v0.301.0 (linea `sdk-node 0.301.x`) — breaking y deprecations

La deprecation de `startNodeSDK` vive en la tag **v0.301.0 experimental**, no en v3.1.0 stable:

- `startNodeSDK()` → `startNodeSdk()` (camelCase, lower-case 'k'): deprecated, se rompe sin polyfill
- `@opentelemetry/configuration`: **ya NO soporta config-from-env vars** — solo archivo declarativo
- `createConfigFactory()` → `parseConfigFile()` (breaking)
- Env vars `OTEL_SPAN_ATTRIBUTE_PER_EVENT_COUNT_LIMIT` / `OTEL_SPAN_ATTRIBUTE_PER_LINK_COUNT_LIMIT` **deprecated** (nombres spec-compliant: `OTEL_ATTRIBUTE_LIMIT_PER_EVENT` / `OTEL_ATTRIBUTE_LIMIT_PER_LINK`)
- No impacta a CryptoDuels hoy: no configuramos el SDK OTel a mano en el worker (los logs OTel salen de `pino-opentelemetry-transport`). Cruza solo si se bumpa `sdk-node` a `0.301.x` o se inicializa el SDK explicitamente.

Source: [OTel JS experimental v0.301.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.301.0)

#### Semantic Conventions (`@opentelemetry/semantic-conventions`)

- **Estilo nuevo `ATTR_*`** (estable, semver-compatible): `ATTR_HTTP_ROUTE`, `ATTR_SERVICE_NAME`, `ATTR_USER_ID`. El estilo viejo `SEMRESATTRS_*` / `SEMATTRS_*` esta deprecated desde v1.26.0
- **HTTP semconv v1.45.0 sigue en estado "Mixed" (no stable)**: las instrumentaciones existentes **no deben cambiar la version de semconv que emiten por defecto**; el opt-in solo aplica a codigo nuevo ([semconv HTTP](https://opentelemetry.io/docs/specs/semconv/http/))
- Importar conventions experimentales solo desde `/incubating` (no semver) — no usar en wide events de produccion sin aceptar churn
- Opt-in a stable HTTP semconv via env var: `OTEL_SEMCONV_STABILITY_OPT_IN=http` (o `http/dup` para migracion gradual)
- Logs OTel: el data model envuelve cada log con typed attributes (`duration` numero, no string) — esto acelera percentiles y range queries downstream
- Correlacion automatica: cuando hay span context activo, OTel inyecta `trace_id`, `span_id`, `trace_flags` en el log record

### Correlacion de Requests

En Next.js no hay middleware con request context nativo. Opciones:
- Usar `x-request-id` header (generado en proxy.ts o por Vercel)
- Pasar `requestId` como parametro a traves de la cadena de llamadas
- Usar `AsyncLocalStorage` para propagacion implicita (preferido en 2026)

## Node.js Worker (CryptoDuels backend)

### Stack actual (pino — implementado)

El worker usa **pino** (`apps/worker/src/logger.ts`) como logger principal:
- **pino v10.x** configurado con `redact.paths` (la implementacion la aporta `@pinojs/redact` desde v10.1.0; lo importa pino, no el worker) + función `redactDeep()` boundary layer (dual-layer redaction)
- Salida dual: **stdout** (12-factor, Railway parsea JSON) + opcional **file tee** vía `WORKER_LOG_FILE` env (path containment + probe write)
- **WideEvent** class (builder pattern `new WideEvent('fund:deposit').add(...).info()`) — garantiza una sola línea por operacion
- **Child loggers** por operacion: `baseLogger.child({ ...envCtx, action })` donde `envCtx` viene de `@cryptoduels/shared/lib/env-context` (`version`, `commit`, `region`, `instance`)
- **AsyncLocalStorage** para `connectionId`/`playerId`/`traceId` — overhead <2% en Node.js 22+ (V8 async context slot, O(1) lookup)
- **OTel SDK** pineado en `apps/worker/package.json` (no transitivo) para correlacion logs↔traces; inyectar `trace_id`/`span_id` en cada wide event
- **LogLevel** type export: `'info' | 'warn' | 'error' | 'debug' | 'off'`
- Public API: `logger.info/warn/error/debug(action, details?)` — `redactDeep()` se aplica en la frontera del logger

```typescript
// apps/worker/src/logger.ts — public API
declare const logger: {
  info: (action: string, details?: Record<string, unknown>) => void;
  warn: (action: string, details?: Record<string, unknown>) => void;
  error: (action: string, details?: Record<string, unknown>) => void;
  debug: (action: string, details?: Record<string, unknown>) => void;
};

// WideEvent builder
const e = new WideEvent('fund:deposit')
  .add('playerId', addr)
  .add('amount', amount)
  .add('txHash', hash)
  .info();  // single-line log, dual-layer redact applied
```

**Security hardening (engram #1707):** `WORKER_LOG_FILE` validacion de path containment (solo `process.cwd()` o `os.tmpdir()`), probe write al boot, y silent-failure guard. Redaccion en dos capas: pino `redact.paths` (exact path match, ~30 paths: `siweNonce`, `token`, `apiKey`, `privateKey`, `signature`, etc.) + `redactDeep()` boundary (substring matching para compound keys: `playerSignature`, `wsSignature`, etc.).

### Niveles CryptoDuels (4-level model)

La distincion genérica entre 6+ niveles añade confusion. CryptoDuels usa exactamente 4:

| Nivel | Cuando | Ejemplos |
|-------|--------|---------|
| `error` | Potencial pérdida de fondos o estado corrupto. **Alerta inmediata.** | VRF callback fallido, nonce agotado, tx revertida, shutdown watchdog |
| `warn`  | Degradación recuperable, circuit breaker abierto, estado inesperado | Nonce stale retry, decode fallido, reconexión WS a RPC fallida |
| `info`  | Transiciones de estado de duels, operaciones que mueven fondos (wide event obligatorio) | deposit, withdraw, duel_create, duel_resolve, operator_tx |
| `debug` | Flujo de mensajes WS, eventos internos del event bus (filtrable en prod via `LOG_LEVEL`) | WS message flow, checkpoint update, bus:no_listeners |

> **Regla**: nunca bajar un error real a `warn` para silenciar alertas. Nunca subir un debug event a `info` para "verlo en prod" — usar `LOG_LEVEL=debug` en staging.

### WS connection context con AsyncLocalStorage

A diferencia de HTTP (request-scoped), el contexto en el worker es **connection-scoped**: el store vive mientras dura la conexión WebSocket.

```typescript
// apps/worker/src/lib/log-context.ts
import { AsyncLocalStorage } from 'node:async_hooks';

export type WsLogContext = {
  connectionId: string;   // generado en upgrade, identifica la conexión
  playerId?: string;      // disponible tras autenticación SIWE
  traceId?: string;       // W3C traceparent si viene en headers
};

export const wsLogContext = new AsyncLocalStorage<WsLogContext>();

// Llamar en el handler de upgrade/open de cada conexión WS:
export function withWsContext<T>(ctx: WsLogContext, fn: () => T): T {
  return wsLogContext.run(ctx, fn);
}

// Logger helper que inyecta contexto automáticamente
export function log(
  level: 'info' | 'warn' | 'error' | 'debug',
  action: string,
  details?: Record<string, unknown>,
): void {
  const ctx = wsLogContext.getStore();
  logger[level](action, { ...ctx, ...details });
}
```

**Por qué connection-scoped y no message-scoped:**
- El `playerId` se resuelve una sola vez en SIWE auth — no en cada mensaje
- El `connectionId` correlaciona todos los eventos de un jugador en esa sesión
- `await` dentro del handler de mensaje hereda el store automáticamente

### Heartbeat sampling (ping/pong)

**No loguear** ping/pong heartbeat (cada 30s × N clientes = ruido constante). El heartbeat es infraestructura, no evento de negocio.

```typescript
// Solo loguear si el heartbeat falla (timeout, error), nunca el happy path
ws.on('pong', () => {
  connectionAlive = true;
  // NO: logger.debug('ws:pong', { connectionId })  ← ruido
});

ws.on('ping_timeout', () => {
  logger.warn('ws:heartbeat_timeout', { connectionId, elapsed_ms: ... });
});
```

Si se necesita trazabilidad de latencia de heartbeat, usar un **contador de métricas** (Prometheus/OTel counter), no logs.

### Redact paths extendidos para WS

Además de los paths base, añadir para el worker:

```typescript
redact: {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    '*.privateKey',
    '*.signature',        // firmas SIWE completas nunca en logs
    '*.password',
    '*.message.signature', // WS payloads anidados
    '*.payload.privateKey',
    '*.rawMessage',        // never log raw WS frames
  ],
  censor: '[REDACTED]',
},
```

> **Regla CryptoDuels**: antes de loguear cualquier objeto de un mensaje WS, verificar que no contenga `signature`, `privateKey`, `rawMessage`, o `authorization`. Preferir proyectar solo los campos conocidos.

### Implementacion real de pino en el worker

El worker ya usa pino (no es hipotetico). El patron real es:

- `baseLogger` creado con `redact.paths` y `dualDestination()` stream
- Cada llamada `logger.info/warn/error/debug(action, details?)` crea un **child logger** con `{ ...envCtx, action }` y aplica `redactDeep(details)` antes de emit
- **WideEvent class**: builder pattern que acumula campos y emite una sola vez, garantizando canonical log line

El patron de child logger con proxy de la seccion anterior es una alternativa valida si se necesita auto-inyeccion de WS context via `AsyncLocalStorage`. En la implementacion actual, el child logger se crea explicitamente en cada llamada `logger[level]()` y el env context se inyecta via `getEnvContext()` de `@cryptoduels/shared`.

**Ventajas del patron actual:**
- Cero threading de `action`/`envCtx` por la cadena async
- `redactDeep()` aplicado en la frontera del logger (no en cada callsite)
- `WideEvent` class garantiza una sola linea por operacion
- Child logger por llamada: cada log tiene su propio `action` + env context


### Railway log drains

- Railway **NO tiene log drain nativo** — opciones para forwarding:
  - **Locomotive** (community): forwarder JSON/JSONL con metadata Railway (project/service/env). Requiere `LOCOMOTIVE_RAILWAY_API_KEY` (project-scoped tokens NO funcionan)
  - **Vector / Fluent Bit** sidecar: stream stdout a Datadog, Axiom, Better Stack
  - **Vendor SDK directo**: pino-datadog, pino-axiom, etc.
- Railway parsea JSON automaticamente: `level` -> `severity`, `message` -> texto. Filtros web: `@attributeName:value`, `@duel.id:abc`, ranges sobre numericos (`@duration_ms:>500`)
- **Critico**: cada log debe ser **single-line JSON** — multi-line stack traces se parsean como `error` por defecto (bien) pero pierde contexto si no estan dentro de un objeto

### Error tracking integration

- logger.error() es capturado automaticamente por el SDK de error tracking si se inicializa antes de crear el logger, o usa `errorReport.captureException()` para eventos de error
- Para wide events de errores: emitir `logger.error(wideEvent)` ademas de `errorReport.captureException(err, { extra: wideEvent })` — el sistema de error tracking es para alerting, los logs son para query
- NO duplicar breadcrumbs de error tracking con cada log line — solo errores criticos. Configura integraciones de error tracking para capturar console.error de forma automatica.

### Campos mínimos obligatorios (AGENTS.md)

AGENTS.md exige: `{ action, playerId, amount, txHash, timestamp }`. En el schema completo abajo:

| Campo AGENTS.md | Campo en schema | Tipo |
|----------------|-----------------|------|
| `action` | `action` | string enum |
| `playerId` | `player.id` | string (wallet address) |
| `amount` | `amount_usdc` | string (BigInt→string) |
| `txHash` | `tx.hash` | string |
| `timestamp` | `timestamp` | ISO 8601 string |
| `correlationId` | `request_id` / `connection_id` | string |

`correlationId` en AGENTS.md mapea a `request_id` (HTTP) o al `connectionId` del store de AsyncLocalStorage (WS). Son la misma semántica — identifica la unidad de trabajo que originó la operación.

### Wide events para CryptoDuels (eventos criticos)

**Acciones que SIEMPRE requieren wide event** (per AGENTS.md, "log critico obligatorio"):
- `deposit` — USDC entra al Vault
- `withdraw` — USDC sale del Vault
- `duel_create` — operator firma createDuel
- `duel_resolve` — VRF callback resuelve ganador
- `operator_tx` — cualquier tx firmada por operator wallet
- `fee_collect` — fee transferido a treasury

**Schema obligatorio:**

```typescript
const wideEvent = {
  // Standard
  timestamp: '2026-05-01T...',
  request_id: ctx.requestId,
  trace_id: ctx.traceId,        // OTel correlation
  duration_ms: 142,

  // Action — el campo que dispara queries y dashboards
  action: 'duel_resolve',         // enum: deposit | withdraw | duel_create | duel_resolve | operator_tx | fee_collect
  outcome: 'success',             // success | error | reverted

  // Player
  player: {
    id: '0xabc...',               // wallet address (high cardinality)
    rns: 'alice.ron',             // si esta resuelto
  },

  // Money — USDC siempre como string (BigInt no es JSON-safe)
  amount_usdc: '5000000',         // 5.000000 USDC en raw 6-decimal units
  amount_usdc_display: '5.00',    // human-readable

  // Duel context (cuando aplica)
  duel: {
    id: 1234,
    game_type: 'coin_flip',
    tier_id: 2,
    opponent: '0xdef...',
    winner: '0xabc...',
  },

  // On-chain (cuando aplica)
  tx: {
    hash: '0x...',
    block_number: 12345678,
    gas_used: '85000',
    nonce: 142,
  },

  // VRF (para duel_resolve)
  vrf: {
    request_id: '0x...',
    seed: '0x...',
    callback_latency_ms: 8400,
  },

  // Errors
  error: {                        // solo si outcome != success
    code: 'INSUFFICIENT_BALANCE',
    message: '...',
    revert_reason: '0x08c379a0...',
  },
};
```

**Invariante**: cada operacion que mueve fondos o cambia estado on-chain emite **exactamente un wide event** al final, con `tx.hash` cuando esta confirmada. Esto es la audit trail off-chain que cruza con eventos on-chain (`emit Deposited(...)`).

References:
- [Logging Sucks](https://loggingsucks.com)
- [Stripe - Canonical Log Lines](https://stripe.com/blog/canonical-log-lines)
- [Canonical Log Lines, Evolved with OpenTelemetry (2026)](https://bookofdaniel.in/posts/canonical-log-lines-evolved/)
- [Wide Logging - Stripe pattern (2026)](https://blog.alcazarsec.com/tech/posts/wide-logging)
- [Pino docs](https://getpino.io)
- [Pino v10.4.0 release](https://github.com/pinojs/pino/releases/tag/v10.4.0)
- [Pino v10.0.0 release — único breaking change: Node 18](https://github.com/pinojs/pino/releases/tag/v10.0.0)
- [Pino v10.1.0 release — @pinojs/redact](https://github.com/pinojs/pino/releases/tag/v10.1.0)
- [Pino API docs (fuente primaria)](https://raw.githubusercontent.com/pinojs/pino/main/docs/api.md)
- [Pino security advisories](https://github.com/pinojs/pino/security/advisories)
- [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/)
- [OTel JS v3.1.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.1.0)
- [OTel JS v3.0.0 release](https://github.com/open-telemetry/opentelemetry-js/releases/tag/v3.0.0)
- [OTel JS experimental v0.223.2 — redaction de `url.full`](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.223.2)
- [OTel JS experimental v0.301.0 — breaking `startNodeSdk`/`parseConfigFile`](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.301.0)
- [OTel JS experimental v0.301.2 — hereda fix de redaction + lazy-load grpc-js](https://github.com/open-telemetry/opentelemetry-js/releases/tag/experimental/v0.301.2)
- [OTel semconv HTTP v1.45.0 — estado Mixed](https://opentelemetry.io/docs/specs/semconv/http/)
- [semconv v1.45.0](https://github.com/open-telemetry/opentelemetry-js/releases/tag/semconv/v1.45.0)
- [Railway logs & filtering](https://docs.railway.com/observability/logs)
- [AsyncLocalStorage contextual logging](https://www.dash0.com/guides/contextual-logging-in-nodejs)

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| SLIs/SLOs y alertas sobre wide events | `observability-sli-slo` |
| Logging de errores — qué loguear y cómo | `error-handling-patterns` |
| Wide events en handlers de eventos on-chain | `event-driven-architecture` |
| Circuit breaker y retry — loguear intentos fallidos | `resilience-patterns` |
| Structured logs para error tracking / APM | `monitoring-observability` |
| Monitoring en Vercel + log drains | `monitoring-observability` |
| Audit trail off-chain ↔ on-chain (logs cruzan con `emit Deposited/Withdrawn/DuelResolved`) | `defi-security` |
