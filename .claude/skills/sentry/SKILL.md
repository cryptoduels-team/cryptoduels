---
name: sentry
description: Sentry para Next.js 16 — error tracking, performance, structured logging, crons, Session Replay, span metrics, AI monitoring, y produccion. Use when setting up Sentry, capturing errors, adding structured logs, configuring cron monitors, setting up performance tracing, configuring Session Replay with GDPR, or debugging production issues. Triggers on Sentry, captureException, Sentry.logger, sentry-crons, Session-Replay, tracesSampleRate, span-metrics, sentry-setup, error-boundary-sentry, tunnelRoute, withSentryConfig, source-maps, sentry-alerts, ai-agent-monitoring.
trigger: "cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay"
scope: shared
auto_invoke:
  - "configurar Sentry"
  - "capturar errores/exceptions"
  - "implementar structured logging Sentry"
  - "configurar Session Replay/crons"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Sentry — Next.js 16

## Contexto CryptoDuels

```
SDK: @sentry/nextjs ^10.44.0 (v10 usa OpenTelemetry v2 internamente)
Verificado: 2026-03-18 (actualizado: 10.43→10.44)
Stack: Next.js 16 App Router (frontend), Node.js worker (backend), Solidity contracts (Ronin)
Auth: SIWE (Sign-In with Ethereum, EIP-4361)
Monorepo: Turborepo (apps/web, apps/worker, contracts, packages/shared)
Privacy: maskAllText + maskAllInputs + blockAllMedia (wallet addresses = PII)
Budget: Sentry free tier (5K errors/mes) o Team ($26/mes)
```

## Setup Rapido

```bash
npx @sentry/wizard@latest -i nextjs
```

El wizard crea 5 archivos automaticamente. Verificar que todos existan:

| Archivo | Runtime | Que hace |
|---------|---------|----------|
| `instrumentation-client.ts` | Browser | Error tracking + replay + vitals (reemplaza `sentry.client.config.ts`) |
| `sentry.server.config.ts` | Node.js | API routes + services |
| `sentry.edge.config.ts` | Edge | proxy.ts + edge functions |
| `instrumentation.ts` | Server | Register hook + onRequestError |
| `next.config.ts` | Build | Source maps + build options |

## Archivos de Configuracion

### instrumentation-client.ts (antes sentry.client.config.ts)

Desde SDK 9.9.0+ y Next.js 15.3+, el wizard genera `instrumentation-client.ts` en lugar de `sentry.client.config.ts`. Ambos funcionan, pero `instrumentation-client.ts` es requerido para Turbopack.

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,

  // Performance: 10% en prod, 100% en dev
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

  // Structured logging
  enableLogs: true,

  // PII stripping en logs antes de enviar (GDPR)
  beforeSendLog: (log) => {
    // Eliminar attrs con PII si es necesario
    return log
  },

  // Session Replay — GDPR compliant
  integrations: [
    Sentry.replayIntegration({
      maskAllText: true,       // OBLIGATORIO: ocultar texto (DNI, IBAN, email)
      maskAllInputs: true,     // OBLIGATORIO: ocultar inputs (forms con DNI, IBAN)
      blockAllMedia: true,     // OBLIGATORIO: no grabar media
    }),
  ],
  replaysSessionSampleRate: 0,    // No grabar sesiones normales
  replaysOnErrorSampleRate: 1.0,  // Grabar 100% de sesiones con error

  // Filtrar errores ruidosos
  ignoreErrors: [
    'ResizeObserver loop',
    'Non-Error promise rejection',
    /Loading chunk \d+ failed/,
    'AbortError',
    'ChunkLoadError',
  ],
})
```

### sentry.server.config.ts

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  enableLogs: true,
})
```

### sentry.edge.config.ts

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
})
```

### instrumentation.ts

```typescript
import * as Sentry from '@sentry/nextjs'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config')
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config')
  }
}

// Captura errores de Server Components, proxy, API routes
export const onRequestError = Sentry.captureRequestError
```

### next.config.ts (withSentryConfig)

```typescript
import { withSentryConfig } from '@sentry/nextjs'

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Solo logear uploads en CI
  silent: !process.env.CI,

  // Source maps de mas archivos (stack traces legibles)
  widenClientFileUpload: true,

  // Eliminar source maps del bundle despues de upload (10.44+)
  sourcemaps: {
    filesToDeleteAfterUpload: ['.next/static/**/*.map'],
  },

  // Evita ad-blockers ruteando via tu servidor
  tunnelRoute: '/monitoring',

  // Cron monitors automaticos para vercel.json crons
  automaticVercelMonitors: true,

  // Tree-shaking: eliminar logger debug en produccion
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },

  // Turbopack (Next.js 16 default bundler) — experimental
  _experimental: {
    // thirdPartyErrorFilterIntegration con Turbopack (requiere Next.js 16+)
    turbopackApplicationKey: 'cryptoduels',
    // Anotacion de componentes React en Turbopack builds (Replay + breadcrumbs)
    turbopackReactComponentAnnotation: {
      enabled: true,
    },
    // Auto-crear cron monitors desde Vercel Cron Jobs (10.44+, experimental)
    vercelCronMonitoring: true,
  },
})
```

## Variables de Entorno

```env
# .env.local (NUNCA commitear)
NEXT_PUBLIC_SENTRY_DSN=https://xxx@o123.ingest.sentry.io/456
SENTRY_DSN=https://xxx@o123.ingest.sentry.io/456
SENTRY_ORG=cryptoduels
SENTRY_PROJECT=cryptoduels-web
SENTRY_AUTH_TOKEN=sntrys_xxx

# Vercel: Settings → Environment Variables (todos)
```

**Importante**: `NEXT_PUBLIC_SENTRY_DSN` (client-side) y `SENTRY_DSN` (server-side) pueden ser el mismo valor. El DSN NO es un secreto — es un endpoint publico. El `SENTRY_AUTH_TOKEN` SI es secreto (uploads source maps).

## Captura de Errores

### Automatica (sin codigo extra)

Sentry captura automaticamente:
- Errores no manejados (client + server)
- Errores en Server Components via `onRequestError`
- Errores en API routes
- Web Vitals (LCP, INP, CLS)
- Navegacion client-side

### Manual (con contexto extra)

```typescript
import * as Sentry from '@sentry/nextjs'

// En API routes / services — con tags y contexto
try {
  await processContract(data)
} catch (error) {
  Sentry.captureException(error, {
    tags: { module: 'contracts', action: 'process' },
    extra: { contractId: data.id, userId },
  })
  throw error // Re-throw — Sentry captura, handleServiceError formatea
}

// Breadcrumbs — contexto para debugging
Sentry.addBreadcrumb({
  category: 'contract',
  message: `State changed: ${oldState} → ${newState}`,
  level: 'info',
})

// Identificar usuario (para Session Replay y filtrado)
Sentry.setUser({ id: session.user.id, email: session.user.email })
```

### Error Boundary (App Router)

```tsx
// src/app/error.tsx
'use client'

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function Error({ error, reset }: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <div>
      <h2>Algo salio mal</h2>
      <button onClick={reset}>Reintentar</button>
    </div>
  )
}
```

## Sentry.logger — Structured Logging

Logs estructurados nativos en Sentry (requiere `enableLogs: true`). Los logs emitidos durante un span activo se vinculan automaticamente al trace (`sentry.trace.parent_span_id`) — click-through desde log → trace completo.

```typescript
import * as Sentry from '@sentry/nextjs'

// 6 niveles: trace, debug, info, warn, error, fatal
Sentry.logger.info('Duel created', {
  duelId: 'duel-123',
  gameType: 0,
  tierId: 'tier-1',
})

Sentry.logger.warn('Rate limit approaching', { current: 95, max: 100 })

Sentry.logger.error('VRF callback failed', {
  duelId: 'duel-789',
  reason: 'duel_already_resolved',
})

// Template strings parametrizados (buscables en Sentry)
Sentry.logger.info(
  Sentry.logger.fmt`Player ${playerId} created duel ${duelId}`
)
```

### Scopes — Contexto jerarquico

```typescript
// Global: compartido en toda la app
Sentry.getGlobalScope().setAttributes({
  service: 'cryptoduels',
  version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
})

// Isolation: unico por request
Sentry.getIsolationScope().setAttributes({
  walletAddress: session.user.address,
  playerStatus: session.user.status,
})

// Current: operacion individual
Sentry.withScope((scope) => {
  scope.setAttribute('request_id', requestId)
  Sentry.logger.info('Processing withdrawal')
})
```

### Integracion con logger existente

```typescript
// En src/lib/logger.ts — conectar fail() con Sentry
import * as Sentry from '@sentry/nextjs'

// Dentro del metodo fail():
if (error) {
  Sentry.captureException(error, {
    tags: { action: meta.action, path: meta.path },
  })
}
```

### Console → Sentry (opcional)

```typescript
// En sentry.server.config.ts
Sentry.init({
  // ...
  integrations: [
    Sentry.consoleLoggingIntegration({
      levels: ['warn', 'error'], // Solo warn y error
    }),
  ],
})
```

## Span Metrics — Metricas Custom

Agregar metricas a spans existentes (no requiere setup extra):

```typescript
const span = Sentry.getActiveSpan()
if (span) {
  span.setAttribute('database.rows_affected', 42)
  span.setAttribute('cache.hit_rate', 0.85)

  // Multiples metricas
  span.setAttributes({
    'duels.active': activeDuels.length,
    'vrf.callback_ms': vrfDuration,
    'matchmaking.queue_size': queueSize,
  })
}
```

## Crons Monitoring

### Automatico (Vercel Cron Jobs)

Con `automaticVercelMonitors: true` en `withSentryConfig`, Sentry crea monitors para cada cron definido en `vercel.json`. Solo funciona con Pages Router.

### Manual (App Router / cualquier cron)

```typescript
import * as Sentry from '@sentry/nextjs'

// En la API route del cron job
export async function GET() {
  return Sentry.withMonitor(
    'renewal-alerts',
    async () => {
      const result = await RenewalAlertService.processAlerts()
      return Response.json({ success: true, data: result })
    },
    {
      schedule: { type: 'crontab', value: '0 9 * * *' },
      checkinMargin: 5,    // Tolerancia de llegada (min)
      maxRuntime: 10,       // Timeout (min)
      timezone: 'Europe/Madrid',
      failureIssueThreshold: 2,  // Alertar tras N fallos consecutivos
      recoveryThreshold: 1,      // Recuperar tras N exitos
    }
  )
}
```

Si el cron no ejecuta o excede `maxRuntime`, Sentry genera alerta.

## Session Replay — GDPR

Session Replay graba la sesion del usuario para reproducir errores. **CRITICO para GDPR**:

```typescript
Sentry.replayIntegration({
  maskAllText: true,       // Reemplaza texto con ****
  maskAllInputs: true,     // Reemplaza inputs (forms DNI, IBAN, email)
  blockAllMedia: true,     // No graba imagenes/video
  // Opcional: unmasking selectivo (solo si no hay PII)
  unmask: ['.safe-to-show'],
})
```

- `replaysOnErrorSampleRate: 1.0` — graba 100% de sesiones con error
- `replaysSessionSampleRate: 0` — NO graba sesiones normales (privacidad + cuota)

## AI Agent Monitoring

> Detalle completo en `references/ai-agent-monitoring.md`. Leer al implementar.

Sentry AI Agent Monitoring trackea pipelines AI: token usage, latency, tool calls, errors, agent-to-agent handoffs, MCP server tracking. Soporta OpenAI, Vercel AI SDK v6, Anthropic, LangChain.

```typescript
// Auto-instrumentacion: agregar openAIIntegration() a integrations[]
import { openAIIntegration } from '@sentry/nextjs'
Sentry.init({ integrations: [openAIIntegration()] }) // requiere tracesSampleRate > 0

// Manual: usar gen_ai.* semantic conventions
Sentry.startSpan({ op: 'gen_ai.invoke_agent', name: 'invoke_agent MyAgent',
  attributes: { 'gen_ai.request.model': 'gpt-4o', 'gen_ai.agent.name': 'MyAgent' },
}, async (span) => {
  const result = await myAgent.run()
  span.setAttribute('gen_ai.usage.input_tokens', result.usage.inputTokens)
  span.setAttribute('gen_ai.usage.output_tokens', result.usage.outputTokens)
})
```

Dashboard: Sentry UI → Insights → AI → Agents (executions, model cost, tool calls, errors).

## Produccion Checklist

- [ ] DSN configurado en Vercel env vars
- [ ] `tunnelRoute: '/monitoring'` (evita ad-blockers)
- [ ] `ignoreErrors` con patrones ruidosos
- [ ] Session Replay con `maskAllText` + `maskAllInputs` + `blockAllMedia` (GDPR)
- [ ] `tracesSampleRate: 0.1` en produccion
- [ ] `enableLogs: true` en client + server configs
- [ ] `widenClientFileUpload: true` (source maps completos)
- [ ] `sourcemaps.filesToDeleteAfterUpload` configurado (no exponer .map en prod)
- [ ] `_experimental.vercelCronMonitoring: true` (cron monitoring experimental, 10.44+)
- [ ] `treeshake.removeDebugLogging: true` (bundle size)
- [ ] `Sentry.setUser()` en login
- [ ] Error boundary `src/app/error.tsx`
- [ ] Logger integrado con `Sentry.captureException`
- [ ] Alertas configuradas (error spike, new issue, cron failure)
- [ ] Source maps verificados en Sentry UI (stack traces legibles)

## Anti-Patrones

```typescript
// MAL: tracesSampleRate 1.0 en produccion (volumen + coste)
tracesSampleRate: 1.0
// BIEN: 0.1 (10%) — suficiente para detectar tendencias

// MAL: Session Replay sin masking (viola GDPR)
Sentry.replayIntegration()
// BIEN: maskAllText: true, blockAllMedia: true

// MAL: capturar TODOS los errores manualmente
catch (e) { Sentry.captureException(e) }
// BIEN: Sentry auto-captura. Solo manual para contexto extra

// MAL: no usar tunnelRoute (ad-blockers bloquean ingest.sentry.io)
// BIEN: tunnelRoute: '/monitoring'

// MAL: DSN en .env commiteado
// BIEN: solo en .env.local y Vercel env vars

// MAL: ignoreErrors vacio (inbox lleno de ruido)
// BIEN: filtrar ResizeObserver, AbortError, chunk loading

// MAL: replaysSessionSampleRate alto (graba todo, mucha cuota)
replaysSessionSampleRate: 0.1  // 10% de sesiones normales
// BIEN: 0 normal, 1.0 solo en error

// MAL: sendDefaultPii en client (v10+ no incluye IP por defecto — bien para GDPR)
Sentry.init({ sendDefaultPii: true }) // Solo si necesitas IP explicitamente
// BIEN: omitir sendDefaultPii (privacidad por defecto)

// MAL: console.error/warn en codigo GDPR-critical (llegan a Sentry como breadcrumbs sin tags/filtrado)
console.error('[consent] Unexpected error:', err)
// BIEN: reportClientError/reportClientWarning con domain+action tags para observabilidad estructurada
// Descubierto: enterprise-review 2026-02-27. Ver: src/lib/report-client-error.ts
```

## Arbol de Decision

```
¿Que necesitas?
├─ Capturar error con contexto → Sentry.captureException(e, { tags, extra })
├─ Log estructurado buscable → Sentry.logger.info('msg', { attrs })
├─ Medir custom metric → span.setAttribute('key', value)
├─ Monitor cron job → Sentry.withMonitor('slug', fn, config)
├─ Reproducir error visualmente → Session Replay (auto con replaysOnErrorSampleRate)
├─ Ver trace completo de request → Performance → trace view (auto con tracesSampleRate)
└─ Monitorear AI/LLM → openAIIntegration() o gen_ai.* spans (ver references/ai-agent-monitoring.md)
```

## Mapa de Contenido

| Recurso | Descripcion | Cuando leer |
|---------|-------------|-------------|
| Skill `monitoring-observability` | SLI/SLO/SLA, Vercel Analytics, Speed Insights, health check | Setup completo de observabilidad |
| Skill `logging-best-practices` | Wide events, canonical log lines | Disenar logging strategy |
| `references/alerting-strategy.md` de monitoring-observability | Alertas por severidad P0-P3 | Configurar alertas Sentry |
| `references/ai-agent-monitoring.md` | AI Agent Monitoring detallado: setup, gen_ai.* attrs, dashboard, MCP | Implementar AI agent monitoring |

## Anti-patrones

- **NO poner `connection()` ni auth dentro del callback de `withMonitor`** — Descubierto en enterprise-review 2026-03-01.
  Sentry marca check-in `in_progress` antes de ejecutar el callback. Si auth o connection() estan dentro, requests no autenticados consumen check-in slots y el monitor muestra falsos `in_progress`. Fix: `await connection()` + `verifyCronAuth()` ANTES de `withMonitor()`, solo business logic dentro del callback. Ver: `src/app/api/cron/renewal-alerts/route.ts`
