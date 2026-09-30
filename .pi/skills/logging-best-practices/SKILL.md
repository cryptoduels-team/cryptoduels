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
---

> Verificado: 2026-09-29 (pino v10.3.1 GA — npm latest; Node 22+ native TS; AsyncLocalStorage overhead <2%; worker thread auto-detection via `process.threadName`; worker custom logger 4 niveles; OTel semconv ATTR_* estable; pino-std-serializers v7; @pinojs/redact namespace; pino-pretty v13)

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
- Pino sigue siendo ~6x mas rapido que Winston en benchmarks 2026 (~222k ops/s vs ~36k ops/s)
- **Pino v10.3.1** (npm latest, publicado 2026-02-09) dropea soporte Node.js 18 — usar Node.js 20+ (22 LTS recomendado). Native TypeScript type stripping en Node.js 22+ permite ejecutar `.ts` sin transpilar. TypeScript 6.x type stripping funciona con Pino v10+.
- **Breaking changes en v10.x:**
  - `pino-std-serializers` → v7 (breaking): cambios en serializacion de errores, requests/responses, y errores HTTP. Migrar imports y verificar custom serializers.
  - `pino-redact` → `@pinojs/redact` (nuevo namespace oficial): migrar `redact.paths` y opciones de redaccion al nuevo paquete.
  - `thread-stream` → v4.0.0 (breaking): mejor manejo de hilos, menos leaks, API actualizada. Compatible con Node 20+.
- **pino-pretty v13** (dev deps en dev): pretty-print con colores, timestamp relativo, y formateo mejorado para ambiente de desarrollo.
- Considerar Pino v10 para nuevos servicios; v9.x sigue soportada en mantenimiento pero sin features nuevas.
- Referencias:
  - Pino master package.json (v10.3.1): `https://raw.githubusercontent.com/pinojs/pino/master/package.json`
  - npm latest: `https://registry.npmjs.org/-/v1/search?text=pino&size=1`
  - Pino docs: `https://getpino.io`
  - pino-std-serializers: `https://github.com/pinojs/pino-std-serializers`
  - @pinojs/redact: `https://github.com/pinojs/redact`
  - thread-stream v4: `https://github.com/mcollina/thread-stream`

### Vercel Observability

- Logs en Vercel tienen retencion de 1 hora — necesita log drain para long-term (Datadog, Axiom, Logtail)
- Configurar drain via Vercel Dashboard > Project > Settings > Log Drains

### OpenTelemetry

- Next.js tiene soporte built-in para OpenTelemetry via `@vercel/otel`
- Configurar en `instrumentation.ts` (archivo de convencion Next.js)
- Proporciona traceId/spanId automaticos para correlacion de requests
- Combinar con wide events: incluir `traceId` en cada wide event para unir logs con traces

#### Semantic Conventions (`@opentelemetry/semantic-conventions`)

- **Estilo nuevo `ATTR_*`** (estable, semver-compatible): `ATTR_HTTP_ROUTE`, `ATTR_SERVICE_NAME`, `ATTR_USER_ID`. El estilo viejo `SEMRESATTRS_*` / `SEMATTRS_*` esta deprecated desde v1.26.0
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

### Stack actual

El worker usa un **logger custom** (`apps/worker/src/logger.ts`): JSON sobre stdout via `console.error/warn/log`, sin dependencias externas. Railway captura stdout automaticamente y parsea JSON. No se usa Pino en el worker — Pino es recomendado para nuevos servicios o si el logger crece en complejidad (transports, redact automatico, child loggers).

- **AsyncLocalStorage** para `connectionId`/`playerId`/`traceId` — overhead <2% en Node.js 22+ (V8 async context slot, O(1) lookup)
- **OTel SDK** opcional para correlacion logs↔traces; inyectar `trace_id`/`span_id` en cada wide event
- Salida a **stdout siempre** (12-factor) — Railway parsea JSON line-delimited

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

### Patron AsyncLocalStorage (si se migra a Pino)

Si el worker escala y se migra a Pino, el patrón de child logger con proxy:

```typescript
import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

type WsLogContext = { connectionId: string; playerId?: string; traceId?: string };
export const wsLogContext = new AsyncLocalStorage<WsLogContext>();

const baseLogger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: {
    service: 'cryptoduels-worker',
    version: process.env.GIT_SHA,
    region: process.env.RAILWAY_REGION,
    environment: process.env.NODE_ENV,
    // Pino 10.x auto-detecta `process.threadName` — util cuando multiplos transports
    // (WS, HTTP, background jobs) comparten el mismo worker. Cada thread tiene un
    // nombre unico que se inyecta automaticamente en el log base.
    // Ver: https://getpino.io/#/docs/api?id=threadname
    // Nota: thread-stream v4.0.0 (en Pino 10.3.1) mejora el manejo de hilos y reduce
    // leaks de memoria respecto a v3.x.
  },
  redact: {
    paths: ['*.privateKey', '*.signature', '*.password', '*.rawMessage'],
    censor: '[REDACTED]',
  },
});

export const logger = new Proxy(baseLogger, {
  get(target, prop) {
    const ctx = wsLogContext.getStore();
    if (ctx && typeof (target as Record<string | symbol, unknown>)[prop] === 'function') {
      const child = target.child(ctx);
      return (child as Record<string | symbol, unknown>)[prop].bind(child);
    }
    return (target as Record<string | symbol, unknown>)[prop];
  },
});
```

**Ventajas vs. parameter-drilling:**
- Cero threading de `connectionId`/`playerId` por la cadena async
- Sobrevive `await`, callbacks, background jobs
- Error handlers reciben contexto sin parámetros extra

### Worker thread names (Pino 10.x auto-detection)

Pino 10.x auto-detecta `process.threadName` y lo inyecta en el `base` de cada log. Cuando el worker tiene multiplos transports (WS handler, HTTP API, background reconciliation), cada thread tiene un nombre unico que aparece en Railway logs — permite filtrar por `@thread_name:ws-handler` o `@thread_name:http-api`.

```typescript
// En Railway, filtrar logs por transport:
// @thread_name:ws-handler   → solo mensajes WS
// @thread_name:bg-reconcile → solo jobs de fondo
// @thread_name:http-api     → solo requests HTTP
```

**Uso**: definir `process.threadName = 'ws-handler'` al inicio de cada transport. Pino lo inyecta automaticamente en el `base` del logger — no hace falta incluirlo manualmente en cada log.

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
- [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/)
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
