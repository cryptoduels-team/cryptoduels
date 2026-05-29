---
name: performance-load-testing
description: Performance y load testing con k6 para API y WebSocket (worker CryptoDuels), Lighthouse CI para Core Web Vitals, bundle analysis con @next/bundle-analyzer, y Playwright para medir Web Vitals. Patrones para CI integration, thresholds, y performance budgets. Incluye escenarios específicos CryptoDuels: WS concurrent, matchmaking queue, message flood, reconnect storm. Use when setting up load tests, measuring API performance, establishing performance budgets, or monitoring bundle size. Triggers on load-test, k6, performance-budget, Lighthouse-CI, bundle-analyzer, stress-test, throughput, latency-p99, Core-Web-Vitals, concurrent-users, WebSocket-load-test, matchmaking-load, clinic.js, profiling, server-side-profiling.
verified: 2026-05-29
versions: { k6: "2.0.0", "@lhci/cli": "0.15.1", "lighthouse": "12.6.1", "web-vitals": "5.2.0", "k6-operator": "1.0.0", "k6-testing": "0.6.1" }
trigger: "cuando hagas load testing, performance budgets, bundle analysis, stress tests, o WS load testing del worker"
scope: shared
auto_invoke:
  - "configurar load tests k6"
  - "establecer performance budgets"
  - "analizar bundle size"
  - "medir latencia/throughput"
  - "load test WebSocket worker"
  - "test matchmaking bajo carga"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/k6-test-examples.md` — load only when writing or reviewing k6 test scripts
> - `references/k6-assertions-api.md` — load only when usando expect() / soft assertions en browser tests
> - `references/profiling-server-side.md` — load only when perfilando el worker Node.js bajo carga
> - `references/lighthouse-ci-config.md` — load only when configurando Lighthouse CI
> - `references/bundle-budget-script.md` — load only when revisando bundle budgets
> - `references/playwright-web-vitals.md` — load only when midiendo Web Vitals en E2E
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Performance & Load Testing

> Verificado: 2026-05-29. **k6 2.0.0** (estable): import path cambió a `go.k6.io/k6/v2` (solo afecta extensiones), executor `externally-controlled` eliminado, HTTP API server ya no arranca por defecto (`--address`). Sin breaking changes en scripts JS/TS ni thresholds. `k6/websockets` sigue siendo el módulo estable (`k6/experimental/websockets` deprecated). Nueva **Assertions API** (`expect()` / `expect.soft()`) vía `k6-testing@0.6.1` — Playwright-style, para browser tests; el idiom de load tests sigue siendo `check()` + thresholds. Nuevo output JSON estructurado (`--out json`) para CI/AI agents. **k6 Operator v1.0** (sept 2025): distributed testing en Kubernetes sin k6 Cloud. k6 Cloud free tier: 500 VUh. **Nuevos en 2.0**: `k6 x agent` (MCP para AI coding assistants, preview) + `k6 deps` (lista extensiones requeridas por un script). Auto-extension-resolution ahora **solo inspecciona imports ESM** (no `require()`). `k6/experimental/redis` eliminado del core → usar `k6/x/redis`. Lighthouse CI en 0.15.1 (Lighthouse 13 requiere Node 22.19+, no soportado aún). Next.js 16.1+ incluye Turbopack Bundle Analyzer experimental nativo. **Server-side profiling** del worker bajo carga: usar `clinic.js` (Doctor → CPU/I/O health check, Flame → flamegraph, Bubbleprof → async delays, Heap → memory leaks) — ver `references/profiling-server-side.md`.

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

## Capa 1: k6 v2.0 — Load Testing de API y WebSocket

### Setup

```bash
# Instalar k6 v2.0 (binario Go — no es npm)
# Windows: winget install k6 | choco install k6
# Mac: brew install k6
# Linux: sudo apt install k6 (o snap)
k6 version  # verificar >= 2.0.0
```

**Notas migración k6 v2.0 (scripts de usuario sin cambios, solo afecta extensiones):**
- Scripts JS/TS, thresholds, scenarios: sin breaking changes para usuarios
- HTTP API server ya no arranca por defecto — pasar `--address` si se usaba
- Executor `externally-controlled` eliminado (era legacy de k6 Cloud v1)
- `k6/websockets` sigue siendo el módulo estable (global event loop); `k6/ws` legacy sigue disponible pero sin actualizaciones
- Auto-extension-resolution inspecciona **solo imports ESM** — no funciona con `require()` (CommonJS)
- `k6/experimental/redis` **eliminado del core** — cambiar imports a `k6/x/redis`; k6 provisionará `xk6-redis` automáticamente
- **k6 Operator v1.0 estable** (sept 2025): distributed testing en Kubernetes sin k6 Cloud. Alternativa a cloud runners para staging Railway
- **`k6 deps`** (nuevo en 2.0): lista todas las extensiones requeridas por un script o archive. Útil antes de un distributed run

### AI-Assisted Testing (k6 x agent — preview en 2.0)

k6 2.0 introduce integración nativa con AI coding assistants (Claude Code, Cursor, Codex, GitHub Copilot) mediante un servidor MCP y un conjunto de skills portables.

```bash
# Registrar el MCP server de k6 en Claude Code
k6 x agent init claude-code

# Navegar la registry de extensiones desde CLI
k6 x explore

# Acceder a docs de k6 sin salir de la sesión
k6 x docs

# Listar extensiones requeridas por un script (útil pre-deploy)
k6 deps tests/load/ws-concurrent.ts
```

**Herramientas MCP expuestas** (via `k6 x mcp`, actualmente en preview):
- `validate_script` — valida sintaxis y módulos de un script k6
- `run_script` — ejecuta el test e inspecta resultados inline
- `k6 x docs` — busca en la documentación oficial sin salir del agente

> **Nota**: `k6 x mcp` está en **preview** en 2.0. No usar en CI/CD productivo — la API puede cambiar. Para CI, usar `grafana/setup-k6-action@v1` como hasta ahora.

**Relevancia para CryptoDuels**: con Claude Code activo, `k6 x agent init claude-code` permite que el agente valide scripts de load test en el mismo contexto, sin salir de la sesión. Útil para iterar rápido en los escenarios WS.

### Scripts de Test

Scripts completos en `references/k6-test-examples.md`:

| Script | Proposito | VUs | Threshold clave |
|--------|-----------|-----|-----------------|
| `api-average.ts` | Carga sostenida normal | 50 (2min) | p95 < 500ms, p99 < 1s, errors < 1% |
| `api-spike.ts` | Pico repentino 10x | 100 (30s) | p95 < 2s, errors < 5% |
| `api-breakpoint.ts` | Encontrar limite | 50→200 ramp | p99 < 1s, `abortOnFail: true` |
| `ws-concurrent.ts` | WS connect + auth + heartbeat × N | 100/500/1000 | connect p95 < 500ms, msg p99 < 200ms |
| `ws-matchmaking.ts` | N players join queue → pair time | 100 (5min) | matchmaking p99 < 6s |
| `ws-message-flood.ts` | Burst `duel.action.*` messages | 50 (2min) | msg p99 < 200ms, errors < 1% |
| `ws-reconnect-storm.ts` | Kill connections, medir recovery | 100 | reconect p95 < 2s |

Patrón común API: `setup()` autentica una vez (SIWE), `default()` ejecuta requests con `sleep(1)`.

```bash
# Ejecutar localmente
k6 run tests/load/api-average.ts --env BASE_URL=http://localhost:3000
k6 run tests/load/api-average.ts --out json=results.json  # output para CI

# WS contra worker (Railway staging)
k6 run tests/load/ws-concurrent.ts --env WS_URL=wss://worker-staging.cryptoduels.com/ws
k6 run tests/load/ws-matchmaking.ts --env WS_URL=wss://worker-staging.cryptoduels.com/ws

# Distributed (k6 Operator en Kubernetes — alternativa a k6 Cloud)
# Ver referencias/k6-test-examples.md sección "Distributed"
```

### Thresholds CryptoDuels (cross-ref: observability-sli-slo)

| Endpoint / Hot path | p95 | p99 | Error rate |
|---------------------|-----|-----|------------|
| WS connect | 500ms | 1000ms | < 1% |
| WS message latency (round-trip) | 100ms | **200ms** | < 0.5% |
| WS matchmaking enqueue→matched | 3s | **6s** | < 1% |
| WS duel_resolved (post-VRF) | 5s | 8s | < 2% |
| WS heartbeat round-trip | 50ms | 150ms | < 0.5% |
| WS reconnect tras corte | 1s | 2s | < 2% |
| POST /api/auth/siwe | 200ms | 500ms | < 1% |
| GET /api/duels | 300ms | 800ms | < 1% |
| GET /api/lobby | 200ms | 500ms | < 1% |
| POST /api/withdraw (encola op tx) | 500ms | 1500ms | < 1% |

### Escenarios de carga CryptoDuels (Worker WS)

Los 4 escenarios críticos contra staging Railway. Scripts completos en `references/k6-test-examples.md`.

| Escenario | Archivo | Qué mide | Threshold clave |
|-----------|---------|----------|-----------------|
| WS Concurrent (100/500/1000 VUs) | `ws-concurrent.ts` | connection time, heartbeat latency | heartbeat p99 < 200ms |
| Matchmaking Queue | `ws-matchmaking.ts` | `enqueue → duel_matched` time | p99 < 6s |
| Message Flood (10 msg/s × VU) | `ws-message-flood.ts` | backpressure, latencia bajo burst | action p99 < 200ms |
| Reconnect Storm | `ws-reconnect-storm.ts` | re-auth + re-enqueue tras corte | p95 < 2s |

### Profiling del worker bajo carga (server-side)

k6 mide desde el cliente. Para diagnosticar el worker Node.js cuando los números no cierran:

```bash
# 1. Mientras k6 corre, en otra terminal:
npx clinic doctor -- node apps/worker/dist/index.js   # health check + recomendación
npx clinic flame  -- node apps/worker/dist/index.js   # flamegraph CPU
npx clinic bubbleprof -- node apps/worker/dist/index.js  # async delays (matchmaking queue)
npx clinic heapprofiler -- node apps/worker/dist/index.js  # memory leaks en WS connections
```

Guía completa (Doctor → Flame → fix → verificar con k6) → `references/profiling-server-side.md`.

### Lo que NO se load-testea en la app

**Deposit / Withdraw on-chain**: el bottleneck es externo (RPC Alchemy/Chainstack, gas limit de Ronin). La app solo encola la operación en el worker. Testear el encolado sí (POST /api/withdraw latencia), pero NO simular el flujo on-chain completo bajo carga — gastaría gas real y no mide nada de la app.

### k6 Cloud free tier (500 VUh)

Grafana Cloud k6 ofrece 500 Virtual User Hours gratuitos — suficiente para smoke tests desde CI sin infraestructura propia. Para tests completos (1000 VUs × 30 min = 500 VUh), usar k6 OSS local o k6 Operator en Kubernetes.

## Capa 2: Lighthouse CI (lhci 0.15.1, Lighthouse 12.6.1) — Core Web Vitals

### Setup

```bash
pnpm add -D -w @lhci/cli@0.15.1
```

> Nota: Lighthouse 13 requiere Node 22.19+, no soportado aún por `@lhci/cli`. Mantener `0.15.1`. PWA category eliminada en Lighthouse 12 — no añadirla a asserts.

Configuración completa + comandos de ejecución → `references/lighthouse-ci-config.md`.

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

Script completo (`apps/web/scripts/check-bundle-size.mjs`) → `references/bundle-budget-script.md`.

Budgets por ruta: `app/page` 200KB, `app/lobby/page` 250KB, `app/duel/[id]/page` 300KB, `_app` 150KB. Lee `build-manifest.json`, sale con código 1 si hay violaciones.

## Capa 4: Playwright — Web Vitals en E2E

Medir Core Web Vitals durante E2E existentes. `web-vitals` v5 via `addInitScript` (más fiable que `PerformanceObserver` raw para INP).

Helper completo (`tests/e2e/helpers/web-vitals.ts`) + ejemplo de test → `references/playwright-web-vitals.md`.

**Caveats v5 / lab:** `onINP` requiere interacción + `visibilitychange` (forzarlo). Llamar `onLCP/onCLS/onINP` UNA vez por página (repetidas → leak). Lab vs field: Lighthouse CI (TBT ≈ INP proxy) + Vercel Speed Insights (campo real).

## CI Integration (GitHub Actions)

### Estrategia por entorno

| Entorno | Tests | Trigger |
|---------|-------|---------|
| PR / preview | Lighthouse + bundle check + k6 smoke (10 VUs × 30s) | pull_request |
| Staging Railway | k6 full WS concurrent (100→1000 VUs) | nightly cron 03:00 UTC |
| Producción | Vercel Speed Insights (campo real) + Sentry | continuo |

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
      - uses: grafana/setup-k6-action@v1   # instala k6 v2.x
      - run: k6 run tests/load/ws-concurrent.ts
               --env WS_URL=${{ secrets.STAGING_WS_URL }} --env SMOKE=true
               # SMOKE=true activa ramp reducido: 10 VUs × 30s

  k6-nightly:
    if: github.event_name == 'schedule'
    steps:
      - uses: actions/checkout@v4
      - uses: grafana/setup-k6-action@v1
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

// Artillery vs k6: Artillery (YAML, Node.js) es alternativa válida para WS/Socket.IO,
// especialmente si el equipo prefiere YAML sobre JS para escenarios.
// CryptoDuels usa k6 por consistencia de stack (TypeScript, Go binary, thresholds CI).
// No mezclar ambas herramientas en el mismo proyecto.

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
| `references/k6-assertions-api.md` | expect() / expect.soft() (k6-testing@0.6.1) — Playwright-style para browser tests | Usar assertions en k6 browser |
| `references/profiling-server-side.md` | clinic.js: Doctor, Flame, Bubbleprof, Heap — workflow completo + fix de event loop | Diagnosticar el worker bajo carga |
| `references/lighthouse-ci-config.md` | lighthouserc.cjs completo + comandos lhci | Configurar Lighthouse CI |
| `references/bundle-budget-script.md` | check-bundle-size.mjs completo | Revisar bundle budgets en CI |
| `references/playwright-web-vitals.md` | web-vitals.ts helper + test E2E ejemplo | Medir Web Vitals en E2E |

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD para correr k6 y Lighthouse en cada PR | `github-actions-templates` |
| Monitoreo continuo post-deploy (Sentry, Speed Insights) | `monitoring-observability` |
| Resilencia bajo carga (circuit breaker, retry, timeout) | `resilience-patterns` |
| Caching para reducir latencia detectada por k6 | `caching-strategies` |
| Concurrencia en worker bajo carga (mutex, queue) | `concurrency-patterns` |
| Core Web Vitals — diagnóstico y optimización profunda | `core-web-vitals` |

Verificado: 2026-05-29
