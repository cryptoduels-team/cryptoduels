---
name: sentry
description: Sentry p
> **Forward-compat import** (10.73.0): cambiar import { withSentryConfig } from '@sentry/nextjs' a import { withSentryConfig } from '@sentry/nextjs/config' en 
ext.config.ts. El import actual sigue funcionando pero emite deprecation warning. v11 eliminara el import legacy. ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0))ara Next.js 16 â€” error tracking, performance, structured logging, crons, Session Replay, span metrics, AI monitoring, y produccion. Use when setting up Sentry, capturing errors, adding structured logs, configuring cron monitors, setting up performance tracing, configuring Session Replay with GDPR, or debugging production issues. Triggers on Sentry, captureException, Sentry.logger, sentry-crons, Session-Replay, tracesSampleRate, span-metrics, sentry-setup, error-boundary-sentry, tunnelRoute, withSentryConfig, source-maps, sentry-alerts, ai-agent-monitoring.
trigger: "cuando configures Sentry, captures errores, structured logs, cron monitors, o Session Replay"
scope: shared
auto_invoke:
  - "configurar Sentry"
  - "capturar errores/exceptions"
  - "implementar structured logging Sentry"
  - "configurar Session Replay/crons"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---
## Context Economy
> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/config-files.md` â€” load only when setting up Sentry from scratch or copying config file contents
> - `references/ai-agent-monitoring.md` â€” load only when setting up Sentry monitoring for AI agents or LLM tracing
> - `references/worker-node-instrumentation.md` â€” load only when instrumentando `apps/worker` (Node.js, no Next.js): AsyncLocalStorage, WS trace propagation, viem RPC spans, graceful shutdown
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.
> Verificado: 2026-09-08. `@sentry/nextjs` v**10.73.0** (Ãºltima release: 2026-08-31). v10 breaking: OTel v2 (bajo el capo), FID removido (INP lo reemplaza), privacy-by-default IP (basado en `sendDefaultPii`â†’`dataCollection`), `queryParams`â†’`urlQueryParams` (10.67.0). Migracion v9â†’v10: 8 breaking changes menores. Si `dataCollection.userInfo` no esta explÃ­citamente true, Sentry NO recolecta IP â€” comportamiento desde v10.57.
>

> **Deltas 10.70.x → 10.71.x** (refresh 2026-08-25):
> - **`enableLogs` default `true`** — la opcion `enableLogs` ahora es `true` por defecto, asi que Sentry Logs funciona sin opt-in manual. Nada se captura a menos que llames `Sentry.logger.*` o agregues una log-forwarding integration (`consoleLoggingIntegration`, `pinoIntegration`, winston transport). Puedes setear `enableLogs: false` para opt-out. La production checklist de la skill que pone `enableLogs: true` ahora es redundante (ya es default por defecto). ([source](https://github.com/getsentry/sentry-javascript/pull/23311))
> - **`scope.clear()` deprecated** — marcado como `@deprecated` ahead de su removal en v11. Reemplazo recomendado: re-inicializar el SDK o usar `withScope`/`withIsolationScope` (JSDoc-only, no runtime change en v10). ([source](https://github.com/getsentry/sentry-javascript/pull/23231))
> - **Bound child span tracking en long-lived spans** — fix para spans de larga duracion (VRF callbacks, duel resolution). Child spans que empiezan despues de `parent.end()` pero antes de `root.end()` ahora se tracking correctamente. Mejora precision de metricas `duel.total_resolution_ms` y `vrf.callback_ms`. ([source](https://github.com/getsentry/sentry-javascript/pull/23406))
> - **Hono `captureException` desde scope** — Hono ahora usa `captureException` del scope, no del Client. Mejora traceabilidad en edge functions Hono. ([source](https://github.com/getsentry/sentry-javascript/pull/23280))
> - **Supabase PostgREST headers** — ahora lee headers de `Headers` instances correctamente. ([source](https://github.com/getsentry/sentry-javascript/pull/23241))
> - **e2e app OTel user-owned** — nuevo e2e app para OpenTelemetry user-owned (no aplica a CryptoDuels, ya usa `@vercel/otel`). ([source](https://github.com/getsentry/sentry-javascript/pull/23278))
>

> **Deltas 10.71.x -> 10.73.0** (refresh 2026-09-08):
> - **@sentry/nextjs/config import path** (10.73.0): withSentryConfig ahora importable desde @sentry/nextjs/config -- el import path al que se mueve en v11. El import actual (@sentry/nextjs) sigue funcionando pero emite deprecation warning. Migracion forward-compat recomendada: cambiar import { withSentryConfig } from '@sentry/nextjs' a import { withSentryConfig } from '@sentry/nextjs/config' en 
ext.config.ts. ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0))
> - **AI integrations -- caller-handled errors** (10.72.0): errores en integraciones AI que son caller-handled ya no se double-reportan. Antes, si tu codigo capturaba un error de OpenAI y lo re-lanzabas, Sentry lo capturaba dos veces (una por el SDK, una por tu handler). Ahora el SDK detecta que ya fue manejado. ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.72.0))
> - **OpenAI v7 auto-instrumentation** (10.72.0): openAIIntegration() ahora soporta OpenAI SDK v7 (auto-instrumentacion de completions, embeddings, fine-tuning). Relevante si se usa OpenAI para game AI o chess engine analysis. ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.72.0))
> - **shouldHandleError deprecated** (10.73.0): deprecated en setupExpressErrorHandler/setupFastifyErrorHandler. Sin impacto CryptoDuels (Next.js, no Express/Fastify). ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0))
> - **TLS CA change** (Aug 26, 2026): Sentry migra a Let's Encrypt y Google Trust Services en Feb 2027. Solo relevante si self-hosting Sentry. ([source](https://sentry.io/changelog/we-re-changing-our-tls-certificate-authority-in-february-2027/))
> **Deltas 10.69.x â†’ 10.70.x** (refresh 2026-08-11):
> - **MCP SDK v2 stable** â€” `instrumentStateGraph` API para LangGraph, stable MCP integration con SDKs de IA ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0))
> - **Meriyah standalone build fix** para next.js standalone output â€” errores de parsing en builds standalone ahora resueltos ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0))
> - **Cross-realm error handling** â€” errors de otros JS realms (web workers, iframes, Service Workers) ahora capturados automaticamente â€” no necesitas try-catch manual para estos casos ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0))
> - **beforeSend sampling fix** â€” sampling de errores se aplica DESPUÃ‰S de `beforeSend` (antes se aplicaba antes, causando que errores pre-filtrados afectaran la muestra) ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0))
> - **Hono `originalException` hint** â€” el framework Hono ahora pasa el error original como hint para mejor traceabilidad ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0))
>
> **Deltas 10.68.x â†’ 10.69.x** (refresh 2026-08-04):
> - 10.68: **Dataloader span attributes** (`cache.key`), Redis `cache.remove` operations; Bun SDK `initWithoutDefaultIntegrations`/`getDefaultIntegrationsWithoutPerformance`; Bun SDK auto-instrumentation for Workers AI; Cloudflare Workers AI binding auto-instrument; Replay `stop({ flush: false })` skip final flush ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.68.0))
> - 10.69: Cloudflare `instrumentAgentWithSentry` (Agents SDK auto-instrument con `@callable` RPC spans, conversationId auto-setting) â€” NO aplica a CryptoDuels (Vercel), Spotlight integration for local dev ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.69.0))
>
> **Deltas Jul 2026 (refresh 2026-07-28)**:
> - **Log Pinning** (Jul 21): pin log lines while debugging â€” marca logs importantes para acceso rapido desde el debugger
> - **Redesigned Conversations view** (Jul 21): redesigned Conversations detail page under Explore > Conversations â€” follow every message, tool call, model response
> - **Issue stream sorting "Recommended"** (Jul 21): default sort surfaces issues that need attention, personalized
> - **Seer supports GitLab** (Jul 21): root cause analysis and MRs with proposed fix â€” GA
> - **Seer â†’ Copilot handoff** (Jun 30): Seer analiza la issue, pasa findings a Copilot agent que escribe y abre el fix PR â€” GA para todos los planes de Copilot
> - **Snapshots (beta)** (Jun 11): diff screenshots por commit, bloquear PR si hay cambios visuales, usar snapshots como contexto para AI agents
> - **Issue grouping mejorado** (Jun 12): 20% menos duplicados, halves incorrect merges â€” nuevo modelo de grouping
> - **AI Code Review** (producto nuevo): Seer producto para revision de codigo con AI
> - **Agent Tracing** (GA): product page en sentry.io â€” tracing para AI agents
> - **Heatmaps for Application Metrics** (Jul 16): visualizaciones de heatmap para metrics de aplicacion
> - **Dashboards with equations** (Jul 7): Custom Dashboards soportan ecuaciones para Application Metrics
> - **Low-Value Spans (beta)** (Jul 8): detecta high-volume, low-signal spans para reducir ruido y coste
> - **Sentry MCP Server** (mcp.sentry.dev): acceso programÃ¡tico a Sentry via MCP protocol
> - **Log structure best practices** (Jul 21 blog): stable names, scalar attrs, dot-notation scoped keys, primitive values
>
> **Deltas 10.53.1 â†’ v10.67.x** (refresh 2026-07-21):
> - 10.54: **`dataCollection` client option introduced** (reemplaza `sendDefaultPii`); array attributes en spans/logs/metrics; `fetchStreamPerformanceIntegration` GA reemplaza `trackFetchStreamPerformance` ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0))
> - 10.55: `@sentry/hono` stable; `@sentry/tanstackstart-react` beta; TanStack Start distributed tracing ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.55.0))
> - 10.56: Deno Redis integration (redis + ioredis); ioredis tracing channels; `WeakRef` Span-Scope circular refs ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.56.0))
> - 10.57: **`sendDefaultPii` deprecated** (removed in v11), replaced by `dataCollection`; `dataCollection.userInfo` defaults to `true` when `dataCollection` provided; Angular 22; PostgresJs duplicate span fix; Turbopack `__SENTRY_SERVER_MODULES__` lazy read fix ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.57.0))
> - 10.58â€“v10.69: **Orchestrion-based native tracing** para Express, AWS SDK, Redis, Kafka, MySQL, Postgres, Prisma, LangChain, OpenAI, Anthropic, Google GenAI, Vercel AI, React Router, Remix; Bun SDK; SvelteKit 3 support; deferred segment-span capture; `dataCollection.databaseQueryData` para Supabase filters; `dataCollection.graphQL`; Redis cache operations ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.58.0, 10.60.0, 10.64.0, 10.66.0, 10.67.0, 10.68.0, 10.69.0))
>
> **CRITICAL â€” Breaking en v11 (migration plan, ver 11.0.0-alpha.0):**
> - `sendDefaultPii` â†’ `dataCollection` (v10.57, eliminado en v11). `dataCollection: {}` tiene defaults MAS permisivos que `sendDefaultPii: false` â€” debes opt-out explÃ­citamente para mantener misma privacidad ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.57.0))
> - `trackFetchStreamPerformance` option removed â†’ `fetchStreamPerformanceIntegration()` ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0))
> - `@sentry/tanstackstart` â†’ `@sentry/tanstackstart-react` ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.66))
> - `@sentry/node-core` package **removido en v11** ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.66))
> - `@sentry/node-core` **removido completamente** en v11-alpha â€” migrar a `@sentry/node` directly ([source](https://github.com/getsentry/sentry-javascript/blob/11.0.0-alpha.0/MIGRATION.md))
> - Node SDK usa `SentryTracerProvider` por defecto (no OTel completo) â€” opt out con `openTelemetryBasicTracerProvider: true` ([source](https://github.com/getsentry/sentry-javascript/releases/tag/10.64))
> - **`enableLogs` removed** (v11-beta.1): la opcion `enableLogs` se elimina -- logging se activa por uso (si llamas `Sentry.logger.*`, se activa automaticamente). No requiere config. CryptoDuels: si usas `enableLogs: true`, eliminarlo. ([source](https://github.com/getsentry/sentry-javascript/blob/11.0.0-beta.1/MIGRATION.md))
> - **eforeSendTransaction/ignoreTransactions no-op** (v11-beta.1): estas opciones se vuelven no-op. Usar eforeSendSpan + ignoreSpans en su lugar. ([source](https://github.com/getsentry/sentry-javascript/blob/11.0.0-beta.1/MIGRATION.md))
> - **enableOpenTelemetrySetup** (v11-beta.1): sustituye a skipOpenTelemetrySetup con semantica invertida (true = habilitar, no skip). ([source](https://github.com/getsentry/sentry-javascript/blob/11.0.0-beta.1/MIGRATION.md))
> - **Node min 20.19.0, TS min 5.0.4** (v11-beta.1): requisitos minimos actualizados. ([source](https://github.com/getsentry/sentry-javascript/blob/11.0.0-beta.1/MIGRATION.md))
>
> **Plan migration v10â†’v11:**
> 1. Reemplazar `@sentry/node-core` â†’ `@sentry/node` (si existe)
> 2. Migrar `sendDefaultPii` â†’ `dataCollection:` granular en cada config (client/server/edge)
> 3. Actualizar `trackFetchStreamPerformance` option â†’ `fetchStreamPerformanceIntegration()`
> 4. Reemplazar `@sentry/tanstackstart` â†’ `@sentry/tanstackstart-react`
> 5. Testing: verificar que `dataCollection: { userInfo: false, ... }` mantiene misma privacidad
> 6. No breaking en el flow principal de CryptoDuels (solo refactoring de config)
> 7. Eliminar enableLogs: true (ya es default por uso en v11, removed como option)
> 8. Migrar beforeSendTransaction a beforeSendSpan + ignoreTransactions a ignoreSpans
> 9. Cambiar skipOpenTelemetrySetup a enableOpenTelemetrySetup (semantica invertida)
> 10. Verificar Node >= 20.19.0 y TypeScript >= 5.0.4
# Sentry â€” Next.js 16
## Contexto CryptoDuels
```
SDK: @sentry/nextjs ^10.73.0 / @sentry/node ^10.73.0 (v10 usa OpenTelemetry v2 internamente; usa SentryTracerProvider por defecto)
Verificado: 2026-09-08 (actualizado: 10.71→10.73.0)
Stack: Next.js 16.2.6 App Router (frontend), Node.js 20+ worker (backend), Solidity 0.8.28 contracts (Ronin)
Auth: SIWE (Sign-In with Ethereum, EIP-4361)
Monorepo: Turborepo (apps/web, apps/worker, contracts, packages/shared)
Privacy: maskAllText + maskAllInputs + blockAllMedia (wallet addresses = PII); dataCollection granular (userInfo, httpBodies, httpHeaders, cookies, urlQueryParams)
Budget: Free tier (5K errors/mes, 50 replays) | Team $26/mes (50K errors, 5M spans, 50 replays) | Business $80/mes
SDK features: @sentry/nextjs/config forward-compat import, AI integrations no double-report, OpenAI v7 auto-instrumentation, MCP SDK v2 stable, cross-realm error handling, meriyah standalone fix, beforeSend post-filter sampling, Hono originalException hint, enableLogs default true, scope.clear() deprecation, bound child span tracking
```
### Tags estÃ¡ndar de CryptoDuels
Tags compartidos en toda la app (setear en `Sentry.init` o en el isolation scope de cada request):
```typescript
// NUNCA full address â€” truncar a prefijo EIP-55 (privacidad + trazabilidad)
const addressTag = address ? `${address.slice(0, 6)}â€¦${address.slice(-4)}` : 'anon'
Sentry.getIsolationScope().setTags({
  player_address: addressTag,   // e.g. "0xAbCdâ€¦1234" â€” identificable, no PII completo
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev',
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
})
```
### Errores especÃ­ficos de CryptoDuels (tags + contexto)
Los errores del dominio se etiquetan con `tags` especÃ­ficos para alertas y triage rÃ¡pido:
| Dominio | Tag tÃ­pico | Cuando capturar manualmente |
|---------|-----------|------------------------------|
| Smart contracts (viem) | `module: 'contracts', error_kind: 'ContractFunctionRevertedError'` | `beforeSend` desencripta `reason` del revert (custom errors) |
| SIWE auth | `module: 'auth', error_kind: 'siwe_verification_failed'` | nonce reuse, signature mismatch, address mismatch |
| WebSocket | `module: 'ws', error_kind: 'protocol_violation'` | Mensajes invÃ¡lidos, auth post-connect timeout, heartbeat fail |
| Operator wallet | `module: 'operator', error_kind: 'nonce_drift' \| 'rpc_timeout'` | Tx replacement, EIP-1559 underpriced |
| VRF callback | `module: 'vrf', error_kind: 'callback_late' \| 'duel_already_resolved'` | Late callbacks tras `cancelDuel` |
| Matchmaking | `module: 'matchmaking', error_kind: 'queue_corruption'` | Player en 2 colas simultÃ¡neas, mutex expired |
```typescript
// Ejemplo: filtrar y enriquecer ContractFunctionRevertedError de viem
import { ContractFunctionRevertedError } from 'viem'
Sentry.init({
  // ...
  beforeSend(event, hint) {
    const err = hint.originalException
    if (err instanceof ContractFunctionRevertedError) {
      event.tags = { ...event.tags, error_kind: 'ContractFunctionRevertedError' }
      event.extra = { ...event.extra,
        revert_reason: err.data?.errorName,
        revert_args: JSON.stringify(err.data?.args ?? []),
      }
    }
    return event
  },
})
```
## beforeSend â€” Filtros CryptoDuels
`beforeSend` corre Ãºltimo, antes de enviar. Dos responsabilidades: (1) redactar claves/firmas, (2) serializar BigInt â€” Sentry usa `JSON.stringify` internamente y BigInt lanza `TypeError`.
```typescript
// sentry.server.config.ts â€” mismo bloque en instrumentation-client.ts (frontend)
const SENSITIVE = ['OPERATOR_PRIVATE_KEY', 'privateKey', 'signature', 'signedMessage']
function sanitize(obj: unknown): unknown {
  if (typeof obj === 'bigint') return obj.toString()
  if (!obj || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) return obj.map(sanitize)
  return Object.fromEntries(
    Object.entries(obj as Record<string, unknown>).map(([k, v]) => [
      k,
      SENSITIVE.some(s => k.toLowerCase().includes(s.toLowerCase())) ? '[REDACTED]' : sanitize(v),
    ])
  )
}
Sentry.init({
  beforeSend(event) {
    if (event.extra) event.extra = sanitize(event.extra) as typeof event.extra
    if (event.contexts) event.contexts = sanitize(event.contexts) as typeof event.contexts
    return event
  },
})
```
## CRITICAL: `sendDefaultPii` â†’ `dataCollection` Migration (BREAKING en v11)
> **v10.57**: `sendDefaultPii` deprecated, reemplazado por `dataCollection` (eliminado en v11).
> **v10.54**: `dataCollection` introduced como reemplazo granular de `sendDefaultPii`.
>
> **âš ï¸ Trampa de defaults**: `dataCollection: {}` tiene defaults MAS permisivos que `sendDefaultPii: false`.
> Si no especificas explÃ­citamente quÃ© recolectar, Sentry recolectarÃ¡ IP, headers, cookies, query params, etc.
> `dataCollection.userInfo` default a `true` cuando `dataCollection` se proporciona (v10.57).
>
> [source v10.54](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0) Â·
> [source v10.57](https://github.com/getsentry/sentry-javascript/releases/tag/10.57.0)
**ConfiguraciÃ³n actual (pre-v11):**
```typescript
// OpciÃ³n A: sendDefaultPii:false (deprecated, funciona pero genera warning)
Sentry.init({ sendDefaultPii: false })
// OpciÃ³n B (RECOMENDADA): dataCollection granular â€” opt-out explÃ­cito
Sentry.init({
  dataCollection: {
    userInfo: false,           // NO recolectar IP, browser, OS
    httpBodies: false,         // NO body de requests
    httpHeaders: false,        // NO headers (incluye cookies, auth)
    cookies: false,            // NO cookies
    urlQueryParams: false,     // NO query params (v10.67.0+, renamed from queryParams)
  },
})
```
**Campos de `dataCollection` disponibles:**
| Campo | Default con `dataCollection` | CryptoDuels | Descripcion |
|-------|-----------------------------|-------------|-------------|
| `userInfo` | `true` | `false` | IP, browser, OS, locale |
| `httpBodies` | `true` | `false` | Request/response body |
| `httpHeaders` | `true` | `false` | Headers (cookies, auth tokens) |
| `cookies` | `true` | `false` | Cookies del request |
| `urlQueryParams` | `true` | `false` | Query string parameters (renamed from `queryParams` en v10.67.0) |
**Otras opciones de `dataCollection` (v10.66+):**
| Campo | Descripcion | CryptoDuels |
|-------|-------------|-------------|
| `databaseQueryData` | Query data de DB (Supabase filters, Prisma query) | `false` â€” no necesita PII de queries |
| `graphQL` | GraphQL query + variables | `false` â€” los datos de duelos no van a Sentry |
**Migracion paso a paso:**
1. Reemplazar `sendDefaultPii: false` â†’ `dataCollection: { userInfo: false, httpBodies: false, httpHeaders: false, cookies: false, urlQueryParams: false }` (v10.67.0+ renombrado de `queryParams`)
2. Verificar que los warnings de deprecated no aparecen en dev
3. Planificar migracion completa antes de actualizar a Sentry v11
## Orchestrion-Based Native Tracing (v10.58+)
> Integracion automatica de tracing para frameworks y librerias via [Orchestrion](https://github.com/getsentry/sentry-javascript/tree/main/packages/orchestrion).
> No requiere config manual â€” detecta los paquetes instalados y aplica instrumentation automatica.
>
> [source v10.58](https://github.com/getsentry/sentry-javascript/releases/tag/10.58.0) Â·
> [source v10.60](https://github.com/getsentry/sentry-javascript/releases/tag/10.60.0) Â·
> [source v10.64](https://github.com/getsentry/sentry-javascript/releases/tag/10.64.0) Â·
> [source v10.67](https://github.com/getsentry/sentry-javascript/releases/tag/10.67.0)
**Integraciones disponibles:**
| Paquete | Integracion | Descripcion |
|---------|-------------|-------------|
| `express` | Express tracing | Routes, middleware, error handling |
| `@prisma/client` | Prisma tracing | SQL queries, query duration |
| `ioredis` / `redis` | Redis tracing | Commands, latency |
| `@aws-sdk/*` | AWS SDK tracing | S3, DynamoDB, SQS, etc. |
| `kafkajs` | Kafka tracing | Producers, consumers |
| `mysql2` / `pg` | MySQL / Postgres tracing | Query instrumentation |
| `langchain` / `langgraph` | LangChain tracing | Agent steps, tool calls |
| `@anthropic-ai/sdk` | Anthropic tracing | Messages, tokens, latency |
| `openai` | OpenAI tracing | Completions, embeddings |
| `@google/generative-ai` | Google GenAI tracing | Model calls, tokens |
| `@verel/sdk` | Vercel AI tracing | AI SDK integrations |
**URL attributes standardization** (v10.65+): routing spans now use `url.template`, `url.path`, `url.full` consistently across all frameworks. HTTP server spans also have `http.route` with parameterized routes.
**`http.route` attribute** (v10.68+): HTTP server spans now include `http.route` with parameterized routes (e.g. `/duels/:id` instead of `/duels/123`).
**Dataloader span attributes** (v10.68+): Dataloader spans now include `cache.key` attribute. Redis operations captured as `cache.remove` for delete operations.
**Para CryptoDuels:** si se instalan paquetes como Prisma, ioredis, o SDKs de AI, la instrumentation se aplica automaticamente sin config extra.
**Node SDK â€” cambio de tracer (v10.64):**
El Node SDK ahora usa `SentryTracerProvider` por defecto (minimal) en lugar del OTel completo. Para volver al comportamiento anterior:
```typescript
Sentry.init({
  openTelemetryBasicTracerProvider: true, // OTel completo (no recomendado)
})
```
## `fetchStreamPerformanceIntegration` (v10.54+)
> Reemplaza la deprecated `trackFetchStreamPerformance` option. Permite tracking de performance de streamed responses (SSE, streaming API, etc.).
>
> [source v10.54](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0)
```typescript
import { fetchStreamPerformanceIntegration } from '@sentry/nextjs'
Sentry.init({
  integrations: [
    fetchStreamPerformanceIntegration(),
  ],
})
```
## AI Agent Monitoring â€” GA (v10.54+)
> Sentry AI Agent Monitoring trackea pipelines AI: token usage, latency, tool calls, errors, agent-to-agent handoffs, **MCP server tracking GA**.
> Soporta OpenAI, Vercel AI SDK v6, Anthropic, Google GenAI, LangChain, LangGraph, Pydantic AI, OpenAI Agents SDK â€” auto-detecta el SDK instalado.
>
> [source v10.54](https://github.com/getsentry/sentry-javascript/releases/tag/10.54.0)
```typescript
// Auto-instrumentacion: agregar openAIIntegration() a integraciones[]
import { openAIIntegration } from '@sentry/nextjs'
Sentry.init({ integrations: [openAIIntegration()] }) // requiere tracesSampleRate > 0
```
Dashboard: Sentry UI â†’ Insights â†’ AI â†’ Agents (executions, model cost, tool calls, errors).
Detalles completos en [`references/ai-agent-monitoring.md`](references/ai-agent-monitoring.md).
## MCP SDK v2 â€” Stable (10.70+)
> **MCP SDK v2 estable** con `instrumentStateGraph` API para LangGraph. Integracion estable de MCP (Model Context Protocol) con Sentry â€” auto-instrumenta tool calls, prompt retrievals, resource access de servers MCP. Diferente del MCP Server de Sentry (que es el proxy MCP de Sentry mismo); este es el SDK para instrumentar TU propio MCP server.
>
> [source 10.70](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)
**instrumentStateGraph API** (para LangGraph / LangChain agents):
```typescript
import { instrumentStateGraph } from '@sentry/langgraph'
import { StateGraph } from '@langchain/langgraph'
export const graph = instrumentStateGraph(new StateGraph(myState), {
  attributes: { 'agent.name': 'GameAI' },
})
```
**Relevante para CryptoDuels:** si se construye un game AI agent con LangGraph (ej. chess engine analysis, game strategy), `instrumentStateGraph` da traceabilidad completa: decisiones, tool calls, errores mapeados a Sentry en tiempo real.
## Cross-Realm Error Handling (10.70+)
> Sentry 10.70 ahora captura errores que ocurren en **otros JS realms** â€” web workers, iframes, Service Workers. Antes era necesario wrappear manualmente con try-catch o handlers custom.
>
> [source 10.70](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)
**Cambio practico para CryptoDuels:** si usas Service Workers para PWA (manifest, offline fallback), errores de red o parsing en el SW ahora se capturan automaticamente. No necesitas `self.addEventListener('error', ...)` manual para reportarlos a Sentry.
**Caso documentado:** web workers que ejecutan logic de juego (ej. chess engine en background) â€” errores previos se perdian, ahora aparecen en Sentry con stack trace completo.
## Middleware Wrappers â€” No hacer tracing (10.70 fix, PR #22904)
> **Cambio critico**: Sentry 10.70 remove tracing de middleware wrappers. Antes, wrappear middleware Next.js con los wrappers de Sentry creaba spans duplicados (double-instrumentation). A partir de 10.70, los middleware wrappers NO generan traza automaticamente.
>
> [source 10.70 PR #22904](https://github.com/getsentry/sentry-javascript/pull/22904)
**Behavior en instrumentation.ts (App Router):**
```typescript
// instrumentation.ts
import * as Sentry from '@sentry/nextjs'
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config')
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config')
  }
}
// Sentry auto-attaches onRequestError a middleware handlers
// NO envolver middleware en spans manualmente
export const onRequestError = Sentry.captureRequestError
```
**Relevante para CryptoDuels:** si tienes middleware en `proxy.ts` con `resend`/`NextResponse`, NO lo envuelvas en `Sentry.startSpan`. El SDK se encarga. Duplicar span infla el span count sin valor â€” 10.70 previene double-instrumentation automaticamente.
## Hono `originalException` Hint (10.70, PR #22990)
> Hono ahora pasa el error original como `originalException` en `hint`, mejorando la traceabilidad de errores en handlers Hono.
>
> [source 10.70 PR #22990](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)
**Impacto para CryptoDuels:** si se usa Hono para edge functions, los errores incluyen `hint.originalException` en `beforeSend`, facilitando extraction de causa raiz.
## beforeSend â€” Sampling Post-Filter (10.70 fix, PR #22819)
> **Cambio critico**: Sentry 10.70 aplica `sampled` decision DESPUES de `beforeSend`. Antes, el sampling se aplicaba antes del filtrado, causando que eventos pre-filtrados (retornados como `null`) afectaran la muestra pero no aparecieran en Sentry.
>
> [source 10.70 PR #22819](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)
**Impacto para CryptoDuels:** si tu `beforeSend` filtra eventos (ej. sanitizacion de PII, `SENSITIVE` array), ahora `tracesSampleRate` refleja la muestra REAL de eventos post-filtro. El comportamiento es CORRECTO â€” la tasa de muestra se aplica al pool de eventos que realmente se envian.
Si tenias `tracesSampleRate: 0.1` y `beforeSend` filtraba el 50% de eventos, ahora veras ~10% POST-filtro (antes ~5%, pero se median como 10% porque el sampling se aplicaba antes del filtro).
## Releases â€” Vercel + Railway
Sentry asocia errores a releases para regressions y commit blame. El SDK autodetecta la release desde el commit SHA si no la defines explÃ­citamente.
```typescript
// Estrategia recomendada: dejar autodetectar en Vercel (VERCEL_GIT_COMMIT_SHA)
// y pasar explÃ­citamente en Railway
Sentry.init({
  release: process.env.SENTRY_RELEASE
    ?? process.env.VERCEL_GIT_COMMIT_SHA
    ?? process.env.RAILWAY_GIT_COMMIT_SHA,
})
```
**âš ï¸ Trampa Vercel + SemVer** ([Issue #65412](https://github.com/getsentry/sentry/issues/65412)): `SENTRY_RELEASE=cryptoduels@1.2.3` crea la release bien nombrada **pero sin commits asociados**. Usar SHA puro (`VERCEL_GIT_COMMIT_SHA`) o `cryptoduels@1.2.3+abc1234`. En Railway: `SENTRY_RELEASE=${RAILWAY_GIT_COMMIT_SHA}`.
Source maps: **NO commitear `*.map`** â€” el build plugin los sube y los elimina con `sourcemaps.filesToDeleteAfterUpload`. AÃ±adir a `.gitignore`: `**/.next/static/**/*.map`.
## Setup Rapido
```bash
npx @sentry/wizard@latest -i nextjs
```
El wizard genera 5 archivos. Ver [`references/config-files.md`](references/config-files.md) para el contenido completo. Cargar al configurar Sentry desde cero.
| Archivo | Runtime | Que hace |
|---------|---------|----------|
| `instrumentation-client.ts` | Browser | Error tracking + replay + vitals (reemplaza `sentry.client.config.ts` en Turbopack) |
| `sentry.server.config.ts` | Node.js | API routes + services |
| `sentry.edge.config.ts` | Edge | proxy.ts + edge functions |
| `instrumentation.ts` | Server | Register hook + onRequestError |
| `next.config.ts` | Build | Source maps + build options |
Opciones clave en `withSentryConfig`: `tunnelRoute: '/monitoring'`, `widenClientFileUpload: true`, `sourcemaps.filesToDeleteAfterUpload`, `treeshake.removeDebugLogging: true`, `_experimental.vercelCronMonitoring: true`.
Variables de entorno requeridas: `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`. El DSN NO es secreto; el auth token SI.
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
// En API routes / services â€” con tags y contexto
try {
  await processContract(data)
} catch (error) {
  Sentry.captureException(error, {
    tags: { module: 'contracts', action: 'process' },
    extra: { contractId: data.id, userId },
  })
  throw error // Re-throw â€” Sentry captura, handleServiceError formatea
}
// Breadcrumbs â€” contexto para debugging
Sentry.addBreadcrumb({
  category: 'contract',
  message: `State changed: ${oldState} â†’ ${newState}`,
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
### React 19 â€” `reactErrorHandler` + Custom Boundary
Ver [`references/config-files.md`](references/config-files.md) para ejemplos completos de `reactErrorHandler` (root-level hooks `onUncaughtError`/`onRecoverableError`) y `captureReactException` (Custom Error Boundary con `DuelArenaBoundary`).
**Regla clave**: usar solo `onUncaughtError` + `onRecoverableError` en `createRoot`; `onCaughtError` puede duplicar eventos si tambiÃ©n usas `error.tsx`. Verificar siempre con build de producciÃ³n â€” dev duplica callbacks al global handler.
## Sentry.logger â€” Structured Logging
Logs estructurados nativos en Sentry (requiere `enableLogs: true`). Los logs emitidos durante un span activo se vinculan automaticamente al trace (`sentry.trace.parent_span_id`) â€” click-through desde log â†’ trace completo.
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
> **v10.71: scope.clear() deprecated** - el metodo scope.clear() esta marcado como @deprecated ahead de removal en v11. Reemplazo: re-inicializar el SDK o usar withScope/withIsolationScope para scoping por request. JSDoc-only en v10, no cambios de runtime. ([source](https://github.com/getsentry/sentry-javascript/pull/23231))

### Scopes â€” Contexto jerarquico
```typescript
// Global: compartido en toda la app
Sentry.getGlobalScope().setAttributes({
  service: 'cryptoduels',
  version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
})
// Isolation: unico por request â€” truncar address (privacidad)
const addr = session.user.address
Sentry.getIsolationScope().setAttributes({
  player_address: `${addr.slice(0, 6)}â€¦${addr.slice(-4)}`,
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
// En src/lib/logger.ts â€” conectar fail() con Sentry
import * as Sentry from '@sentry/nextjs'
// Dentro del metodo fail():
if (error) {
  Sentry.captureException(error, {
    tags: { action: meta.action, path: meta.path },
  })
}
```
## Log Structure Best Practices (Jul 2026 blog)
Sentry publica guia oficial sobre como estructurar logs para maximo valor en debugging y query. [fuente: https://blog.sentry.io/structure-a-log/]
Patrones clave:
- **Event names**: `domain.action` en snake_case (ej. `duel.created`, `auth.login`, `payment.capture`)
- **Attribute keys**: dot-notation scoped (`payment.result`, `payment.amount_cents`, `user.id`) â€” cada key es una pregunta queryable
- **Primitivos solo**: strings, numbers, booleans, arrays de primitivos. NUNCA objetos anidados en attributes
- **Inline attributes**: no spreads ni helpers â€” cada log debe ser self-contained
- **Result field**: low-cardinality values (`succeeded`, `failed`, `retried`, `canceled`, `completed`) para visualizacion y grouping
- **Units en numericos**: `amount_cents` (no `amount`), `size_bytes` (no `size`)
- **No timing en logs**: timing va en spans, no en logs â€” logs son trace-connected con spans
Ejemplo de log bien estructurado (Sentry best practice):
```typescript
Sentry.logger.info('duel.created', {
  'duel.id': duelId,
  'duel.game_type': gameType,
  'duel.tier_id': tierId,
  'duel.entry_cents': entryAmount,
  'duel.result': 'pending',
  'player.address': `${playerAddress.slice(0, 6)}â€¦${playerAddress.slice(-4)}`,
})
```
Anti-patron (log mal estructurado):
```typescript
// MAL: nombre dinamico, objeto anidado, sin result field
Sentry.logger.info(`${player.name} created a ${gameName} duel`, { player: playerData, game: gameData })
```
### Console â†’ Sentry (opcional)
```typescript
// sentry.server.config.ts â€” captura warn/error de console automÃ¡ticamente
Sentry.init({ integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })] })
```
## Span Metrics â€” Metricas Custom
```typescript
const span = Sentry.getActiveSpan()
span?.setAttributes({
  'duels.active': activeDuels.length,
  'vrf.callback_ms': vrfDuration,
  'matchmaking.queue_size': queueSize,
})
```
### Low-Value Spans (beta, Jul 2026)
Sentry detecta automaticamente high-volume, low-signal spans para reducir ruido y coste. [fuente: https://sentry.io/changelog/new-issue-type-low-value-spans-beta/]
- Span con muchos resultados pero poco valor de debug (ej. `db.query` en loops grandes)
- Se marcan como `LOW_VALUE_SPAN` â€” no generan issues automaticamente
- **Relevante para CryptoDuels**: queries de `vault.balances()` en loops pueden generar low-value spans â€” Sentry los filtra automaticamente, ahorrando span bill
### Heatmaps for Application Metrics (Jul 2026)
Heatmap visualizaciones para Application Metrics. [fuente: https://sentry.io/changelog/heatmaps-for-application-metrics/]
- Nueva visualization para metrics de aplicacion â€” ver distribucion de valores en el tiempo
- **Relevante para CryptoDuels**: heatmaps de `duel.resolution_ms` para ver patrones de latencia
## MÃ©tricas crÃ­ticas de CryptoDuels
Wrappear flujos crÃ­ticos en spans con `op` semÃ¡ntico permite construir dashboards y alertas:
```typescript
// apps/worker â€” duel resolution latency (matchmaking â†’ DuelResolved event)
await Sentry.startSpan(
  {
    op: 'duel.resolution',
    name: `resolve duel ${duelId}`,
    attributes: { 'duel.id': duelId, 'duel.game_type': gameType, 'duel.tier': tierId },
  },
  async (span) => {
    const tMatch = Date.now()
    await operatorService.createDuel(player1, player2, gameType, tierId)
    span.setAttribute('duel.create_tx_ms', Date.now() - tMatch)
    const result = await waitForDuelResolved(duelId, { timeout: 60_000 })
    span.setAttributes({
      'duel.vrf_callback_ms': result.vrfMs,
      'duel.total_resolution_ms': Date.now() - tMatch,
      'duel.winner': result.winner,
    })
    return result
  }
)
```
SLO sugerido: p95 `duel.total_resolution_ms` < 30s; p99 < 60s. Con `tracesSampleRate: 0.1` en prod alcanza para el dashboard.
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
## Session Replay â€” GDPR
Session Replay graba sesiÃ³n para reproducir errores (NO es video â€” graba cambios DOM, lo cual permite scrubbing). ConfiguraciÃ³n: ver `instrumentation-client.ts` arriba.
- `replaysOnErrorSampleRate: 1.0` â€” graba 100% sesiones con error
- `replaysSessionSampleRate: 0` â€” NO graba sesiones normales (privacidad + cuota)
- `unmask: ['.safe-to-show']` â€” unmasking selectivo para elementos sin PII
### Nuevas features 2026
- **Rage clicks & dead clicks**: Sentry detecta automÃ¡ticamente clicks repetidos en el mismo elemento sin response (rage) y clicks que no producen ningÃºn efecto (dead). En CryptoDuels Ãºtil para detectar UX rota en botones de "Connect Wallet" o "Confirm Deposit".
- **Replay AI Summaries** (Early Adopter): Sentry genera resumen escrito con capÃ­tulos de la sesiÃ³n. Activar desde el proyecto en Sentry UI; coste extra.
- **Server-side scrubbing**: ademÃ¡s del masking client-side, Sentry escanea credit cards / SSN / API tokens en el server. No reemplaza al masking de Replay â€” capa adicional.
- **Acceso granular**: Business plan permite restringir quiÃ©n en el equipo ve replays (Ãºtil cuando hay PII potencial residual).
- **Replay `stop({ flush: false })`** (v10.68+): skip final flush when stopping replay, useful for error-only sampling where you want to avoid sending replay data on error-free sessions.
### CryptoDuels â€” flujo wallet protegido
```typescript
// instrumentation-client.ts â€” unmask selectivo en zonas seguras
Sentry.replayIntegration({
  maskAllText: true,
  maskAllInputs: true,
  blockAllMedia: true,
  // Whitelist: elementos sin PII, Ãºtiles para debugging
  unmask: ['.replay-safe', '[data-public]'],  // ej. botones del lobby, game-state UI
  // Block: zonas con wallet address / signature
  block: ['.wallet-address', '.siwe-signature'],
})
```
Importante: **`maskAllInputs: true` es OBLIGATORIO**. La connection-flow del SIWE usa inputs ocultos para el nonce y mensaje firmado â€” sin masking, esos valores quedan grabados en el replay.
## Snapshots â€” Visual Regression Beta (Jun 2026)
Diff screenshots por commit, bloquear PR si hay cambios visuales, usar como contexto para AI agents. [fuente: https://sentry.io/changelog/snapshots-available-beta/]
- Setup: Sentry UI â†’ Settings â†’ Snapshots â†’ activar beta. Cada commit genera screenshot; diff visible en PR de GitHub.
- PR blocking configurable; snapshots como contexto visual para Seer/Copilot root cause analysis.
- **Relevante para CryptoDuels:** detectar regressiones visuales en game UI, lobby, wallet flows antes de merge.
## AI Code Review (2026)
Seer analiza PRs y genera feedback basado en codebase contexto. Integracion con GitHub. Complementa revision humana.
- **Relevante para CryptoDuels:** puede detectar patrones inseguros, vulnerabilidades, y anti-patterns en los PRs de contracts y backend.
## Sentry MCP Server
Acceso programÃ¡tico a Sentry via MCP [mcp.sentry.dev/] para query errors, issues, traces, logs programÃ¡ticamente. Agentic workflows â€” Copilot agents, custom automation.
## Server Actions & Route Handlers
Ver ejemplos completos en [`references/config-files.md`](references/config-files.md).
- **`withServerActionInstrumentation`**: conecta traces clientâ†’server, adjunta formData. Necesario para Webpack; Turbopack auto-instrumenta en la mayorÃ­a de casos.
- **`wrapApiHandlerWithSentry`**: para Route Handlers que Sentry no captura automÃ¡ticamente.
- **User Feedback Widget**: `Sentry.feedbackIntegration({ colorScheme: 'dark', triggerLabel: 'Reportar problema' })` en `instrumentation-client.ts`.
## Produccion Checklist
- [ ] DSN configurado en Vercel env vars
- [ ] `tunnelRoute: '/monitoring'` (evita ad-blockers)
- [ ] `ignoreErrors` con patrones ruidosos
- [ ] `dataCollection: { userInfo: false, httpBodies: false, httpHeaders: false, cookies: false, urlQueryParams: false }` (privacidad, v10.57+ / urlQueryParams desde v10.67.0)
- [ ] Session Replay con `maskAllText` + `maskAllInputs` + `blockAllMedia` (GDPR)
- [ ] `tracesSampleRate: 0.1` en produccion
- [x] `enableLogs: true` ya es default (v10.71+) - solo setear `enableLogs: false` si NO quieres logs
- [ ] `widenClientFileUpload: true` (source maps completos)
- [ ] `sourcemaps.filesToDeleteAfterUpload` configurado (no exponer .map en prod)
- [ ] `_experimental.vercelCronMonitoring: true` (cron monitoring experimental, 10.44+)
- [ ] `withServerActionInstrumentation` en Server Actions crÃ­ticos (createDuel, withdraw)
- [ ] `feedbackIntegration()` si se quiere widget de reporte de bugs
- [ ] `treeshake.removeDebugLogging: true` (bundle size)
- [ ] `Sentry.setUser()` en login
- [ ] Error boundary `src/app/error.tsx`
- [ ] Logger integrado con `Sentry.captureException`
- [ ] Alertas configuradas (error spike, new issue, cron failure)
- [ ] Source maps verificados en Sentry UI (stack traces legibles)
## Anti-Patrones
| MAL | BIEN |
|-----|------|
| `tracesSampleRate: 1.0` en prod | `0.1` (10%) |
| `replayIntegration()` sin masking | `maskAllText: true, blockAllMedia: true` (GDPR) |
| `catch (e) { Sentry.captureException(e) }` en todo | Solo manual para contexto extra â€” auto-captura ya activa |
| Sin `tunnelRoute` | `tunnelRoute: '/monitoring'` (ad-blockers bloquean ingest.sentry.io) |
| DSN en `.env` commiteado | Solo en `.env.local` y Vercel env vars |
| `ignoreErrors: []` vacÃ­o | Filtrar ResizeObserver, AbortError, ChunkLoadError |
| `replaysSessionSampleRate: 0.1` | `0` normal, `1.0` solo en error |
| `sendDefaultPii: true` en client | `dataCollection: { userInfo: false }` (privacidad, v10.57+) |
| `dataCollection: {}` sin configurar campos | Especificar cada campo explicitamente â€” defaults son permisivos |
| `console.error` en cÃ³digo GDPR-crÃ­tico | `reportClientError/reportClientWarning` con domain+action tags â€” descubierto enterprise-review 2026-02-27 |
| `connection()` / auth DENTRO de `withMonitor` callback | `await connection()` + auth ANTES de `withMonitor()` â€” Sentry marca check-in `in_progress` antes de ejecutar el callback, causando falsos positivos â€” descubierto enterprise-review 2026-03-01 |
| `SENTRY_RELEASE` con SemVer puro en Vercel | Usar SHA (`VERCEL_GIT_COMMIT_SHA`) o `app@semver+sha7` â€” SemVer puro rompe commit association (Issue #65412) |
| Full wallet address en tags/extra (`0xAbCdEfâ€¦`) | Truncar: `${addr.slice(0,6)}â€¦${addr.slice(-4)}` â€” suficiente para correlacionar, no expone PII |
## Arbol de Decision
```
Â¿Que necesitas?
â”œâ”€ Capturar error con contexto â†’ Sentry.captureException(e, { tags, extra })
â”œâ”€ Log estructurado buscable â†’ Sentry.logger.info('msg', { attrs })
â”œâ”€ Medir custom metric â†’ span.setAttribute('key', value)
â”œâ”€ Monitor cron job â†’ Sentry.withMonitor('slug', fn, config)
â”œâ”€ Reproducir error visualmente â†’ Session Replay (auto con replaysOnErrorSampleRate)
â”œâ”€ Ver trace completo de request â†’ Performance â†’ trace view (auto con tracesSampleRate)
â””â”€ Monitorear AI/LLM â†’ openAIIntegration() o gen_ai.* spans (ver references/ai-agent-monitoring.md)
```
## Mapa de Contenido
| Recurso | Descripcion | Cuando leer |
|---------|-------------|-------------|
| Skill `monitoring-observability` | SLI/SLO/SLA, Vercel Analytics, Speed Insights | Setup observabilidad |
| Skill `logging-best-practices` | Wide events, canonical log lines | Disenar logging strategy |
| `references/alerting-strategy.md` | Alertas por severidad P0-P3 | Configurar alertas Sentry |
| `references/config-files.md` | 5 archivos config Next.js + React 19 + Server Actions | Setup desde cero |
| `references/ai-agent-monitoring.md` | AI Agent Monitoring: setup, `gen_ai.*`, dashboard, MCP servers | Implementar AI agent monitoring |
| `references/worker-node-instrumentation.md` | `@sentry/node`: AL, WS trace, viem RPC, graceful shutdown | Instrumentar `apps/worker` |
