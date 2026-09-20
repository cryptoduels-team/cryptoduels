# performance-load-testing — material de referencia

## Capa 3: Bundle Analysis

### Decisión: webpack analyzer vs Turbopack analyzer

| Tool | Cuándo |
|------|--------|
| `@next/bundle-analyzer` (webpack) | Estable, output HTML inspectable. Default para CI y reportes. |
| Turbopack Bundle Analyzer (Next 16.1+, **experimental**) | UI nativa con import tracing por ruta y filtro client/server. Solo dev local — no estable para CI todavía. |

CryptoDuels usa Next 16.2.4 + Turbopack en dev. Para CI/budgets, mantener `@next/bundle-analyzer`.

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

Medir Core Web Vitals durante E2E existentes. `web-vitals` v5.3.0 latest (improved attribution data) via `addInitScript` (más fiable que `PerformanceObserver` raw para INP).

```typescript
// tests/e2e/helpers/web-vitals.ts
import type { Page } from '@playwright/test'
type WebVitals = { lcp: number|null; cls: number|null; inp: number|null; ttfb: number|null }

export async function attachWebVitals(page: Page) {
  await page.addInitScript(() => { (window as any).__vitals = { lcp:null, cls:null, inp:null, ttfb:null } })
  await page.addInitScript({ url: 'https://unpkg.com/web-vitals@5/dist/web-vitals.iife.js' })  // v5.3.0+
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

**Caveats v5 / lab:** `onINP` requiere interacción + `visibilitychange` (forzarlo en lab). Llamar `onLCP/onCLS/onINP` UNA vez por página (repetidas → leak). Lab vs field: Lighthouse CI (TBT ≈ INP proxy) + Vercel Speed Insights (campo real).

## CI Integration (GitHub Actions)

### Estrategia por entorno

| Entorno | Tests | Trigger |
|---------|-------|---------|
| PR / preview | Lighthouse + bundle check + k6 smoke (10 VUs × 30s) | pull_request |
| Staging Railway | k6 full WS concurrent (100→1000 VUs) | nightly cron 03:00 UTC |
| Producción | Vercel Speed Insights (campo real) + error tracking | continuo |

**k6 smoke** en preview: baja carga, solo valida que el worker acepta conexiones y responde. No ejecutar full load test contra preview (Railway starter puede no aguantar 500 VUs).

```yaml
# .github/workflows/performance.yml (estructura resumida)
on:
  pull_request: { branches: [main] }
  schedule: [{ cron: '0 3 * * *' }]  # nightly

jobs:
  # PR: Lighthouse + bundle check (jobs separados, mismo patrón: checkout → pnpm setup → build)
  lighthouse:
    if: github.event_name == 'pull_request'
    # ... pnpm install → pnpm --filter web build → lhci autorun
    # env: LHCI_GITHUB_APP_TOKEN: ${{ secrets.LHCI_GITHUB_APP_TOKEN }}

  bundle-check:
    if: github.event_name == 'pull_request'
    # ... pnpm install → pnpm --filter web build → node apps/web/scripts/check-bundle-size.mjs

  k6-smoke:
    if: github.event_name == 'pull_request'
    steps:
      - uses: actions/checkout@v4
      - uses: grafana/setup-k6-action@v1   # instala k6 v2.2.x (v1.8.1 patch también disponible)
      - run: k6 run tests/load/ws-concurrent.ts
                --env WS_URL=${{ secrets.STAGING_WS_URL }} --env SMOKE=true
                # SMOKE=true activa ramp reducido: 10 VUs × 30s
                # --vus 10 --duration 30s (k6 2.1+ shortcut, funciona en 2.2.0)

  k6-nightly:
    if: github.event_name == 'schedule'
    steps:
      - uses: actions/checkout@v4
      - uses: grafana/setup-k6-action@v1  # instala k6 v2.2.x (v1.8.1 patch también disponible)
      - run: |
          k6 run tests/load/ws-concurrent.ts      --env WS_URL=${{ secrets.STAGING_WS_URL }}
          k6 run tests/load/ws-matchmaking.ts     --env WS_URL=${{ secrets.STAGING_WS_URL }}
          k6 run tests/load/ws-message-flood.ts   --env WS_URL=${{ secrets.STAGING_WS_URL }}
          k6 run tests/load/ws-reconnect-storm.ts --env WS_URL=${{ secrets.STAGING_WS_URL }}
```

> Nota CI: type-check workflow en pausa por límites del free tier. k6 smoke en PR requiere worker staging activo (Railway preview URL).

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

Verificado: 2026-08-18
