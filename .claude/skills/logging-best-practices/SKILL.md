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

> Verificado: 2026-03-18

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
- Pino es el logger mas rapido para Node.js (10x mas rapido que Winston)

### Vercel Observability

- Logs en Vercel tienen retencion de 1 hora — necesita log drain para long-term (Datadog, Axiom, Logtail)
- Configurar drain via Vercel Dashboard > Project > Settings > Log Drains

### OpenTelemetry

- Next.js tiene soporte built-in para OpenTelemetry via `@vercel/otel`
- Configurar en `instrumentation.ts` (archivo de convencion Next.js)
- Proporciona traceId/spanId automaticos para correlacion de requests
- Combinar con wide events: incluir `traceId` en cada wide event para unir logs con traces

### Correlacion de Requests

En Next.js no hay middleware con request context nativo. Opciones:
- Usar `x-request-id` header (generado en proxy.ts o por Vercel)
- Pasar `requestId` como parametro a traves de la cadena de llamadas
- Usar `AsyncLocalStorage` para propagacion implicita

References:
- [Logging Sucks](https://loggingsucks.com)
- [Observability Wide Events 101](https://boristane.com/blog/observability-wide-events-101/)
- [Stripe - Canonical Log Lines](https://stripe.com/blog/canonical-log-lines)

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| SLIs/SLOs y alertas sobre wide events | `observability-sli-slo` |
| Logging de errores — qué loggear y cómo | `error-handling-patterns` |
| Wide events en handlers de eventos on-chain | `event-driven-architecture` |
| Circuit breaker y retry — loggear intentos fallidos | `resilience-patterns` |
| Structured logs para Sentry (error tracking) | `sentry` |
| Monitoring en Vercel + log drains | `monitoring-observability` |
