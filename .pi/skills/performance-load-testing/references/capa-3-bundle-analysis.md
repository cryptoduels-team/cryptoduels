# performance-load-testing — material de referencia

## Capa 3: Bundle Analysis

### Decisión: webpack analyzer vs Turbopack analyzer

| Tool | Cuándo |
|------|--------|
| `@next/bundle-analyzer` (webpack) | Estable, output HTML inspectable. Default para CI y reportes. |
| Turbopack Bundle Analyzer (Next 16.1+, **experimental**) | UI nativa con import tracing por ruta y filtro client/server. Solo dev local — no estable para CI todavía. |

CryptoDuels usa Next 16.4.5 + Turbopack en dev. Para CI/budgets, mantener `@next/bundle-analyzer`.

### Setup

```bash
pnpm add -D --filter web @next/bundle-analyzer
```

```typescript
// apps/web/next.config.ts
import withBundleAnalyzer from '@next/bundle-analyzer'

const config = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})({
  // ... rest of config
})

export default config
```

### Ejecutar

```bash
# webpack analyzer (estable)
ANALYZE=true pnpm --filter web build
# Abre 3 HTML en .next/analyze/: client.html, edge.html, nodejs.html
```

### Performance budgets en CI

```javascript
// apps/web/scripts/check-bundle-size.mjs
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGETS = {
  'app/page':          200_000,  // landing (GSAP scrolltelling)
  'app/lobby/page':    250_000,  // lobby (WS + tanstack-query)
  'app/duel/[id]/page':300_000,  // duelo (chess.js + framer-motion)
  '_app':              150_000,  // shared chunks (React 19, viem)
}

const manifest = JSON.parse(readFileSync('apps/web/.next/build-manifest.json', 'utf8'))
let violations = 0

for (const [route, maxSize] of Object.entries(BUDGETS)) {
  const files = manifest.pages[`/${route}`] || []
  const totalSize = files.reduce((sum, f) => {
    try { return sum + statSync(join('apps/web/.next', f)).size } catch { return sum }
  }, 0)
  if (totalSize > maxSize) {
    console.error(`BUDGET: ${route} = ${(totalSize/1024).toFixed(0)}KB > ${(maxSize/1024).toFixed(0)}KB`)
    violations++
  }
}
process.exit(violations > 0 ? 1 : 0)
```

## Capa 4: Playwright — Web Vitals en E2E

Medir Core Web Vitals durante E2E existentes. `web-vitals` **6.2.3** (Soft Nav metrics, CrUX v2) via `addInitScript` (más fiable que `PerformanceObserver` raw para INP).

> **Implementación real del repo**: `apps/web/scripts/measure-web-vitals.mjs` (`pnpm measure:vitals`) ya hace esto sin depender de CDN — Chromium vía Playwright (pin `@playwright/test` 1.65.0 en `apps/web/package.json`; latest 1.65.1), `PerformanceObserver` inyectado antes de cualquier script, y el dominio CDP `Network` para bytes. Mide LCP/CLS/TBT/INP + JS transferido, mediana de varias pasadas, por ruta. El patrón de abajo sigue sirviendo para asertar dentro de un test funcional.

```typescript
// tests/e2e/helpers/web-vitals.ts
import type { Page } from '@playwright/test'
type WebVitals = { lcp: number|null; cls: number|null; inp: number|null; ttfb: number|null }

export async function attachWebVitals(page: Page) {
  await page.addInitScript(() => { (window as any).__vitals = { lcp:null, cls:null, inp:null, ttfb:null } })
  await page.addInitScript({ url: 'https://unpkg.com/web-vitals@6/dist/web-vitals.iife.js' })  // 6.2.3
  await page.addInitScript(() => {
    const w = (window as any).webVitals
    w.onLCP((m: any) => { (window as any).__vitals.lcp = m.value })
    w.onCLS((m: any) => { (window as any).__vitals.cls = m.value })
    w.onINP((m: any) => { (window as any).__vitals.inp = m.value })
    w.onTTFB((m: any) => { (window as any).__vitals.ttfb = m.value })
  })
}

export async function readWebVitals(page: Page): Promise<WebVitals> {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  return page.evaluate(() => (window as any).__vitals)
}

// En test E2E
test('lobby — Core Web Vitals', async ({ page }) => {
  await attachWebVitals(page)
  await page.goto('/lobby')
  await page.waitForLoadState('networkidle')
  await page.click('[data-testid="join-queue"]')  // trigger INP
  const v = await readWebVitals(page)
  expect(v.lcp).toBeLessThan(2500)
  expect(v.cls).toBeLessThan(0.1)
  expect(v.inp ?? 0).toBeLessThan(200)
})
```

**Caveats / lab:** `onINP` requiere interacción + `visibilitychange` (forzarlo en lab). Llamar `onLCP/onCLS/onINP` UNA vez por página (repetidas → leak). Lab vs field: Lighthouse CI (TBT ≈ INP proxy) + Vercel Speed Insights (campo real). Playwright 1.65: las acciones esperan `not inert`, el texto oculto ya no cuenta para accessible names (`getByRole` puede fallar) y las cookies siguen RFC 6265 estricto — relevante si un test de vitals depende de un selector por nombre accesible. [release](https://github.com/microsoft/playwright/releases/tag/v1.65.0)

## CI Integration (GitHub Actions)

### Estrategia por entorno

| Entorno | Tests | Trigger |
|---------|-------|---------|
| PR | `k6 inspect` sobre `tests/load/*.ts`; bundle check (`pnpm check:bundle`) manual | pull_request (`tests/load/**`, `apps/worker/**`) |
| Staging Railway | `k6 run --once` smoke de `api-healthcheck` + `ws-message-flood` + `ws-reconnect-storm` | cron `0 4 */4 * *` + dispatch |
| Producción | Vercel Speed Insights (campo real) + error tracking; solo probe HTTP read-only | continuo |

**k6 smoke** necesita un worker staging vivo y el secret `PERF_WS_URL`; no ejecutar full load test contra preview (Railway starter no aguanta 500 VUs).

```yaml
# .github/workflows/performance.yml — forma real (2026-11-18), no una propuesta
on:
  pull_request: { branches: [main], paths: ['tests/load/**', 'apps/worker/**'] }
  schedule: [{ cron: '0 4 */4 * *' }]   # cada 4 días: presupuesto de minutos del plan Free
  workflow_dispatch:

jobs:
  validate:            # todos los eventos, sin secretos, sin red
    - uses: grafana/setup-k6-action@v1   # SHA-pinned en el repo; sin pin de versión: instala stable 2.x
    - run: for s in tests/load/*.ts; do k6 inspect "$s"; done

  smoke:               # solo schedule + dispatch
    if: github.event_name != 'pull_request'
    - run: k6 run --once --env BASE_URL="$PERF_BASE_URL" --env HEALTH_PATH=/healthz tests/load/api-healthcheck.ts
    - run: |            # lista explícita, NO glob ws-*.ts: matchmaking dejaría ghost players
        for s in tests/load/ws-message-flood.ts tests/load/ws-reconnect-storm.ts; do
          k6 run --once --env WS_URL="$PERF_WS_URL" --env ORIGIN="$PERF_ORIGIN" "$s"
        done
```

> `--once`, nunca `--vus/--duration`: esos flags reemplazan los scenarios del script y exigen un `default export` que los scripts no tienen (falla con `executor default: function 'default' not found in exports`).

## Anti-Patrones

```typescript
// MAL: Tests de carga contra produccion sin aviso
k6 run --env WS_URL=wss://worker.cryptoduels.com ...
// BIEN: Contra staging Railway. Produccion solo smoke off-peak con aviso

// MAL: Load test del flujo deposit/withdraw on-chain
// El bottleneck es Alchemy RPC + gas de Ronin — externo a la app.
// Gastar gas real, contaminar datos on-chain, y no mides nada tuyo.
// BIEN: Testear solo el encolado de la operación en el worker (POST /api/withdraw)

// MAL: Load test sin SLO thresholds (sin pass/fail criteria)
k6 run test.ts  // Sin opciones.thresholds → no hay criterio de fallo
// BIEN: Siempre definir thresholds con p99 y error_rate. Sin threshold no hay prueba, hay ruido.

// MAL: Sin sleep entre requests (bombardear)
export default function() { http.get(url) } // Sin sleep = DDoS
// BIEN: sleep(1) minimo para simular usuarios reales

// MAL: Threshold solo en promedio
http_req_duration: ['avg<500'] // El promedio oculta outliers (tail latency)
// BIEN: Percentiles p95 y p99
http_req_duration: ['p(95)<500', 'p(99)<1000']

// MAL: Bundle analyzer en produccion
ANALYZE=true // Solo en desarrollo, nunca en build de produccion

// MAL: Lighthouse en una sola ejecucion (resultados inconsistentes)
numberOfRuns: 1 // Varianza alta
// BIEN: numberOfRuns: 3+ para obtener mediana estable

// MAL: Medir rendimiento sin build optimizado
pnpm dev // Dev server no representa produccion (no hay minificacion ni optimizacion)
// BIEN: pnpm build && pnpm start para medir realista
```

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/k6-test-examples.md` | Scripts k6 completos: average, spike, breakpoint, WS concurrent, matchmaking, message flood, reconnect storm | Implementar cualquier load test |

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD para correr k6 y Lighthouse en cada PR | `github-actions-templates` |
| Monitoreo continuo post-deploy (error tracking, Speed Insights) | `monitoring-observability` |
| Resilencia bajo carga (circuit breaker, retry, timeout) | `resilience-patterns` |
| Caching para reducir latencia detectada por k6 | `caching-strategies` |
| Concurrencia en worker bajo carga (mutex, queue) | `concurrency-patterns` |
| Core Web Vitals — diagnóstico y optimización profunda | `core-web-vitals` |
| Playwright E2E + Chromium CDP bridge con k6 browser tests | `playwright-best-practices` |

Verificado: 2026-11-18
