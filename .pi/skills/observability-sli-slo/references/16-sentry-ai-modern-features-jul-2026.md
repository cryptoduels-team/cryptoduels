# observability-sli-slo — material de referencia

## 16. Sentry AI & Modern Features (Jul 2026)

### Seer Copilot Handoff (GA — Jun 30, 2026)

Seer puede analizar la root cause y pasarlo a GitHub Copilot para generar el fix PR automáticamente. Para CryptoDuels: error de fund operation → Seer analiza → Copilot genera PR → PR linked en Sentry.

### Seer GitLab Support (GA — Jul 21, 2026)

Seer ahora soporta GitLab: code files de GitLab en RCA + apertura de Merge Requests. CryptoDuels usa GitHub.

### Log Pinning (Jul 21, 2026)

Pinar log lines importantes mientras se debuguea. Los logs pinneados persisten en la URL — compartir findings con equipo.

### Low-Value Spans (Beta — Jul 8, 2026)

Sentry detecta spans high-volume low-signal automáticamente como `issue.category:configuration`. Muestra projected span volume, estimated cost, average duration. Seer aplica el fix directamente.

**CryptoDuels**: healthcheck, heartbeat ping/pong inflan span bill sin valor para SLO. Filtrar y remover.

### Heatmaps for Application Metrics (Jul 16, 2026)

Visualizaciones heatmap para Application Metrics — distribución de latencias en un vistazo.

### Dashboards Equations (Jul 7, 2026)

Custom Dashboards soportan equations para Application Metrics. Ecuaciones como `error_rate / (1 - SLO)` directamente en dashboards.

### Sentinel Alerts for SLO (2026)

Sentry Sentinel Alerts monitorean SLOs automáticamente vía machine learning — detectan desvíos de patrón sin configurar thresholds manuales. Útil para detectar slow burns sin MWMBR.

### Autofix Browser Notifications (Aug 3, 2026)

Sentry Autofix puede enviar browser notifications cuando un problema SLO se resuelve o escalona. Para CryptoDuels ops:

| Evento Notification | Uso CryptoDuels | Config |
|---------------------|-----------------|--------|
| **SLO breach detected** | Page on-call si burn_rate > 14.4 en 1h | En Sentry notification settings |
| **SLO breach resolved** | Confirmar al on-call que budget se recupera | Enable after fix deploy |
| **New high-impact issue** | Operator tx failure spike → notificar sin page | Config trigger on category |

**CryptoDuels rule:** Browser notifications son capa complementaria a PagerDuty/Opsgenie. NO reemplazan page para critical-fast (1h/5min burn rate). Solo para warning/ticket-level alerts y post-incident confirmations.

### Issue Activity Feed (Jul 28, 2026)

Sentry ahora muestra activity feed en issues — comentarios del equipo, commits linked, deploys que resuelven el issue. Para CryptoDuels SLO debugging:

```
// View en issue: "Duel resolve p99 spike — Aug 10"
// Activity feed muestra:
//   [Aug 10 14:32] on-call: "VRF gas price too low, bumping"
//   [Aug 10 14:45] deploy: fix-vrf-gas #412 → resolved
//   [Aug 10 15:00] SLO dashboard: burn rate back < 1
```

Esta es evidencia post-mortem automática — cada issue SLO tiene trail completo de who-what-when.

### Sentry MCP Server + MCP SDK v2 (10.70.0)

MCP en `https://mcp.sentry.dev/mcp` — query errores, issues y logs desde MCP clients. Tambien query SLO metrics y dashboard equations via Sentry API.

**MCP SDK v2 stable** (10.70.0): Sentry ahora soporta MCP SDK v2 como transport para MCP server. Para CryptoDuels, habilita integracion directa entre el Sentry MCP server y herramientas de observabilidad externas. Source: [sentry-javascript v10.70.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.70.0)

### Sentry Logs Enabled by Default (10.71.0)

`enableLogs` ahora es `true` por defecto. Esto no captura datos automaticamente — solo habilita la capacidad. Para que los logs se envíen a Sentry, se debe usar `Sentry.logger.*` APIs o agregar un integration como `consoleLoggingIntegration`, `pinoIntegration`, o el winston transport.

```ts
// Para opt-out si no se usan Sentry Logs:
Sentry.init({
  enableLogs: false,
  // ...rest of config
});
```

**CryptoDuels recomendacion**: Si el worker ya usa structured logging (JSON via `console.error`), habilitar `consoleLoggingIntegration` para correlacionar logs con traces de SLO. Si no, mantener `enableLogs: false` para reducir ruido. Source: [sentry-javascript v10.71.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.71.0)

### `@sentry/nextjs/config` Entry Point (10.73.0)

`withSentryConfig` ahora esta disponible desde `@sentry/nextjs/config` — la ruta que usara v11. El import desde `@sentry/nextjs` sigue funcionando en v10 pero lanza un warning. Cambiar ahora para evitar breaking changes en v11:

```js
// next.config.mjs — actual (funciona, pero warning en 10.73+):
import { withSentryConfig } from '@sentry/nextjs';

// next.config.mjs — preparado para v11:
import { withSentryConfig } from '@sentry/nextjs/config';
```

Source: [sentry-javascript v10.73.0](https://github.com/getsentry/sentry-javascript/releases/tag/10.73.0)

## 17. OTel Export

### @vercel/otel (Next.js — 2 env vars)

```bash
VERCEL_OTEL_EXPORTER_OTLP_ENDPOINT=https://otel-collector.example.com/v1/traces
VERCEL_OTEL_EXPORTER_OTLP_HEADERS="authorization=Bearer <token>"
```

Cualquier OTLP backend — Sentry, Datadog, Jaeger. Sin código adicional.

### MongoDB Query Tracing

Sentry OTLP correlation full: `Request → MongoDB → Sentry trace`. Debuggear latencia en queries que afectan duel resolution SLI.

## 18. npm v12 Security Defaults

`allowScripts` = `false` por defecto. Scripts post-install (node-gyp, native addons) NO se ejecutan automáticamente. Verificar dependencias de CryptoDuels — si alguna requiere post-install, justificar y documentar.

## 19. Sentry v11-beta Migration Plan

Sentry v11-beta confirma breaking changes. Planificar upgrade post-MVP (nunca pre-launch):

### Breaking Changes

| Cambio | v10 (actual) | v11 (breaking) | Acción |
|--------|-------------|----------------|--------|
| `sendDefaultPii` | deprecated en v10.54+ | **Eliminado** | Ya estamos usando `dataCollection` — sin impacto |
| `@sentry/node-core` | deprecated en v10.66+ | **Eliminado** | Quitar import de `apps/worker` antes de upgrade |
| `@sentry/nextjs` | v10.x → v11.x | `withSentryConfig` moves to `@sentry/nextjs/config` | Already supported in 10.73+ — migrate import now |
| `Sentry.addGlobalEventProcessor` | API antigua | **Eliminado** | Migrar a `addEventProcessor` callback |
| Transaction API | `startTransaction()` | `startSpan()` solo | Migrar spans explícitos (ya hecho en §9) |

### Checklist pre-upgrade

```bash
# 1. Buscar imports de @sentry/node-core (DEBE fallar tras migration)
grep -r "@sentry/node-core" apps/ worker/

# 2. Buscar uso deprecated de sendDefaultPii (DEBE desaparecer)
grep -r "sendDefaultPii" apps/ worker/

# 3. Buscar addGlobalEventProcessor (migrar a addEventProcessor)
grep -r "addGlobalEventProcessor" apps/ worker/

# 4. Buscar startTransaction (migrar a startSpan)
grep -r "startTransaction" apps/ worker/
```

### Rollback plan

Si post-upgrade hay regression en metrics/tracing:
1. `rm -rf node_modules && pnpm i` (limpieza total de lock)
2. Revertir a `sentry-javascript@10.73.0` — funcionalidad intacta
3. Revisar changelog de alpha releases incremental

## 20. k6 2.2.0 — Load Testing SLOs (Aug 10)

k6 2.2.0 introduce mejoras críticas para load testing de SLOs en CryptoDuels:

### chromium CDP connect

Conectar directo al browser via CDP para tests de frontend con estado real:

```js
import { browser } from 'k6/browser';

export const options = {
  scenarios: {
    browser_slo_check: {
      executor: 'shared-iterations',
      options: {
        browser: { type: 'chromium', cdpUrl: 'ws://localhost:9222' },
      },
    },
  },
};

export default async () => {
  const page = browser.newPage();
  try {
    await page.goto('https://duels.test/lobby');
    const lcp = page.metrics().paintingTimeMetrics?.largestContentfulPaint;
    // k6 metric custom para LCP — conectar con Sentry dashboard equation
    k6.metrics.add('duel_lobby_lcp_seconds', lcp);
  } finally {
    page.close();
  }
};
```

### log streaming

Capturar logs del browser para debuggear SLO violations en frontend:

```js
// En CI, stdout del browser → k6 logs → análisis post-run
// Útil para debuggear por qué un SLO fue violado (ej: timeout en lobby load)
```

### SharedArray memory fix (#6140)

**CRITICO para CryptoDuels:** SharedArray memory reducida de ~1 GB a ~100MB. Los tests de WebSocket concurrentes que generan shared arrays de datos de jugador ahora consumen ~90% menos memoria.

```js
// Antes de k6 2.2.0: 500 concurrent connections = ~500MBSharedArray + heap
// Después de k6 2.2.0: ~50MB SharedArray + heap (reducción ~90%)

// Para tests de WS load testing (matchmaking queue stress):
// k6 run --vus 500 --duration 5m ws-stress-test.js
// Antes: crash o swap thrashing
// Después: stable a 500 VUs concurrentes
```

**SLO Test Plan con k6 2.2.0:**

| Test | SLO objetivo | k6 scenario |
|------|-------------|-------------|
| WS connect storm (matchmaking peak) | p99 ≤ 200ms | 500 VUs, 5min duration |
| Duel creation under load | p99 ≤ 6s | 50 VUs, 10min duration |
| Deposit approval batch | p99 ≤ 30s | 20 VUs, 5min duration, HTTP |
| Lobby page load | LCP ≤ 2.5s | 50 browser VUs, 5min |
