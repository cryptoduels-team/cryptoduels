---
name: performance-load-testing
description: Performance y load testing con k6 para API, Lighthouse CI para Core Web Vitals, bundle analysis con @next/bundle-analyzer, y Playwright para medir Web Vitals. Patrones para CI integration, thresholds, y performance budgets. Use when setting up load tests, measuring API performance, establishing performance budgets, or monitoring bundle size. Triggers on load-test, k6, performance-budget, Lighthouse-CI, bundle-analyzer, stress-test, throughput, latency-p99, Core-Web-Vitals, concurrent-users.
verified: 2026-03-18
versions: { k6: "1.6.1", "@lhci/cli": "0.15.1", "lighthouse": "12.6.1" }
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

> Verificado: 2026-04-02. k6: auto extension resolution (sin xk6 manual), MCP server para AI-assisted scripting, `frameLocator()` en browser module. CVE-2026-33186 parcheado via grpc dependency.

## Contexto CryptoDuels

```
Objetivo: soportar 100+ jugadores concurrentes (MVP), 1000+ (scaling)
Infraestructura: Vercel serverless (frontend) + Node.js worker (backend WebSocket)
Endpoints criticos bajo carga:
  - WebSocket /ws (matchmaking, duel events) — concurrent connections
  - POST /api/auth/siwe (SIWE login) — rate limit
  - GET /api/duels (lista de duelos activos) — real-time
  - POST /api/withdraw (retiro USDC) — on-chain tx
  - GET /api/lobby (lobby state) — high frequency polling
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

## Capa 1: k6 v1.6.1 — Load Testing de API

### Setup

```bash
# Instalar k6 v1.6.1 (no es npm — es binario Go)
# Windows: winget install k6 | choco install k6
# Mac: brew install k6
# Linux: sudo apt install k6 (o snap)
```

### Scripts de Test

Tres tipos de test disponibles — scripts completos en `references/k6-test-examples.md`:

| Script | Proposito | VUs | Threshold clave |
|--------|-----------|-----|-----------------|
| `api-average.js` | Carga sostenida normal | 50 (2min) | p95 < 500ms, p99 < 1s, errors < 1% |
| `api-spike.js` | Pico repentino 10x | 100 (30s) | p95 < 2s, errors < 5% |
| `api-breakpoint.js` | Encontrar limite | 50→200 ramp | p99 < 1s, `abortOnFail: true` |

Patron comun: `setup()` autentica una vez, `default()` ejecuta requests con `sleep(1)`.

```bash
# Ejecutar
k6 run tests/load/api-average.js --env BASE_URL=http://localhost:3000
k6 run tests/load/api-average.js --out json=results.json  # output para CI
```

### Thresholds recomendados CryptoDuels

| Endpoint | p95 | p99 | Error rate |
|----------|-----|-----|------------|
| GET /api/clientes | 300ms | 800ms | < 1% |
| POST /api/contratos | 500ms | 1500ms | < 1% |
| GET /api/tarifas/comparar | 800ms | 2000ms | < 2% |
| GET /api/dashboard | 500ms | 1500ms | < 1% |
| POST /api/auth | 200ms | 500ms | < 1% |

## Capa 2: Lighthouse CI (lhci 0.15.1, Lighthouse 12.6.1) — Core Web Vitals

### Setup

```bash
npm install -D @lhci/cli@0.15.1
```

### Configuracion

```javascript
// lighthouserc.cjs
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'npm run start',
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 30000,
      url: [
        'http://localhost:3000/',
        'http://localhost:3000/clientes',
        'http://localhost:3000/contratos',
      ],
      numberOfRuns: 3, // 3 runs por URL, toma mediana
      settings: {
        preset: 'desktop',
      },
    },
    assert: {
      assertions: {
        // Core Web Vitals
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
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

### Setup

```bash
npm install -D @next/bundle-analyzer
```

```typescript
// next.config.ts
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
ANALYZE=true npm run build
# Abre 2 paginas: client bundles + server bundles
```

### Performance budgets en CI

```javascript
// scripts/check-bundle-size.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGETS = {
  'app/page': 150_000,        // 150KB para homepage
  'app/clientes': 200_000,    // 200KB para clientes
  'app/contratos': 250_000,   // 250KB para contratos (wizard pesado)
  '_app': 100_000,            // 100KB shared
}

// Leer .next/build-manifest.json y verificar tamanos
const manifest = JSON.parse(readFileSync('.next/build-manifest.json', 'utf8'))
let violations = 0

for (const [route, maxSize] of Object.entries(BUDGETS)) {
  const files = manifest.pages[`/${route}`] || []
  const totalSize = files.reduce((sum, file) => {
    const filePath = join('.next', file)
    try { return sum + statSync(filePath).size } catch { return sum }
  }, 0)

  if (totalSize > maxSize) {
    console.error(`BUDGET EXCEEDED: ${route} = ${(totalSize/1024).toFixed(0)}KB (max ${(maxSize/1024).toFixed(0)}KB)`)
    violations++
  }
}

process.exit(violations > 0 ? 1 : 0)
```

## Capa 4: Playwright — Web Vitals en E2E

Medir Core Web Vitals durante tests E2E existentes.

```typescript
// tests/e2e/helpers/web-vitals.ts
import type { Page } from '@playwright/test'

interface WebVitals {
  lcp: number | null
  cls: number | null
  ttfb: number | null
}

export async function measureWebVitals(page: Page): Promise<WebVitals> {
  return page.evaluate(() => {
    return new Promise<WebVitals>((resolve) => {
      const vitals: WebVitals = { lcp: null, cls: null, ttfb: null }

      // TTFB
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
      vitals.ttfb = nav?.responseStart ?? null

      // LCP
      new PerformanceObserver((list) => {
        const entries = list.getEntries()
        const last = entries[entries.length - 1]
        vitals.lcp = last?.startTime ?? null
      }).observe({ type: 'largest-contentful-paint', buffered: true })

      // CLS
      let clsValue = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!(entry as any).hadRecentInput) {
            clsValue += (entry as any).value
          }
        }
        vitals.cls = clsValue
      }).observe({ type: 'layout-shift', buffered: true })

      // Esperar 3s para recolectar metricas
      setTimeout(() => resolve(vitals), 3000)
    })
  })
}

// Uso en test E2E
test('dashboard carga en < 2.5s LCP', async ({ page }) => {
  await page.goto('/dashboard')
  await page.waitForLoadState('networkidle')

  const vitals = await measureWebVitals(page)
  expect(vitals.lcp).toBeLessThan(2500)
  expect(vitals.cls).toBeLessThan(0.1)
})
```

## CI Integration (GitHub Actions)

```yaml
# .github/workflows/performance.yml
name: Performance Tests
on:
  pull_request:
    branches: [main]

jobs:
  lighthouse:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx lhci autorun
        env:
          LHCI_GITHUB_APP_TOKEN: ${{ secrets.LHCI_GITHUB_APP_TOKEN }}

  bundle-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: node scripts/check-bundle-size.mjs
```

k6 load tests se ejecutan contra staging (no en CI por defecto — requiere app corriendo).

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

Verificado: 2026-03-18
