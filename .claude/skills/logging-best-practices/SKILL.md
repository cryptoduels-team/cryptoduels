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

> Verificado: 2026-05-01 (pino v10 GA — drop Node 18; OTel semconv estilo `ATTR_*`)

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
- Simplify to two log levels: `info` and `error`
- Never log unstructured strings

## Anti-Patterns to Avoid

1. **Scattered logs**: Multiple console.log() calls per request
2. **Multiple loggers**: Different logger instances in different files
3. **Missing environment context**: No commit hash or deployment info
4. **Missing business context**: Logging technical details without user/business data
5. **Unstructured strings**: `console.log('something happened')` instead of structured data
6. **Inconsistent schemas**: Different field names across services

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
- Simplify to info and error levels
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
- **Pino v10 GA (mayo 2026)** dropea soporte Node.js 18 — usar Node.js 20+ (22 LTS recomendado). Native TypeScript type stripping en Node.js 22+ permite ejecutar `.ts` sin transpilar
- Considerar Pino v10 para nuevos servicios; v9.x sigue soportada en mantenimiento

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

### Stack recomendado

- **Pino v10** (v9.x ok) sobre stdout — Railway parsea JSON line-delimited automaticamente
- **AsyncLocalStorage** para `requestId`/`playerId`/`traceId` — overhead despreciable en Node.js 20+
- **OTel SDK** opcional para correlacion logs<->traces; inyectar `trace_id`/`span_id` en cada wide event

### Patron AsyncLocalStorage + Pino child logger

```typescript
// lib/logger.ts
import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

type LogContext = { requestId: string; playerId?: string; traceId?: string };

export const logContext = new AsyncLocalStorage<LogContext>();

const baseLogger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: {
    service: 'cryptoduels-worker',
    version: process.env.GIT_SHA,
    region: process.env.RAILWAY_REGION,
    environment: process.env.NODE_ENV,
  },
  // Redact sensitive paths automatically (Pino built-in)
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.privateKey',
      '*.signature',
      '*.password',
    ],
    censor: '[REDACTED]',
  },
});

// Child logger reads context on every log call
export const logger = new Proxy(baseLogger, {
  get(target, prop) {
    const ctx = logContext.getStore();
    if (ctx && typeof target[prop] === 'function') {
      return target.child(ctx)[prop].bind(target.child(ctx));
    }
    return target[prop];
  },
});

// Wrap WS message handler with context
export function withRequestContext<T>(ctx: LogContext, fn: () => T): T {
  return logContext.run(ctx, fn);
}
```

**Ventajas vs. parameter-drilling:**
- Cero `requestId` threading por la cadena async
- Survive `await`, callbacks, background jobs
- Funciona con error handlers sin pasar contexto

### Railway log drains

- Railway **NO tiene log drain nativo** — opciones para forwarding:
  - **Locomotive** (community): forwarder JSON/JSONL con metadata Railway (project/service/env). Requiere `LOCOMOTIVE_RAILWAY_API_KEY` (project-scoped tokens NO funcionan)
  - **Vector / Fluent Bit** sidecar: stream stdout a Datadog, Axiom, Better Stack
  - **Vendor SDK directo**: pino-datadog, pino-axiom, etc.
- Railway parsea JSON automaticamente: `level` -> `severity`, `message` -> texto. Filtros web: `@attributeName:value`, `@duel.id:abc`, ranges sobre numericos (`@duration_ms:>500`)
- **Critico**: cada log debe ser **single-line JSON** — multi-line stack traces se parsean como `error` por defecto (bien) pero pierde contexto si no estan dentro de un objeto

### Sentry + structured logs

- Sentry 10.46 captura `logger.error(...)` automaticamente si tienes `Sentry.init()` antes de crear el logger
- Para wide events de errores: emitir `logger.error(wideEvent)` ademas de `Sentry.captureException(err, { extra: wideEvent })` — Sentry es para alerting, los logs son para query
- NO duplicar Sentry breadcrumbs con cada log line — solo errores criticos. Configurar `Sentry.addIntegration(new Sentry.Integrations.Console({ levels: ['error'] }))`

### Wide events para CryptoDuels (eventos criticos)

**Acciones que SIEMPRE requieren wide event** (per CLAUDE.md, "log critico obligatorio"):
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
| Logging de errores — qué loggear y cómo | `error-handling-patterns` |
| Wide events en handlers de eventos on-chain | `event-driven-architecture` |
| Circuit breaker y retry — loggear intentos fallidos | `resilience-patterns` |
| Structured logs para Sentry (error tracking) | `sentry` |
| Monitoring en Vercel + log drains | `monitoring-observability` |
