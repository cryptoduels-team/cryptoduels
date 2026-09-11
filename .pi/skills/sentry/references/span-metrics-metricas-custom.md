# sentry — material de referencia

## Span Metrics — Metricas Custom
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
- Se marcan como `LOW_VALUE_SPAN` — no generan issues automaticamente
- **Relevante para CryptoDuels**: queries de `vault.balances()` en loops pueden generar low-value spans — Sentry los filtra automaticamente, ahorrando span bill
### Heatmaps for Application Metrics (Jul 2026)
Heatmap visualizaciones para Application Metrics. [fuente: https://sentry.io/changelog/heatmaps-for-application-metrics/]
- Nueva visualization para metrics de aplicacion — ver distribucion de valores en el tiempo
- **Relevante para CryptoDuels**: heatmaps de `duel.resolution_ms` para ver patrones de latencia
## Métricas críticas de CryptoDuels
Wrappear flujos críticos en spans con `op` semántico permite construir dashboards y alertas:
```typescript
// apps/worker — duel resolution latency (matchmaking → DuelResolved event)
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
## Session Replay — GDPR
Session Replay graba sesión para reproducir errores (NO es video — graba cambios DOM, lo cual permite scrubbing). Configuración: ver `instrumentation-client.ts` arriba.
- `replaysOnErrorSampleRate: 1.0` — graba 100% sesiones con error
- `replaysSessionSampleRate: 0` — NO graba sesiones normales (privacidad + cuota)
- `unmask: ['.safe-to-show']` — unmasking selectivo para elementos sin PII
### Nuevas features 2026
- **Rage clicks & dead clicks**: Sentry detecta automáticamente clicks repetidos en el mismo elemento sin response (rage) y clicks que no producen ningún efecto (dead). En CryptoDuels útil para detectar UX rota en botones de "Connect Wallet" o "Confirm Deposit".
- **Replay AI Summaries** (Early Adopter): Sentry genera resumen escrito con capítulos de la sesión. Activar desde el proyecto en Sentry UI; coste extra.
- **Server-side scrubbing**: además del masking client-side, Sentry escanea credit cards / SSN / API tokens en el server. No reemplaza al masking de Replay — capa adicional.
- **Acceso granular**: Business plan permite restringir quién en el equipo ve replays (útil cuando hay PII potencial residual).
- **Replay `stop({ flush: false })`** (v10.68+): skip final flush when stopping replay, useful for error-only sampling where you want to avoid sending replay data on error-free sessions.
### CryptoDuels — flujo wallet protegido
```typescript
// instrumentation-client.ts — unmask selectivo en zonas seguras
Sentry.replayIntegration({
  maskAllText: true,
  maskAllInputs: true,
  blockAllMedia: true,
  // Whitelist: elementos sin PII, útiles para debugging
  unmask: ['.replay-safe', '[data-public]'],  // ej. botones del lobby, game-state UI
  // Block: zonas con wallet address / signature
  block: ['.wallet-address', '.siwe-signature'],
})
```
Importante: **`maskAllInputs: true` es OBLIGATORIO**. La connection-flow del SIWE usa inputs ocultos para el nonce y mensaje firmado — sin masking, esos valores quedan grabados en el replay.
## Snapshots — Visual Regression Beta (Jun 2026)
Diff screenshots por commit, bloquear PR si hay cambios visuales, usar como contexto para AI agents. [fuente: https://sentry.io/changelog/snapshots-available-beta/]
- Setup: Sentry UI → Settings → Snapshots → activar beta. Cada commit genera screenshot; diff visible en PR de GitHub.
- PR blocking configurable; snapshots como contexto visual para Seer/Copilot root cause analysis.
- **Relevante para CryptoDuels:** detectar regressiones visuales en game UI, lobby, wallet flows antes de merge.
## AI Code Review (2026)
Seer analiza PRs y genera feedback basado en codebase contexto. Integracion con GitHub. Complementa revision humana.
- **Relevante para CryptoDuels:** puede detectar patrones inseguros, vulnerabilidades, y anti-patterns en los PRs de contracts y backend.
## Sentry MCP Server
Acceso programático a Sentry via MCP [mcp.sentry.dev/] para query errors, issues, traces, logs programáticamente. Agentic workflows — Copilot agents, custom automation.
## Server Actions & Route Handlers
Ver ejemplos completos en [`references/config-files.md`](references/config-files.md).
- **`withServerActionInstrumentation`**: conecta traces client→server, adjunta formData. Necesario para Webpack; Turbopack auto-instrumenta en la mayoría de casos.
- **`wrapApiHandlerWithSentry`**: para Route Handlers que Sentry no captura automáticamente.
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
- [ ] `withServerActionInstrumentation` en Server Actions críticos (createDuel, withdraw)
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
| `catch (e) { Sentry.captureException(e) }` en todo | Solo manual para contexto extra — auto-captura ya activa |
| Sin `tunnelRoute` | `tunnelRoute: '/monitoring'` (ad-blockers bloquean ingest.sentry.io) |
| DSN en `.env` commiteado | Solo en `.env.local` y Vercel env vars |
| `ignoreErrors: []` vacío | Filtrar ResizeObserver, AbortError, ChunkLoadError |
| `replaysSessionSampleRate: 0.1` | `0` normal, `1.0` solo en error |
| `sendDefaultPii: true` en client | `dataCollection: { userInfo: false }` (privacidad, v10.57+) |
| `dataCollection: {}` sin configurar campos | Especificar cada campo explicitamente — defaults son permisivos |
| `console.error` en código GDPR-crítico | `reportClientError/reportClientWarning` con domain+action tags — descubierto enterprise-review 2026-02-27 |
| `connection()` / auth DENTRO de `withMonitor` callback | `await connection()` + auth ANTES de `withMonitor()` — Sentry marca check-in `in_progress` antes de ejecutar el callback, causando falsos positivos — descubierto enterprise-review 2026-03-01 |
| `SENTRY_RELEASE` con SemVer puro en Vercel | Usar SHA (`VERCEL_GIT_COMMIT_SHA`) o `app@semver+sha7` — SemVer puro rompe commit association (Issue #65412) |
| Full wallet address en tags/extra (`0xAbCdEf…`) | Truncar: `${addr.slice(0,6)}…${addr.slice(-4)}` — suficiente para correlacionar, no expone PII |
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
| Skill `monitoring-observability` | SLI/SLO/SLA, Vercel Analytics, Speed Insights | Setup observabilidad |
| Skill `logging-best-practices` | Wide events, canonical log lines | Disenar logging strategy |
| `references/alerting-strategy.md` | Alertas por severidad P0-P3 | Configurar alertas Sentry |
| `references/config-files.md` | 5 archivos config Next.js + React 19 + Server Actions | Setup desde cero |
| `references/ai-agent-monitoring.md` | AI Agent Monitoring: setup, `gen_ai.*`, dashboard, MCP servers | Implementar AI agent monitoring |
| `references/worker-node-instrumentation.md` | `@sentry/node`: AL, WS trace, viem RPC, graceful shutdown | Instrumentar `apps/worker` |
