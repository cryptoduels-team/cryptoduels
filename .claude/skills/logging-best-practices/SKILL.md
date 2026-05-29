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

> Verificado: 2026-05-29 (pino v10.3.x stable — Node 20+ requerido; OTel SDK 2.0 lanzado — HTTP semconv opt-in via `OTEL_SEMCONV_STABILITY_OPT_IN` sigue presente y requerida; OTel Logs Bridge API JS sigue en alpha — no producción aún; Sentry JS SDK 9.41.0+ tiene logging estructurado first-class `enableLogs: true`; worker custom logger con tee de diagnóstico documentado)

# Logging Best Practices

## Purpose

Guidelines para logging efectivo basado en **wide events** (canonical log lines):
un único evento rico en contexto por request o unidad de trabajo, emitido al
finalizar, que concentra cuanto ocurrió. Optimiza para debuggear lo que
no anticipaste.

## When to Apply

- Escribir o revisar código de logging
- Añadir console.log, logger.info, o similar
- Diseñar estrategia de logging para nuevos servicios
- Configurar infraestructura de logging

## Core Principles

### 1. Wide Events (CRITICAL)

Emitir **un evento rico por request por servicio**, en el `finally` block.
Los handlers solo añaden contexto de negocio; el wide event se emite al final.

```typescript
// Next.js API Route — wide event pattern
export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const wideEvent: Record<string, unknown> = {
    method: 'POST',
    path: '/api/duels',
    request_id: request.headers.get('x-request-id') ?? crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };

  try {
    const session = await getSession();
    wideEvent.player = { id: session?.user?.address };

    const body = await request.json();
    wideEvent.input = { gameType: body.gameType, tierId: body.tierId };

    const result = await duelService.create(body);
    wideEvent.action = 'duel_create';
    wideEvent.outcome = 'success';
    wideEvent.status_code = 201;
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    wideEvent.outcome = 'error';
    wideEvent.status_code = 500;
    wideEvent.error = { message: (error as Error).message, type: (error as Error).name };
    throw error;
  } finally {
    wideEvent.duration_ms = Date.now() - startTime;
    logger.info('duel_create', wideEvent);
  }
}
```

### 2. High Cardinality & Dimensionality (CRITICAL)

Incluir campos de alta cardinalidad (user IDs, request IDs) y alta
dimensionalidad (muchos campos por evento). Permite consultar por usuario
específico y responder preguntas que aún no se han anticipado.

### 3. Business Context (CRITICAL)

Incluir siempre contexto de negocio: tier del duelo, importe USDC, tipo de
juego, estado de la cuenta. El objetivo es saber "un jugador premium no pudo
completar su retiro de 50 USDC", no solo "withdraw falló".

### 4. Environment Context (CRITICAL)

Incluir en cada evento: `service`, commit hash (`GIT_SHA`), versión, región,
entorno. Correlaciona incidentes con deployments y problemas por región.

### 5. Single Logger (HIGH)

Una instancia configurada al arrancar, importada en el codebase entero. Asegura
formato consistente y contexto de entorno automático.

### 6. Middleware Pattern (HIGH)

Middleware gestiona la infraestructura del wide event (timing, status, entorno,
emisión). Los handlers solo añaden contexto de negocio.

### 7. Structure & Consistency (HIGH)

- JSON format siempre
- Nombres de campo consistentes entre servicios
- Modelo de 4 niveles CryptoDuels (ver abajo) — no inventar taxonomías de 6+
- Nunca loguear strings sin estructura

## Anti-Patterns to Avoid

1. **Scattered logs**: múltiples console.log() por request
2. **Multiple loggers**: distintas instancias en distintos archivos
3. **Missing environment context**: sin commit hash ni info de deployment
4. **Missing business context**: detalles técnicos sin datos de usuario/negocio
5. **Unstructured strings**: `console.log('algo pasó')` en vez de objeto estructurado
6. **Inconsistent schemas**: nombres de campo distintos entre servicios
7. **Logging hot loops sin sampling**: heartbeat ping/pong (cada 30s × N clientes) inunda logs — filtrar por nivel o contador
8. **Raw WS messages con secrets**: nunca loguear payloads WS completos; proyectar solo campos conocidos antes de serializar

## Guidelines

### Wide Events (`rules/wide-events.md`)
- Un wide event por salto de servicio
- Contexto relevante incluido por completo
- Conectar eventos con request ID / connection ID
- Emitir en `finally` block al completar

### Context (`rules/context.md`)
- Campos de alta cardinalidad (user_id, request_id)
- Alta dimensionalidad (muchos campos)
- Siempre incluir contexto de negocio
- Siempre incluir características del entorno

### Structure (`rules/structure.md`)
- Logger único en el codebase entero
- Middleware para wide events consistentes
- JSON format
- Schema consistente
- 4 niveles CryptoDuels (no más)
- Nunca strings sin estructura

### Common Pitfalls (`rules/pitfalls.md`)
- Evitar múltiples líneas de log por request
- Diseñar para preguntas no anticipadas
- Propagar request IDs entre servicios

## Next.js / Vercel

### Logger recomendado: Pino

- JSON estructurado en producción, pretty-print en desarrollo
- Una instancia en `src/lib/logger.ts`, importada en toda la app
- Pino **10.3.x** (latest 2026): ~6x más rápido que Winston (~222k ops/s vs ~36k)
- **Node.js 18 dropped en Pino v10.0** — usar Node.js 20+ (22 LTS recomendado)
- Native TypeScript type stripping en Node.js 22+ permite ejecutar `.ts` directamente

### Vercel Observability

- Retención de logs: 1 hora — necesita log drain para long-term (Datadog, Axiom, Logtail)
- Configurar via Vercel Dashboard > Project > Settings > Log Drains

### OpenTelemetry

- Next.js tiene soporte built-in via `@vercel/otel` + `instrumentation.ts`
- Proporciona `traceId`/`spanId` automáticos — incluirlos en cada wide event
- **Logs Bridge API JS (`@opentelemetry/api-logs`) en alpha** — no usar en producción aún; `@opentelemetry/sdk-logs` funciona para instrumentación manual
- Configurar `NodeSDK` desde `@opentelemetry/sdk-node` para que las env vars se apliquen automáticamente (`LoggerProvider` directo no las aplica)

#### Semantic Conventions (`@opentelemetry/semantic-conventions`)

- **Estilo `ATTR_*`** (stable, semver-compatible): `ATTR_HTTP_ROUTE`, `ATTR_SERVICE_NAME`
- Estilo antiguo `SEMRESATTRS_*` / `SEMATTRS_*` deprecated desde v1.26.0
- Incubating entry-point (`/incubating`) NO es semver — puede tener breaking changes en minors
- **HTTP semconv migration**: `OTEL_SEMCONV_STABILITY_OPT_IN=http` emite stable conventions; `http/dup` emite ambas durante transición. **OTel JS SDK 2.0 lanzado** (no v3): la env var sigue presente y requerida para activar stable semconv — NO fue eliminada en 2.0. Próximo major podría hacer stable por defecto; hasta entonces mantener la env var en producción
- Logs OTel: el data model envuelve cada log con typed attributes (`duration` número, no string) — acelera percentiles y range queries downstream

### Correlación de Requests

- `x-request-id` header (generado en proxy.ts o por Vercel)
- `AsyncLocalStorage` para propagación implícita (preferido en 2026)
- Overhead <2% en Node.js 22+ (V8 async context slot, O(1) lookup)

## Node.js Worker (CryptoDuels backend)

### Stack actual

El worker usa un **logger custom** (`apps/worker/src/logger.ts`):
JSON sobre stdout via `console.error/warn/log`, sin dependencias externas.
Railway captura stdout automáticamente y parsea JSON.

**Interfaz**: `logger.info(action, details?)` / `warn` / `error` / `debug`.
El caller pasa `connection_id` / `player_id` en `details` — **el logger actual
NO inyecta contexto automáticamente**. El patrón AsyncLocalStorage en
`references/pino-asyncls-pattern.md` es para migración futura si se adopta Pino.

### Tee de diagnóstico (tests de integración)

El logger tiene un mecanismo de tee a archivo activado por `WORKER_LOG_FILE`.
Diseñado para tests donde Playwright `globalSetup` no reenvía stdout del worker
child al reporter. **Default OFF en producción.** Ver detalles en
`references/diagnostic-file-tee.md` (path containment, boot probe, silent degradation).

### Niveles CryptoDuels (4-level model)

| Nivel | Cuando | Ejemplos |
|-------|--------|---------|
| `error` | Potencial pérdida de fondos o estado corrupto. **Alerta inmediata.** | VRF callback fallido, nonce agotado, tx revertida, shutdown watchdog |
| `warn`  | Degradación recuperable, circuit breaker abierto, estado inesperado | Nonce stale retry, decode fallido, reconexión WS a RPC fallida |
| `info`  | Transiciones de estado de duels, operaciones que mueven fondos (wide event obligatorio) | deposit, withdraw, duel_create, duel_resolve, operator_tx |
| `debug` | Flujo de mensajes WS, eventos internos del event bus (filtrable en prod via `LOG_LEVEL`) | WS message flow, checkpoint update, bus:no_listeners |

> Nunca bajar un error real a `warn` para silenciar alertas. Nunca subir un
> debug event a `info` para "verlo en prod" — usar `LOG_LEVEL=debug` en staging.

### WS connection context con AsyncLocalStorage

A diferencia de HTTP (request-scoped), el contexto en el worker es
**connection-scoped**: el store vive mientras dura la conexión WebSocket.

```typescript
// apps/worker/src/lib/log-context.ts (patrón recomendado)
import { AsyncLocalStorage } from 'node:async_hooks';

export type WsLogContext = {
  connectionId: string;   // generado en upgrade
  playerId?: string;      // disponible tras autenticación SIWE
  traceId?: string;       // W3C traceparent si viene en headers
};

export const wsLogContext = new AsyncLocalStorage<WsLogContext>();

export function withWsContext<T>(ctx: WsLogContext, fn: () => T): T {
  return wsLogContext.run(ctx, fn);
}

// Helper que inyecta contexto automáticamente en el wide event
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
- `await` dentro del handler hereda el store automáticamente

### Heartbeat sampling

**No loguear** ping/pong heartbeat. Loguear solo si falla (timeout, error):

```typescript
ws.on('pong', () => {
  connectionAlive = true;
  // NO: logger.debug('ws:pong', { connectionId })  ← ruido constante
});
ws.on('ping_timeout', () => {
  logger.warn('ws:heartbeat_timeout', { connectionId, elapsed_ms: ... });
});
```

Para trazabilidad de latencia de heartbeat, usar un contador de métricas
(Prometheus/OTel counter), no logs.

### Redact paths para WS

```typescript
// Si se migra a Pino:
redact: {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    '*.privateKey',
    '*.signature',         // firmas SIWE completas nunca en logs
    '*.password',
    '*.message.signature', // WS payloads anidados
    '*.payload.privateKey',
    '*.rawMessage',        // nunca loguear raw WS frames
  ],
  censor: '[REDACTED]',
},
```

> Antes de loguear cualquier objeto de un mensaje WS: verificar que no contenga
> `signature`, `privateKey`, `rawMessage`, o `authorization`. Proyectar solo
> los campos conocidos.

### Wide events para CryptoDuels (eventos críticos)

**Acciones que SIEMPRE requieren wide event** (per CLAUDE.md):
- `deposit` — USDC entra al Vault
- `withdraw` — USDC sale del Vault
- `duel_create` — operator firma createDuel
- `duel_resolve` — VRF callback resuelve ganador
- `operator_tx` — cualquier tx firmada por operator wallet
- `fee_collect` — fee transferido a treasury

Schema completo y mapping CLAUDE.md → campos: ver `references/wide-event-schema.md`.

### Railway log drains

- Railway **NO tiene log drain nativo** — opciones:
  - **Locomotive** (community): forwarder JSON/JSONL con metadata Railway. Requiere `LOCOMOTIVE_RAILWAY_API_KEY` (project-scoped tokens NO funcionan)
  - **Vector / Fluent Bit** sidecar: stream stdout a Datadog, Axiom, Better Stack
  - **Vendor SDK directo**: pino-datadog, pino-axiom, etc.
- Railway parsea JSON automáticamente: `level` → `severity`. Filtros web: `@attributeName:value`, `@duel.id:abc`, ranges numéricos (`@duration_ms:>500`)
- Cada log debe ser **single-line JSON** — multi-line stack traces se parsean como `error` pero pierden contexto si no están dentro de un objeto

### Sentry + structured logs

**JS SDK 9.41.0+** — Sentry tiene logging estructurado first-class (antes solo capturaba excepciones automáticamente):

```typescript
// Habilitar en Sentry.init, antes del logger
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enableLogs: true,            // activa el pipeline de logs estructurados
  beforeSendLog: (log) => {
    // Filtrar o sanear antes de enviar; retorna null para descartar
    if (log.level === 'debug') return null;
    return log;
  },
});

// Logger API — atributos estructurados buscables en Sentry UI
Sentry.logger.error('operator_tx_failed', { txHash, playerId, amount_usdc });
Sentry.logger.warn('nonce_retry', { attempt, nonce });
```

- `consoleLoggingIntegration` captura niveles de console elegidos automáticamente (`log`, `warn`, `error`, etc.)
- Los logs se correlacionan automáticamente con trazas y Session Replays en Sentry
- `beforeSendLog` es el único lugar para sanear: eliminar passwords/signatures antes de enviar a Sentry
- Para wide events de error: emitir en el logger propio (`logger.error`) Y `Sentry.logger.error` — Sentry es para alerting e investigación, los logs locales para query/audit
- **Regla crítica**: NO enviar los campos `signature`, `privateKey`, `rawMessage` a Sentry — sanear en `beforeSendLog` o en el esquema del wide event antes de pasar a Sentry
- NO duplicar Sentry breadcrumbs con cada log line — solo errores y warns críticos

References:
- [Logging Sucks](https://loggingsucks.com)
- [Stripe - Canonical Log Lines](https://stripe.com/blog/canonical-log-lines)
- [Canonical Log Lines, Evolved with OpenTelemetry (2026)](https://bookofdaniel.in/posts/canonical-log-lines-evolved/)
- [Wide Logging - Stripe pattern (2026)](https://blog.alcazarsec.com/tech/posts/wide-logging)
- [Pino docs](https://getpino.io)
- [Pino releases (v10.x)](https://github.com/pinojs/pino/releases)
- [OpenTelemetry JS — Logs SDK](https://open-telemetry.github.io/opentelemetry-js/modules/_opentelemetry_sdk-logs.html)
- [OpenTelemetry HTTP semconv migration](https://opentelemetry.io/docs/specs/semconv/non-normative/http-migration/)
- [Railway logs & filtering](https://docs.railway.com/observability/logs)
- [AsyncLocalStorage contextual logging](https://www.dash0.com/guides/contextual-logging-in-nodejs)
- [Sentry Structured Logs — Node.js](https://docs.sentry.io/platforms/javascript/guides/node/logs/)

## Anti-patterns (annotated by enterprise-review)

### AP-1 — Cache lookup with silent fallback on money paths

When a log writes a field that may come from either a cache hit or a fallback default (e.g. `cache?.reason ?? 'default'`), the log line MUST carry a `sourceKind` discriminator (`cache_hit | fallback_cache_miss | fallback_no_cache`) so SREs can tell the difference at query time. A wide event that just says `reason: 'points'` cannot answer "did the cache miss?" — and on a fund-adjacent path that question is exactly what a dispute investigation needs to answer.

Bad:
```ts
const reason = cache.get(id)?.reason ?? 'points';
logger.info('event:resolved', { duelId, reason }); // ← which branch fired?
```

Good:
```ts
const cached = cache.get(id);
const reason = cached?.reason ?? 'points';
const reasonSource = cached ? 'cache_hit' : 'fallback_cache_miss';
logger.info('event:resolved', { duelId, reason, reasonSource });
```

The pattern generalises to ANY field that "may be the real value or may be a default" on a path tied to fund display, settlement, or audit. The cost is one extra string in the log line; the benefit is dispute reconciliation without code changes after the fact.

Origin: enterprise-review of `feature/pong-p3-client`, commit `ea3783c` (T-M1 pong reason plumbing), 2026-05-24.

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| SLIs/SLOs y alertas sobre wide events | `observability-sli-slo` |
| Logging de errores — qué loguear y cómo | `error-handling-patterns` |
| Wide events en handlers de eventos on-chain | `event-driven-architecture` |
| Circuit breaker y retry — loguear intentos fallidos | `resilience-patterns` |
| Structured logs para Sentry (error tracking) | `sentry` |
| Monitoring en Vercel + log drains | `monitoring-observability` |
| Audit trail off-chain ↔ on-chain | `defi-security` |
