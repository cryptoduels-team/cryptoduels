---
name: performance-load-testing
description: Performance y load testing con k6 para API, Lighthouse CI para Core Web Vitals, bundle analysis con @next/bundle-analyzer, y Playwright para medir Web Vitals. Patrones para CI integration, thresholds, y performance budgets. Use when setting up load tests, measuring API performance, establishing performance budgets, or monitoring bundle size. Triggers on load-test, k6, performance-budget, Lighthouse-CI, bundle-analyzer, stress-test, throughput, latency-p99, Core-Web-Vitals, concurrent-users.
verified: 2026-05-01
versions: { k6: "1.7.1", "@lhci/cli": "0.15.1", "lighthouse": "12.6.1", "web-vitals": "5.2.0" }
trigger: "cuando hagas load testing, performance budgets, bundle analysis, o stress tests"
scope: shared
auto_invoke:
  - "configurar load tests k6"
  - "establecer performance budgets"
  - "analizar bundle size"
  - "medir latencia/throughput"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/k6-test-examples.md` — load only when writing or reviewing k6 test scripts
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Performance & Load Testing

> Verificado: 2026-05-01. k6 1.7.1 estable (auto-extension-resolution default desde v1.7), `k6/websockets` ahora estable y reemplaza `k6/experimental/websockets`. v2.0.0-rc1 disponible (breaking: import path Go a `go.k6.io/k6/v2`, removidos `k6 login/pause/resume/scale/status` y executor `externally-controlled`). Lighthouse CI sigue en 0.15.1 (Lighthouse 13 requiere Node 22.19+, no soportado aún). Next.js 16.1+ incluye Turbopack Bundle Analyzer experimental nativo (alternativa a `@next/bundle-analyzer`).

## Contexto CryptoDuels

```
Objetivo: soportar 100+ jugadores concurrentes (MVP), 1000+ (scaling)
Infraestructura: Vercel serverless (frontend) + Node.js worker en Railway (backend WebSocket)
Hot paths (worker WS):
  - matchmaking enqueue/pair (Redis sorted sets) — debe resolver en < 200ms p95
  - duel resolution loop (createDuel → VRF callback → resolve event → notify) — < 5s p95
  - heartbeat ping/pong (30s) — N concurrent connections sostenibles
Endpoints criticos bajo carga:
  - WS /ws — matchmaking + duel events, target: 100+ conexiones concurrentes
  - POST /api/auth/siwe (login) — rate limit (proteccion DDoS)
  - GET /api/duels (lista activa) — real-time
  - POST /api/withdraw (retiro USDC, dispara operator tx) — on-chain throughput
  - GET /api/lobby (estado lobby) — high frequency polling
Frontend (Lighthouse target):
  - Landing (/) — LCP < 2.5s con GSAP scrolltelling
  - Lobby (/lobby) — INP < 200ms con WS activo
  - Bundle apps/web — JS < 300KB gzip por ruta
```

**Estado actual**: Sin load tests ni performance budgets configurados.

## Arbol de Decision

```
¿Que quieres medir?
  ├─ API throughput y latencia → k6 (load testing)
  │   50 VUs, thresholds p99 < 1s, error rate < 1%
  ├─ Bundle size y JS payload → @next/bundle-analyzer
  │   Visualizar dependencias, detectar imports pesados
  ├─ Core Web Vitals (LCP, CLS, INP) → Lighthouse CI
  │   Performance budget en CI, score minimo 90
  └─ Web Vitals en E2E existentes → Playwright + PerformanceObserver
      Medir LCP/CLS durante tests funcionales

¿Donde ejecutar?
  ├─ Local (desarrollo) → k6 local + Lighthouse CLI
  ├─ CI (GitHub Actions) → k6 + Lighthouse CI (en cada PR)
  └─ Continuo (produccion) → Vercel Speed Insights + Sentry
```

## Capa 0: Resource Performance Budgets

Limites por tipo de recurso para mantener performance predecible. Verificar en cada PR.

| Recurso | Budget | Justificacion |
|---------|--------|---------------|
| Total page weight | < 1.5 MB | Mobile 3G target |
| JavaScript (compressed) | < 300 KB | Parse time en mobile ~1s/300KB |
| CSS (compressed) | < 100 KB | Render-blocking |
| Images (above-fold) | < 500 KB | LCP impact directo |
| Fonts | < 100 KB | Render-blocking si no swap |
| Third-party scripts | < 200 KB | No controlables, alto riesgo |

### Image Optimization

**Formato por caso de uso:**

| Formato | Caso | Soporte | Compresion |
|---------|------|---------|------------|
| AVIF | Fotos, mejor compresion | 92%+ | ~50% vs WebP |
| WebP | Fotos, fallback universal | 97%+ | ~30% vs JPEG |
| PNG | Graficos con transparencia | Universal | Sin perdida |
| SVG | Iconos, logos | Universal | Vectorial |

```tsx
// Next.js Image — LCP hero (above-fold)
import Image from 'next/image'
<Image src="/hero.webp" alt="Dashboard CryptoDuels" width={1200} height={600}
  priority fetchPriority="high" quality={85} />

// Below-fold — lazy loading automatico
<Image src="/feature.webp" alt="Comparador" width={600} height={400} />
```

**Reglas clave:**
- `priority` en LCP image (hero, above-fold). Next.js agrega `fetchpriority="high"` + `loading="eager"`
- Below-fold: `loading="lazy"` es default en Next Image
- Siempre `width` + `height` (o `fill`) para prevenir CLS
- Preferir `next/image` — convierte a WebP/AVIF automaticamente

### Font Optimization

```tsx
// next/font — zero layout shift, self-hosted
// CryptoDuels: Outfit (headings), Geist Sans (body), Geist Mono (code/data)
import { Outfit } from 'next/font/google'
const outfit = Outfit({ subsets: ['latin'], display: 'swap', variable: '--font-outfit' })
```

- `display: 'swap'` — texto visible inmediato, font swap al cargar (LCP)
- `display: 'optional'` — para fonts decorativos no criticos (evita FOUT)
- `subsets: ['latin']` — reduce tamano ~70% (no cargar cirillico, griego, etc.)
- Variable fonts: 1 archivo en vez de multiples weights
- Preload heading font si diferente al body font

### Caching Headers (Vercel auto-configura, pero saber que esperar)

```
# Assets con hash (/_next/static/) — Vercel lo hace automatico
Cache-Control: public, max-age=31536000, immutable

# HTML pages — siempre revalidar
Cache-Control: public, max-age=0, must-revalidate

# API responses (si aplica cache)
Cache-Control: public, s-maxage=60, stale-while-revalidate=300
```

### Runtime Performance

- **Layout thrashing**: batch DOM reads antes de writes. Evitar `getBoundingClientRect()` en loops
- **Long lists (>100 items)**: virtualizar con `@tanstack/react-virtual` o `content-visibility: auto`
- **Scroll/resize**: debounce 100ms minimo
- **Third-party scripts**: patron facade (placeholder estatico, carga real on-click/intersection)
- **`requestAnimationFrame`** para animaciones — sincronizado con display refresh

## Capa 1: k6 v1.7.1 — Load Testing de API y WebSocket

### Setup

```bash
# Instalar k6 v1.7+ (no es npm — es binario Go)
# Windows: winget install k6 | choco install k6
# Mac: brew install k6
# Linux: sudo apt install k6 (o snap)
```

**Cambios v1.x relevantes para CryptoDuels:**
- TypeScript de primera clase (sin transpile manual) — escribir tests `.ts` directo
- Auto-extension-resolution **default** desde v1.7 — solo `import` la extensión y k6 resuelve binarios
- `k6/websockets` ahora estable. **Migrar de `k6/ws` y `k6/experimental/websockets` → `k6/websockets`** (mismo API, global event loop, soporta close codes/reasons)
- v2.0.0-rc1: si actualizas, eliminar `executor: externally-controlled`, `--no-summary`, comandos `k6 login/pause/resume/scale/status`

### Scripts de Test

Tres tipos de test disponibles — scripts completos en `references/k6-test-examples.md`:

| Script | Proposito | VUs | Threshold clave |
|--------|-----------|-----|-----------------|
| `api-average.js` | Carga sostenida normal | 50 (2min) | p95 < 500ms, p99 < 1s, errors < 1% |
| `api-spike.js` | Pico repentino 10x | 100 (30s) | p95 < 2s, errors < 5% |
| `api-breakpoint.js` | Encontrar limite | 50→200 ramp | p99 < 1s, `abortOnFail: true` |
| `ws-matchmaking.js` | WS concurrent connect + duel loop | 100 (5min) | connect p95 < 500ms, msg latency p99 < 200ms |

Patron comun API: `setup()` autentica una vez (SIWE), `default()` ejecuta requests con `sleep(1)`.

Patron WS (CryptoDuels worker): conectar via `k6/websockets`, autenticar primer mensaje (SIWE), enqueue matchmaking, esperar `duel_matched`/`duel_resolved`, medir latencia con `Date.now()` round-trip. Ver `references/k6-test-examples.md` para script completo.

```bash
# Ejecutar
k6 run tests/load/api-average.js --env BASE_URL=http://localhost:3000
k6 run tests/load/api-average.js --out json=results.json  # output para CI

# WS contra worker (Railway staging)
k6 run tests/load/ws-matchmaking.ts --env WS_URL=wss://worker-staging.cryptoduels.com/ws
```

### Thresholds recomendados CryptoDuels

| Endpoint / Hot path | p95 | p99 | Error rate |
|----------|-----|-----|------------|
| WS connect | 500ms | 1000ms | < 1% |
| WS matchmaking enqueue→matched | 500ms | 1000ms | < 1% |
| WS duel_resolved (post-VRF) | 5s | 8s | < 2% |
| WS heartbeat round-trip | 50ms | 150ms | < 0.5% |
| POST /api/auth/siwe | 200ms | 500ms | < 1% |
| GET /api/duels | 300ms | 800ms | < 1% |
| GET /api/lobby | 200ms | 500ms | < 1% |
| POST /api/withdraw (encola op tx) | 500ms | 1500ms | < 1% |

## Capa 2: Lighthouse CI (lhci 0.15.1, Lighthouse 12.6.1) — Core Web Vitals

### Setup

```bash
pnpm add -D -w @lhci/cli@0.15.1
```

> Nota: Lighthouse 13 ya existe pero requiere Node 22.19+ y aún no soportado por `@lhci/cli`. Mantener `0.15.1` (con Lighthouse 12.6.1) hasta que LHCI publique la versión compatible. PWA category fue removida en Lighthouse 12 (mayo 2024) — no añadirla a asserts.

### Configuracion

```javascript
// apps/web/lighthouserc.cjs — landing + lobby de CryptoDuels
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter web start',
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 30000,
      url: [
        'http://localhost:3000/',         // landing (GSAP scrolltelling)
        'http://localhost:3000/lobby',    // lobby (WS activo)
      ],
      numberOfRuns: 3, // 3 runs por URL, toma mediana
      settings: {
        preset: 'desktop',
      },
    },
    assert: {
      assertions: {
        // Core Web Vitals (INP en lab via Total Blocking Time)
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['error', { maxNumericValue: 200 }], // proxy lab para INP
        'interactive': ['error', { maxNumericValue: 3800 }],

        // Performance score global
        'categories:performance': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['warn', { minScore: 0.9 }],

        // Bundle budgets
        'resource-summary:script:size': ['error', { maxNumericValue: 500000 }], // 500KB JS
        'resource-summary:total:size': ['error', { maxNumericValue: 2000000 }], // 2MB total
      },
    },
    upload: {
      target: 'temporary-public-storage', // O usar Lhci server propio
    },
  },
}
```

### Ejecutar

```bash
# Build + run
npm run build && npx lhci autorun

# Solo collect (sin asserts)
npx lhci collect

# Solo assert (contra resultados previos)
npx lhci assert
```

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
  'app/page': 200_000,        // landing (GSAP scrolltelling)
  'app/lobby/page': 250_000,  // lobby (WS + tanstack-query + tanto-widget)
  'app/duel/[id]/page': 300_000, // duelo (chess.js + framer-motion)
  '_app': 150_000,            // shared chunks (React 19, viem)
}

const manifest = JSON.parse(readFileSync('apps/web/.next/build-manifest.json', 'utf8'))
let violations = 0

for (const [route, maxSize] of Object.entries(BUDGETS)) {
  const files = manifest.pages[`/${route}`] || []
  const totalSize = files.reduce((sum, file) => {
    try { return sum + statSync(join('apps/web/.next', file)).size } catch { return sum }
  }, 0)

  if (totalSize > maxSize) {
    console.error(`BUDGET EXCEEDED: ${route} = ${(totalSize/1024).toFixed(0)}KB (max ${(maxSize/1024).toFixed(0)}KB)`)
    violations++
  }
}

process.exit(violations > 0 ? 1 : 0)
```

## Capa 4: Playwright — Web Vitals en E2E

Medir Core Web Vitals durante tests E2E existentes. Recomendado: `web-vitals` v5 inyectado via `addInitScript` (más fiable que `PerformanceObserver` raw para INP).

```typescript
// tests/e2e/helpers/web-vitals.ts
import type { Page } from '@playwright/test'

interface WebVitals {
  lcp: number | null
  cls: number | null
  inp: number | null
  ttfb: number | null
}

// Inyectar web-vitals v5 en la pagina antes del navigate
export async function attachWebVitals(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as any).__vitals = { lcp: null, cls: null, inp: null, ttfb: null }
  })
  // web-vitals UMD desde unpkg (o servir local en CI)
  await page.addInitScript({ url: 'https://unpkg.com/web-vitals@5/dist/web-vitals.iife.js' })
  await page.addInitScript(() => {
    const w = (window as any).webVitals
    w.onLCP((m: any) => { (window as any).__vitals.lcp = m.value })
    w.onCLS((m: any) => { (window as any).__vitals.cls = m.value })
    w.onINP((m: any) => { (window as any).__vitals.inp = m.value })
    w.onTTFB((m: any) => { (window as any).__vitals.ttfb = m.value })
  })
}

export async function readWebVitals(page: Page): Promise<WebVitals> {
  // INP solo se reporta tras interaccion + visibilitychange. Forzar:
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  return page.evaluate(() => (window as any).__vitals)
}

// Uso en test E2E
test('lobby cumple Core Web Vitals', async ({ page }) => {
  await attachWebVitals(page)
  await page.goto('/lobby')
  await page.waitForLoadState('networkidle')

  // Disparar interaccion para que INP tenga datos
  await page.click('[data-testid="join-queue"]')

  const vitals = await readWebVitals(page)
  expect(vitals.lcp).toBeLessThan(2500)
  expect(vitals.cls).toBeLessThan(0.1)
  expect(vitals.inp ?? 0).toBeLessThan(200)
})
```

**Caveats v5 / lab:**
- `onINP` requiere interacción + `visibilitychange` para reportar (forzarlo en lab)
- `durationThreshold: 40ms` post-init; primer input siempre se observa
- Llamar `onLCP/onCLS/onINP` UNA vez por página — repetidas llamadas leak memoria
- Lab vs field: usar Lighthouse CI (TBT como proxy de INP) + Vercel Speed Insights (campo real)

## CI Integration (GitHub Actions)

```yaml
# .github/workflows/performance.yml — pnpm + Turborepo
name: Performance Tests
on:
  pull_request:
    branches: [main]

jobs:
  lighthouse:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9.15.0 }
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter web build
      - run: pnpm --filter web exec lhci autorun
        env:
          LHCI_GITHUB_APP_TOKEN: ${{ secrets.LHCI_GITHUB_APP_TOKEN }}

  bundle-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9.15.0 }
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter web build
      - run: node apps/web/scripts/check-bundle-size.mjs
```

> Nota CI: workflow de type-check actualmente en pausa por límites del free tier (ver `chore(ci): disable type-check workflow`). Activar performance jobs en branch dedicada si supera límites.

k6 load tests se ejecutan contra staging (Railway worker + Vercel preview) — no en CI por defecto, requiere app corriendo.

## Anti-Patrones

```typescript
// MAL: Tests de carga contra produccion sin aviso
k6 run --env BASE_URL=https://cryptoduels.com ...
// BIEN: Contra staging o local. Produccion solo con rate limiting y horario off-peak

// MAL: Sin sleep entre requests (bombardear)
export default function() { http.get(url) } // Sin sleep = DDoS
// BIEN: sleep(1) minimo para simular usuarios reales

// MAL: Threshold solo en promedio
http_req_duration: ['avg<500'] // El promedio oculta outliers
// BIEN: Percentiles p95 y p99
http_req_duration: ['p(95)<500', 'p(99)<1000']

// MAL: Bundle analyzer en produccion
ANALYZE=true // Solo en desarrollo, nunca en build de produccion

// MAL: Lighthouse en una sola ejecucion (resultados inconsistentes)
numberOfRuns: 1 // Varianza alta
// BIEN: numberOfRuns: 3+ para obtener mediana estable

// MAL: Medir rendimiento sin build optimizado
npm run dev // Dev server no representa produccion
// BIEN: npm run build && npm run start para medir realista
```

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/k6-test-examples.md` | Scripts k6 completos | Implementar load tests (average, spike, breakpoint) |

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD para correr k6 y Lighthouse en cada PR | `github-actions-templates` |
| Monitoreo continuo post-deploy (Sentry, Speed Insights) | `monitoring-observability` |
| Resilencia bajo carga (circuit breaker, retry, timeout) | `resilience-patterns` |
| Caching para reducir latencia detectada por k6 | `caching-strategies` |
| Concurrencia en worker bajo carga (mutex, queue) | `concurrency-patterns` |
| Core Web Vitals — diagnóstico y optimización profunda | `core-web-vitals` |

Verificado: 2026-05-01
