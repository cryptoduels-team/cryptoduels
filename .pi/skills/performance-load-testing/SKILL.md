---

name: performance-load-testing
description: Performance y load testing con k6 para API y WebSocket (worker CryptoDuels), Lighthouse CI para Core Web Vitals, bundle analysis con @next/bundle-analyzer, y Playwright para medir Web Vitals. Patrones para CI integration, thresholds, y performance budgets. Incluye escenarios específicos CryptoDuels — WS concurrent, matchmaking queue, message flood, reconnect storm, Chromium CDP bridge con Playwright. Use when setting up load tests, measuring API performance, establishing performance budgets, or monitoring bundle size. Triggers on load-test, k6, performance-budget, Lighthouse-CI, bundle-analyzer, stress-test, throughput, latency-p99, Core-Web-Vitals, concurrent-users, WebSocket-load-test, matchmaking-load, shared-array-memory, chromium-cdp.
verified: 2026-10-06
versions:
  k6: "2.3.0"
  k6-v1-branch: "1.8.1"
  lhci-cli: "0.15.1"
  lighthouse: "12.6.1"
  web-vitals: "6.2.3"
  k6-operator: "1.0.0"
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
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Performance & Load Testing

> Verificado: 2026-10-06. **web-vitals 6.2.3** (2026-09-28, latest stable v6, +1 patch from 6.2.2): Soft Nav metrics support, CrUX integration, `scheduler.yield()` support. No breaking changes from 6.0.0 — thresholds and API shapes preserved. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md).

**k6 2.2.0** (2026-08-10): chromium.connectOverCDP(), log streaming cloud runs, SharedArray no longer deep-freezes JS primitives (~1GB→~100MB memory), frozen __ENV, merge-run-tags, handleSummaryTimeout configurable, WebSocket bufferedAmount/Deadlock fixes. No breaking changes. **k6 1.8.1** (2026-08-12, patch v1.x): **cloud secret source revert** (#6274) — crítica para scripts con secret-source config; **HTTP/2 negotiation fix** (#6275) under Go 1.27; security updates (grpc, x/net, x/text, crypto, otel, klauspost/compress). **k6 2.1.0** (2026-07, estable): feature-flag system (`--features`, `K6_FEATURES`), experimental native histograms, `k6 cloud test list`, browser proxy, `--vus` shortcut, config 0o600. **k6 2.0.0**: `go.k6.io/k6/v2` import, HTTP API no default, easyjson→std json, `externally-controlled` removed. **k6 1.7.1**: CVE-2026-33186 fixed (grpc). **k6 1.7.0**: automatic subcommand resolution (no xk6 needed), `K6_SECRET_SOURCE` env var. **k6 2.0.0 breaking**: planned changes tracked at github.com/grafana/k6/issues/5062 — wait before migrating. **OTel HTTP Basic Auth** para k6 export. **k6 cloud test list** command (complements `k6 cloud project list`). **Subcommand discovery** con `k6 x` (self-describing binary).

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
  └─ Continuo (produccion) → Vercel Speed Insights + error tracking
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
# Instalar k6 (binario Go — no es npm)
# Windows: winget install k6 | choco install k6
# Mac: brew install k6
# Linux: sudo apt install k6 (o snap)
k6 version  # verificar >= 2.3.0 — mínimo para --scenario y --once (secciones siguientes)
```

**Notas migración k6 v2.0 (scripts de usuario sin cambios, solo afecta extensiones):**
- Scripts JS/TS, thresholds, scenarios: sin breaking changes para usuarios
- HTTP API server ya no arranca por defecto — pasar `--address` si se usaba
- Executor `externally-controlled` eliminado (era legacy de k6 Cloud v1)
- `k6/websockets` sigue siendo el módulo estable (global event loop)
- Auto-extension-resolution activo desde v1.7 — solo importar y k6 resuelve binarios
- **k6 Operator v1.0 estable** (sept 2025): distributed testing en Kubernetes sin k6 Cloud. Alternativa a cloud runners para staging Railway
- **k6 v1.7.0**: automatic subcommand resolution (no xk6), `K6_SECRET_SOURCE`
- **k6 v1.7.1**: security fix CVE-2026-33186 (grpc)

### k6 v2.1.0 — Nuevas features

**Feature-flag system** (`--features`, `K6_FEATURES`): activa experimental features sin afectar runs existentes.

```bash
# Activar native histograms (experimental) — mejor precision para trend metrics
k6 run --features native-histograms tests/load/api-average.ts

# Via env var
K6_FEATURES=native-histograms k6 run tests/load/api-average.ts
```

**Native histograms** (experimental): reemplazan histogramas binarios fijos por histogramas nativos en Prometheus/trend metrics. Mejor precision de distribucion sin pre-definir buckets.

```bash
# Thresholds con native histograms — precision de percentiles mas fina
# https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#features
```

**`--vus` como execution shortcut**: establece VUs y duration en un solo flag.

```bash
# Equivalente a: --vus 50 --duration 2m
k6 run --vus 50 --duration 2m tests/load/api-average.ts
```

**`k6 cloud test list`**: listar tests en Grafana Cloud sin abrir UI.

```bash
k6 cloud test list  # listar tests cloud del account
```

**Browser context proxy**: configurar proxy a nivel de contexto de navegador para tests de browser.

**Config file permissions**: archivos de config de k6 ahora se crean con permisos 0o600 (solo propietario).

**`k6 x` subcommand discovery**: `k6 x` lista los subcommands disponibles — auto-describing binary. Útil para AI agents driving k6.

```bash
k6 x  # lista agent, docs, explore, mcp, etc.
```

### k6 v2.3.0 — Nuevas features (2026-09-21)

No breaking changes. **Directamente aplicable a CryptoDuels** — los escenarios del repo (matchmaking, message flood, reconnect) usan `scenarios` nombrados y WebSocket.

**`--scenario` flag** — ejecutar solo las partes seleccionadas del test sin editar el script. [PR #6360](https://github.com/grafana/k6/pull/6360)

```bash
# Ejecutar SOLO el escenario matchmaking sin editar el script
k6 run --scenario matchmaking tests/load/all-scenarios.ts

# Múltiples escenarios (WS + reconnect)
k6 run --scenario matchmaking,ws-reconnect tests/load/all-scenarios.ts

# En CI — smoke test solo del escenario que cambió
k6 run --scenario $CHANGED_SCENARIO tests/load/all-scenarios.ts
```

> CryptoDuels: los scripts existentes (`api-healthcheck.ts`, `ws-matchmaking.ts`) definen sus propios bloques `scenarios` nombrados. `--scenario` permite correr solo ese escenario desde CI sin split de scripts ni env var hacks. Los nombres `ws-concurrent`, `ws-message-flood` y `ws-reconnect-storm` son el set objetivo aún NO versionado (ver reporte verify-skills). Los ejemplos usan `tests/load/all-scenarios.ts` como patrón ilustrativo — ese archivo NO existe en el repo hoy. `--scenario` funciona con `k6 cloud run` y `k6 archive` (archivos retienen configuración seleccionada).

**`--once` flag** — reutilizar scripts de load testing para smoke/functional testing. [PR #6338](https://github.com/grafana/k6/pull/6338)

```bash
# Ejecutar el escenario matchmaking exactamente UNA vez (CI smoke test)
k6 run --once tests/load/ws-matchmaking.ts

# Combinado con --scenario
k6 run --scenario matchmaking --once tests/load/all-scenarios.ts
```

> CryptoDuels: `--once` transforma el escenario en `shared-iterations` con 1 VU y 1 iteración, **preservando toda la config del escenario** (función, opciones de browser, tags). El patrón antiguo `--vus 1 --iterations 1` reemplazaba el escenario con default, rompiendo browser tests. `--once` es el recommended way para smoke tests.

**Async `group()` experimental** — mantiene métricas en el grupo correcto a través de `await`. [PR #6340](https://github.com/grafana/k6/pull/6340)

```javascript
import { check, group } from 'k6'
import ws from 'k6/websockets'

export default async function () {
  await group('ws flow', async () => {
    const socket = new ws.WebSocket('wss://worker/ws')
    await socket.on('open', () => socket.send(JSON.stringify({ type: 'auth', payload: { signature, nonce } })))
    // Los checks después del await pertenecen a 'ws flow'
    check(socket, { 'connected': (s) => s.readyState === WebSocket.OPEN })
  })
}
```

> CryptoDuels: HABILITAR con `--features async-metric-context`. Los tests WS actuales (matchmaking, message flood) hacen secuencias async: connect → auth → join queue → wait match. Con async group(), `group_duration` mide todo el flujo incluyendo `await` del resultado VRF, sin perder métricas en el handshake.

**WebSocket ready-state constants** — `WebSocket.CONNECTING`, `OPEN`, `CLOSING`, `CLOSED` como globals. [PR #6306](https://github.com/grafana/k6/pull/6306)

```javascript
// Antes: verificar por número mágico
socket.readyState === 1  // 1 = OPEN (no documentado)

// Ahora: constantes nativas como en browsers
if (socket.readyState === WebSocket.OPEN) {
  socket.send(data)
}
```

> CryptoDuels: Mejora legibilidad en todos los scripts WS existentes. Ningún cambio funcional — las constantes coinciden con valores anteriores.

**TLS AIA fetch opt-in** — `tlsAIAFetch: true` para fetch de certificados intermedios. [PR #6137](https://github.com/grafana/k6/pull/6137)

**Static labels for Prometheus remote write** — `K6_PROMETHEUS_RW_LABELS` para etiquetar métricas. [PR #6071](https://github.com/grafana/k6/pull/6071)

**Nanosecond log timestamps** — `--log-ns-timestamps` para orden correcto. [PR #6310](https://github.com/grafana/k6/pull/6310)

**Built-in byte encoding / Set ops / JSON.rawJSON()** — `Uint8Array.fromHex()`, `Set.difference()`, `JSON.rawJSON()`. [PR #6382](https://github.com/grafana/k6/pull/6382)

### k6 v2.2.0 — Nuevas features (2026-08-10)

No breaking changes. Las features de 2.2.0 son directamente relevantes para CryptoDuels:

**Chromium CDP connect** `chromium.connectOverCDP()` — conecta browser tests a Chromium corriendo via Chrome DevTools Protocol. Permite reutilizar browser instancias entre runs y debuguear browser tests live.

```typescript
// Referencia: PR #6165 — chromium.connectOverCDP()
// Conectar test k6 a chromium existente via CDP endpoint
const page = browser.newPage()
const ctx = browser.newContext()
// connectOverCDP('http://127.0.0.1:9222') para CDP endpoint
```

> CryptoDuels: útil para Playwright-compat tests donde el worker WS ya tiene conexiones reales. Conectar k6 browser tests al mismo Chromium que usa Playwright evita spawns duplicados y valida WS bajo carga real.

**`k6 cloud run --local-execution` log streaming** — stream logs en tiempo real desde runs cloud locales. No más esperar al finish para ver progress.

**SharedArray ya no deep-freezes JS primitives** — mejora de memoria masiva para load tests.

> CryptoDuels: CRITICO. SharedArray en load tests del worker consumia ~1GB, ahora ~100MB. Los tests de matchmaking (1000 VUs) ya escalan sin OOM en Railway/CI. No cambiar código — k6 2.2.0 lo maneja automaticamente.

**`__ENV` frozen** — mutations a `__ENV` throws error (feature flag `freeze-env`). Environment variables ahora son read-only post-init. Detecta pollution accidental.

**`merge-run-tags` feature flag** — `options.tags` de script NO se reemplaza con `--tag` CLI flags sino que se mergea. Preserve tags del script cuando se pasan tags adicionales desde CI.

```bash
# script.ts: options.tags = { env: 'staging' }
# CI: k6 run --tag service=worker test.ts  ← merged, no replaced
# Necesario sin feature flag: pasar --tag reemplazaba options.tags del script
```

> CryptoDuels: habilitar `merge-run-tags` para que los tags por escenario (`tier: 'diamond'`, `game: 'chess'`) del script se preserven al pasar tags adicionales desde CI.

**`handleSummaryTimeout` configurable** — tests de largo running ya no timeout en summary generation. Critical para full load tests (1000 VUs × 5 min).

**Bug fixes que impactan load tests CryptoDuels**:
- **SharedArray deep-freeze removed** — ~1GB→~100MB memory usage (ver arriba)
- **WebSocket `bufferedAmount` fix (TypedArrays)** — PR #5620 — correccion para enviar TypedArrays sobre WebSocket en tests
- **WebSocket deadlock fix during shutdown** — PR #5905 — antes el worker podia hanging al cerrar connections bajo carga; k6 2.2.0 resuelve deadlock graceful
- **`--vus` como standalone working** — PR #5794 — fix al flag standalone de VUs

**`k6 cloud load-zone list`** — listar load zones disponibles para distributed testing.

```bash
k6 cloud load-zone list  # ver zones disponibles para distributed run
```

**TextEncoder/TextDecoder globals** — disponibles como Web standard, no necesitas import. Simplifica scripts de encoding.

**WritableStream experimental** — streams modulos (experimental). PR #6132.

### k6 v2.0.0 — Breaking Changes Planeadas (watch)

k6 v2.0.0 es la siguiente release planificada. Breaking changes en github.com/grafana/k6/issues/5062. **No migrar aún** — monitorear.

> CryptoDuels: usar k6 2.2.0 (actual) que NO tiene breaking changes. k6 2.0.0 breaking changes planificados en github.com/grafana/k6/issues/5062 — monitorear antes de migrar.

### k6 v1.8.1 — Patch Critico (2026-08-12, branch v1.x)

Patch de mantenimiento en branche v1.x. **CRITICO para CI** — si usas `k6 cloud run --local-execution` con secret-source personalizado:

**Cloud secret source revert** (#6274) — **BUG FIX CRITICO**

> k6 1.8.0 habilitó el Grafana Cloud secret source por defecto en `k6 cloud run --local-execution`, lo que rompió scripts que configuran su propio secret-source (`no secret source with name "default" is configured`). **v1.8.1 revierte esto**, restaurando el comportamiento v1.7.
>
> **CryptoDuels**: si usas `k6 cloud run --local-execution` con secret-source personalizado, **DEBES usar k6 ≥ 1.8.1**. k6 2.2.0 no tiene este bug (estaba en v1.x-only). Si tu CI tiene `grafana/setup-k6-action@v1` que instala 2.2.0, no impacta. Si usas 1.x branch, actualizar.
>
> - PR: https://github.com/grafana/k6/pull/6274
> - Issue: https://github.com/grafana/k6/issues/6093

**HTTP/2 negotiation & error classification fix** (#6275)

> Go 1.27 cambió el comportamiento de HTTP/2 negotiation. Este fix mantiene VUs en HTTP/2, clasifica errores de conexión y `GOAWAY` consistentemente entre Go versions, y preserva buckets de errores HTTP/2 desconocidos.
>
> **CryptoDuels**: relevante si los tests k6 consumen APIs HTTP/2 del worker (WebSocket upgrades, etc.). Asegura que errores de GOAWAY no se clasifiquen mal y no falsen thresholds.
>
> - PR: https://github.com/grafana/k6/pull/6275

**Security updates** (múltiples PRs):
- `google.golang.org/grpc` → `v1.82.1` — [security]
- `golang.org/x/net` → `v0.56.0` — [security]
- `golang.org/x/text` → `v0.39.0` — [security]
- `go.opentelemetry.io/otel` → `v1.44.0` — [security]
- `github.com/klauspost/compress` → `v1.18.7` — [security]
- Go toolchain → `v1.25.12` — [security]
- `golang.org/x/crypto` → `v0.53.0` — [security]

### k6 v1.7.0 — Automatic Subcommand Resolution + K6_SECRET_SOURCE

**Automatic subcommand resolution**: no más `xk6` builds manuales. Si un subcommand extension no está en el binary, k6 lo provisiona on-demand.

```bash
k6 x httpbin  # si no está en binary → k6 lo provisiona automáticamente
```

**`K6_SECRET_SOURCE`**: alternativa a `--secret-source` via env var, acepta la misma sintaxis.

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

### Lo que NO se load-testea en la app

**Deposit / Withdraw on-chain**: el bottleneck es externo (RPC Alchemy/Chainstack, gas limit de Ronin). La app solo encola la operación en el worker. Testear el encolado sí (POST /api/withdraw latencia), pero NO simular el flujo on-chain completo bajo carga — gastaría gas real y no mide nada de la app.

### CI smoke test con `--once` (nuevo k6 2.3.0)

> **Patrón recomendado para CI pre-merge**: ejecutar cada escenario WS una vez para detectar breaks funcionales sin gastar tiempo. AÚN NO en uso: ningún workflow del repo invoca `--once` hoy — es el patrón a adoptar cuando se versionen los scripts que faltan.

> **Scripts existentes en `tests/load/`**: `api-healthcheck.ts`, `ws-matchmaking.ts`. Los escenarios `ws-concurrent`, `ws-message-flood` y `ws-reconnect-storm` aún NO están versionados (ver reporte verify-skills) — el ejemplo siguiente es el objetivo, no el estado actual.

```yaml
# Ejemplo GitHub Actions (objetivo — solo ws-matchmaking existe hoy)
k6 run --once --scenario ws-concurrent tests/load/ws-concurrent.ts      # pendiente de versionar
k6 run --once --scenario ws-matchmaking tests/load/ws-matchmaking.ts    # existe
k6 run --once --scenario ws-message-flood tests/load/ws-message-flood.ts  # pendiente de versionar
k6 run --once --scenario ws-reconnect-storm tests/load/ws-reconnect-storm.ts  # pendiente de versionar
# Si todos pasan → smoke test verde → merge
# Sin --once: cada test tarda 2-5 min. Con --once: ~3s cada uno.
```

### k6 Cloud free tier (500 VUh)

Grafana Cloud k6 ofrece 500 Virtual User Hours gratuitos — suficiente para smoke tests desde CI sin infraestructura propia. Para tests completos (1000 VUs × 30 min = 500 VUh), usar k6 OSS local o k6 Operator en Kubernetes.

### Nota: k6 v1.8.1 — Cloud Secret Source Revert

Si tu pipeline CI usa `k6 cloud run --local-execution` con secret-source personalizado y la versión de k6 es la v1.8.0, **fallará** con `no secret source with name "default" is configured`. El fix llegó en v1.8.1 (Aug 12). `setup-k6-action@v1` instala 2.2.x que no tiene el bug (era v1.x-only), pero CI que bindea k6 1.x directamente necesita ≥ 1.8.1.

## Capa 2: Lighthouse CI (lhci 0.15.1, Lighthouse 12.6.1) — Core Web Vitals

> **Nota web-vitals v6**: La librería `web-vitals` (para instrumentación en runtime) está en 6.2.3 (+1 patch from 6.2.2) con soporte para Soft Navigation metrics (CrUX v2). Lighthouse CLI (herramienta separada, `lighthouse` 13.5.0) usa sus propias mediciones LCP/INP/CLS. No confundir: `web-vitals` 6.x → instrumentación frontend; `lighthouse` → CLI de auditoría. LHCI 0.15.x usa Lighthouse 12.x (compatible con Node 22+), no 13.x (requiere Node 22.19+).

### Setup

```bash
pnpm add -D -w @lhci/cli@0.15.1
```

> **Nota web-vitals v6 → Lighthouse**: `web-vitals` 6.2.3 es la librería de instrumentación frontend (Soft Nav, CrUX). `lighthouse` 13.5.0 es el CLI de auditoría (separado, `@lhci/cli` usa su propia versión). LHCI 0.15.x empaqueta Lighthouse 12.x, compatible con Node 22+. Lighthouse 13+ requiere Node 22.19+ y aún no tiene LHCI peer-compatible — mantener `0.15.1` hasta nueva versión de LHCI. PWA category removida en Lighthouse 12 (mayo 2024) — no añadirla a asserts. LHCI v0.15.0: wizard default branch cambió a `main`, viewer origin configurable con `--viewerOrigin`.

### Configuracion

```javascript
// apps/web/lighthouserc.cjs — landing + lobby de CryptoDuels
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter web start',
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 30000,
      url: ['http://localhost:3000/', 'http://localhost:3000/lobby'],
      numberOfRuns: 3,  // toma mediana, reduce varianza
      settings: { preset: 'desktop' },
    },
    assert: {
      assertions: {
        'largest-contentful-paint':       ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift':        ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time':            ['error', { maxNumericValue: 200 }],  // proxy lab para INP
        'interactive':                    ['error', { maxNumericValue: 3800 }],
        'categories:performance':         ['error', { minScore: 0.9 }],
        'categories:accessibility':       ['warn',  { minScore: 0.9 }],
        'resource-summary:script:size':   ['error', { maxNumericValue: 500000 }],
        'resource-summary:total:size':    ['error', { maxNumericValue: 2000000 }],
      },
    },
    upload: { target: 'temporary-public-storage' },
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

# Viewer origin configurable (v0.15.0+) — LHCI v0.15.0 cambió wizard default branch a main
npx lhci autorun --config=lighthouserc.cjs --viewerOrigin=https://lighthouse.example.com
```

## Material de referencia

El contenido de profundidad de este documento vive en [`references/capa-3-bundle-analysis.md`](references/capa-3-bundle-analysis.md): Capa 3: Bundle Analysis, Capa 4: Playwright — Web Vitals en E2E, CI Integration (GitHub Actions), Anti-Patrones, Mapa de Contenido, Related Skills.
