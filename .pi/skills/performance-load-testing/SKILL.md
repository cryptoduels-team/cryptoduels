---

name: performance-load-testing
description: Performance y load testing con k6 para API y WebSocket (worker CryptoDuels), Lighthouse CI para Core Web Vitals, bundle analysis con @next/bundle-analyzer, y Playwright para medir Web Vitals. Patrones para CI integration, thresholds, y performance budgets. Incluye escenarios específicos CryptoDuels — WS concurrent, matchmaking queue, message flood, reconnect storm, Chromium CDP bridge con Playwright. Use when setting up load tests, measuring API performance, establishing performance budgets, or monitoring bundle size. Triggers on load-test, k6, performance-budget, Lighthouse-CI, bundle-analyzer, stress-test, throughput, latency-p99, Core-Web-Vitals, concurrent-users, WebSocket-load-test, matchmaking-load, shared-array-memory, chromium-cdp.
verified: 2026-12-01
versions:
  k6: "2.4.0"
  k6-v1-branch: "1.8.3"
  lhci-cli: "0.16.1"
  lighthouse: "13.6.0"
  web-vitals: "6.2.3"
  playwright: "1.65.0 (repo pin) / 1.65.1 (latest)"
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

> Verificado: 2026-12-01. **k6 2.4.0** (2026-11-12, stable): experimental native tracing (`--features=native-tracing` + `--traces-output=otel=...`, spans `k6.run` → `scenario` → `vu` → `iteration`), Ed25519/X25519 en WebCrypto, `http.query()`, structured gRPC error details, `--http-debug-redact`. **Advisories: 0 públicos en [grafana/k6](https://github.com/grafana/k6/security/advisories)** (revisado 2026-12-01; histórico: CVE-2026-33186 fixed en 1.7.1). **Breaking**: `browser_data_received` ahora usa el tamaño de transferencia codificado de Chrome DevTools (incluye redirects) — revalidar thresholds existentes ([#6496](https://github.com/grafana/k6/pull/6496)). **Deprecación**: outputs `influxdb` y `experimental-prometheus-rw` se retiran en k6 v3 — migrar a `--out opentelemetry` ([#6665](https://github.com/grafana/k6/pull/6665), [release](https://github.com/grafana/k6/releases/tag/v2.4.0)). **k6 v1.x branch en 1.8.3** (2026-11-13): fixes de seguridad `x/net` v0.62.0 + `klauspost/compress` v1.20.4 ([release](https://github.com/grafana/k6/releases/tag/v1.8.3)). **web-vitals 6.2.3** (2026-09-28, latest stable v6, +1 patch from 6.2.2): Soft Nav metrics support, CrUX integration, `scheduler.yield()` support. No breaking changes from 6.0.0 — thresholds and API shapes preserved. [CHANGELOG](https://raw.githubusercontent.com/GoogleChrome/web-vitals/main/CHANGELOG.md).

**k6 2.2.0** (2026-08-10): chromium.connectOverCDP(), log streaming cloud runs, SharedArray no longer deep-freezes JS primitives (~1GB→~100MB memory), frozen __ENV, merge-run-tags, handleSummaryTimeout configurable, WebSocket bufferedAmount/Deadlock fixes. No breaking changes. **k6 1.8.1** (2026-08-12, patch v1.x): **cloud secret source revert** (#6274) — crítica para scripts con secret-source config; **HTTP/2 negotiation fix** (#6275) under Go 1.27; security updates (grpc, x/net, x/text, crypto, otel, klauspost/compress). **k6 2.1.0** (2026-07, estable): feature-flag system (`--features`, `K6_FEATURES`), experimental native histograms, `k6 cloud test list`, browser proxy, `--vus` shortcut, config 0o600. **k6 2.0.0**: `go.k6.io/k6/v2` import, HTTP API no default, easyjson→std json, `externally-controlled` removed. **k6 1.7.1**: CVE-2026-33186 fixed (grpc). **k6 1.7.0**: automatic subcommand resolution (no xk6 needed), `K6_SECRET_SOURCE` env var. **k6 v2.0.0** ya migrado (contexto abajo). **OTel HTTP Basic Auth** para k6 export. **k6 cloud test list** command (complements `k6 cloud project list`). **Subcommand discovery** con `k6 x` (self-describing binary).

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

**Estado actual (verificado 2026-11-18)** — ya hay red, no estaba vacío:

| Pieza | Ruta | Estado |
|-------|------|--------|
| k6 WS/HTTP | `tests/load/{api-healthcheck,ws-matchmaking,ws-message-flood,ws-reconnect-storm}.ts` | versionados, con thresholds reales |
| Gate k6 por PR | `.github/workflows/performance.yml` job `validate` | `k6 inspect` sobre cada `tests/load/*.ts` (sin red, sin secretos) |
| Smoke programado | mismo workflow, job `smoke` | `k6 run --once` cada 4 días; requiere `PERF_WS_URL` (secret) + `PERF_BASE_URL` (variable) |
| Bundle budget | `apps/web/scripts/check-bundle-size.mjs` (`pnpm check:bundle`) | existe, **no** cableado a ningún workflow |
| Web Vitals reales | `apps/web/scripts/measure-web-vitals.mjs` (`pnpm measure:vitals`) | existe, Chromium vía Playwright, manual |
| Lighthouse CI | `apps/web/lighthouserc.cjs` | **drift**: `@lhci/cli` no instalado, ningún workflow lo ejecuta, y la config arranca `pnpm dev` (ver Capa 2) |
| `ws-concurrent.ts` (100/500/1000 VUs) | — | **no versionado**: el escenario de alta concurrencia sigue siendo el hueco real |

**Línea de carga (por qué aguanta miles de conexiones)**: `constant-vus` mantiene N sockets abiertos sin re-conectar — el coste es la conexión, no el mensaje; `SharedArray` dejó de deep-freezear primitivas en k6 2.2.0 (~1 GB → ~100 MB), que es lo que hacía OOM en runs de 1000 VUs; el rate limiter del worker acota mensajes por conexión, así que la carga útil se escala por concurrencia; y desde 2.4.0 `--features=native-tracing` atribuye la latencia a `scenario`/`vu`/`iteration` sin tocar el script. El worker ya exporta OTLP (`resilience-patterns`), así que run y servidor pueden compartir collector.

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
k6 version  # verificar >= 2.4.0 (el CI del repo no pinea: setup-k6-action instala stable 2.x)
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

### k6 v2.4.0 — Tracing nativo, deprecación de outputs (2026-11-12)

Sin breaking changes para scripts de usuario salvo el metric de browser (abajo). [Release](https://github.com/grafana/k6/releases/tag/v2.4.0)

**Tracing experimental del árbol de ejecución** (#6605) — spans para el run, cada escenario, cada activación de VU y cada iteración; los spans de browser cuelgan de su iteración. Es la pieza que faltaba para atribuir latencia: con `ws-matchmaking` en 500 VUs, un p99 alto deja de ser un número global y pasa a ser «este escenario, esta iteración».

```bash
# Requiere un traces output habilitado; sin él la feature no hace nada
k6 run --features=native-tracing --traces-output=otel=http://localhost:4318 \
  --env WS_URL="$WS_URL" tests/load/ws-reconnect-storm.ts
```

> CryptoDuels: el worker ya exporta OTLP (`resilience-patterns`), así que el run k6 y el worker pueden aterrizar en el mismo backend y cruzar `scenario`/`vu` con los spans del servidor. Jerarquía: `k6.run` → `scenario` → `vu` → `iteration`; iteraciones que fallan registran error, las cortadas por fin de escenario quedan `interrupted`.

**`--http-debug-redact`** (#6607) — enmascara `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, `X-Auth-Token`, `X-Amz-Security-Token` en `--http-debug` (también metadata gRPC). Off por defecto; `K6_HTTP_DEBUG_REDACT` o `httpDebugRedact`.

```bash
k6 run --http-debug --http-debug-redact --env BASE_URL="$BASE_URL" tests/load/api-healthcheck.ts
```

> CryptoDuels: el flujo SIWE manda `Authorization: Bearer <JWT>`; sin redaction, cada `--http-debug` deja el JWT de un jugador en los logs del runner de CI. Query params y bodies (`--http-debug=full`) **no** se enmascaran — no metas el nonce en la URL.

**`browser_data_received` cambió de semántica** (#6496) — ahora es el tamaño de transferencia codificado que reporta Chrome DevTools al terminar la respuesta, incluidos redirects. Para respuestas comprimidas difiere del valor anterior, así que **un threshold `browser_data_received` copiado de la era 2.3 puede pasar o fallar por el cambio, no por el código**. No hay browser tests en el repo hoy; si se añaden, fija el baseline con 2.4.0 y no lo compares con runs viejos.

**Outputs InfluxDB y Prometheus remote-write deprecados** (#6665) — siguen funcionando en 2.4.0 pero loguean warning y desaparecen en k6 v3.

```bash
# Antes: --out experimental-prometheus-rw
# Ahora: métricas por OTLP (mismo collector que los traces)
k6 run --out opentelemetry --env WS_URL="$WS_URL" tests/load/ws-message-flood.ts
```

> CryptoDuels: no hay ningún `--out influxdb`/`experimental-prometheus-rw` en `.github/workflows/performance.yml` ni en `tests/load/`, así que la deprecación no rompe nada hoy. La regla para el futuro: cualquier dashboard de carga se construye sobre `--out opentelemetry`, nunca sobre remote-write.

**Fixes que tocan directo los scripts WS del repo**:
- #6379 — crear una conexión en el **init context** ahora es error explícito. Los tres scripts WS del repo llaman a `ws.connect(...)` dentro de la función del escenario (a nivel de módulo, el run falla en 2.4.0).
- #6575 — race entre inicialización del transporte HTTP y el uso de la config TLS del mismo VU por WebSocket/gRPC. Importa en `api-healthcheck.ts` + scenarios WS en el mismo run.
- #6406 — unhandled promise rejections ahora son script exceptions (abort reason `script-error`). Un `await` de socket sin catch ya no se traga silenciosamente.
- #6614 — promesa pendiente al quedarse el event loop sin trabajo = error de script.

### k6 v2.3.0 — Nuevas features (2026-09-21)

No breaking changes. **Directamente aplicable a CryptoDuels** — los escenarios del repo (matchmaking, message flood, reconnect) usan `scenarios` nombrados y WebSocket.

**`--scenario` flag** — ejecutar solo las partes seleccionadas del test sin editar el script. [PR #6360](https://github.com/grafana/k6/pull/6360)

```bash
# Ejecutar SOLO el escenario matchmaking sin editar el script (script real del repo)
k6 run --scenario matchmaking tests/load/ws-matchmaking.ts

# Smoke del healthcheck (segundo script versionado)
k6 run --scenario healthcheck tests/load/api-healthcheck.ts
```

> CryptoDuels: los scripts versionados (`api-healthcheck.ts`, `ws-matchmaking.ts`, `ws-message-flood.ts`, `ws-reconnect-storm.ts`) definen sus propios bloques `scenarios` nombrados (`healthcheck`, `matchmaking`, `flood`, `reconnect`). `--scenario` permite correr solo ese escenario desde CI sin split de scripts ni env var hacks, y funciona con `k6 cloud run` y `k6 archive` (archivos retienen la configuración seleccionada). `ws-concurrent` sigue siendo el único nombre del set objetivo sin script.

**`--once` flag** — reutilizar scripts de load testing para smoke/functional testing. [PR #6338](https://github.com/grafana/k6/pull/6338)

```bash
# Ejecutar el escenario matchmaking exactamente UNA vez (CI smoke test)
k6 run --once tests/load/ws-matchmaking.ts

# Combinado con --scenario
k6 run --scenario matchmaking --once tests/load/ws-matchmaking.ts
```

> CryptoDuels: `--once` transforma el escenario en `shared-iterations` con 1 VU y 1 iteración, **preservando toda la config del escenario** (función, opciones de browser, tags). El patrón antiguo `--vus 1 --iterations 1` reemplazaba el escenario con default, rompiendo browser tests. `--once` es el recommended way para smoke tests.

**Async `group()` experimental** — mantiene métricas en el grupo correcto a través de `await`. [PR #6340](https://github.com/grafana/k6/pull/6340)

```javascript
import { check, group } from 'k6'
import { WebSocket } from 'k6/websockets'

export default async function () {
  await group('ws flow', async () => {
    const socket = new WebSocket('wss://worker/ws', [], { headers: { Authorization: `Bearer ${token}` } })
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

### k6 v2.0.0 — Ya migrado (contexto histórico)

v2.0.0 **ya salió**; el repo corre 2.4.0, así que la migración está hecha y no hay nada que esperar. Lo que cambió en esa major: import path `go.k6.io/k6/v2` (solo extensiones), HTTP API sin arranque por defecto (`--address` si se usaba), easyjson → `encoding/json` estándar, executor `externally-controlled` eliminado. Scripts JS/TS, thresholds y scenarios de usuario: sin cambios.

> CryptoDuels: las cuatro scripts de `tests/load/` son válidas tal cual bajo 2.x. Lo siguiente que romperá es **k6 v3**, y lo único anunciado son los outputs `influxdb`/`experimental-prometheus-rw` ([#6665](https://github.com/grafana/k6/pull/6665)). El issue histórico de breaking changes es github.com/grafana/k6/issues/5062.

### k6 v1.8.x — Patch Critico (branch v1.x, actual 1.8.3)

Patch de mantenimiento en branche v1.x. **CRITICO para CI** — si usas `k6 cloud run --local-execution` con secret-source personalizado:

**Cloud secret source revert** (#6274) — **BUG FIX CRITICO**

> k6 1.8.0 habilitó el Grafana Cloud secret source por defecto en `k6 cloud run --local-execution`, lo que rompió scripts que configuran su propio secret-source (`no secret source with name "default" is configured`). **v1.8.1 revierte esto**, restaurando el comportamiento v1.7.
>
> **CryptoDuels**: si usas `k6 cloud run --local-execution` con secret-source personalizado en la rama v1.x, **DEBES usar k6 ≥ 1.8.1**; la última de esa rama es **1.8.3** (2026-11-13, seguridad `x/net` + `klauspost/compress`, fix de panic en `click()` de browser). k6 2.x no tiene este bug (era v1.x-only). Este repo no pinea versión en `setup-k6-action`, así que instala stable 2.x y no le afecta.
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

Plantillas de la skill → `references/k6-test-examples.md`. **Solo cuatro existen en el repo** (`tests/load/`), el resto son plantillas a copiar:

| Script | Proposito | VUs | Threshold clave | ¿En repo? |
|--------|-----------|-----|-----------------|-----------|
| `api-healthcheck.ts` | Probe HTTP sostenido | 10 (30s) | p95 < 500ms, `http_req_failed` < 1% | ✅ |
| `ws-matchmaking.ts` | `queue:join` → pair time | 5 (30s) | join p95 < 500ms, checks > 0.99 | ✅ |
| `ws-message-flood.ts` | round-trip `ping` bajo concurrencia | 50 (30s) | rt p95 < 500ms, rate_limited count==0 | ✅ |
| `ws-reconnect-storm.ts` | Conexión/reconexión en bucle | `RECONNECT_VUS` | handshake p95 < 500ms, checks > 0.95 | ✅ |
| `api-average.ts` | Carga sostenida normal | 50 (2min) | p95 < 500ms, p99 < 1s, errors < 1% | ❌ |
| `api-spike.ts` | Pico repentino 10x | 100 (30s) | p95 < 2s, errors < 5% | ❌ |
| `api-breakpoint.ts` | Encontrar limite | 50→200 ramp | p99 < 1s, `abortOnFail: true` | ❌ |
| `ws-concurrent.ts` | WS connect + heartbeat × N | 100/500/1000 | connect p95 < 500ms | ❌ (hueco real) |

Patrón de los scripts del repo: un escenario nombrado (`healthcheck`, `matchmaking`, `flood`, `reconnect`) con una función con nombre exportada (no `default`), `Trend` propios por métrica de dominio, y tags `test_type:load,endpoint:<nombre>` en cada threshold. `sleep()` solo en HTTP; los WS mantienen la conexión viva.

```bash
# HTTP local
k6 run --env BASE_URL=http://localhost:3000 tests/load/api-healthcheck.ts
k6 run --env BASE_URL=http://localhost:3000 --out json=results.json tests/load/api-healthcheck.ts

# WS contra worker (staging Railway) — requiere Origin de la allowlist o el upgrade se rechaza
k6 run --env WS_URL=wss://worker-staging.cryptoduels.com/ws --env ORIGIN=https://cryptoduels.gg \
  tests/load/ws-message-flood.ts

# Un solo escenario, sin editar el script (k6 >= 2.3)
k6 run --scenario reconnect --env WS_URL=wss://worker-staging.cryptoduels.com/ws \
  --env ORIGIN=https://cryptoduels.gg tests/load/ws-reconnect-storm.ts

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

Los 4 escenarios críticos contra staging Railway. **Estado real de `tests/load/`** (verificado 2026-11-18):

| Escenario | Archivo | Qué mide | Threshold real en el script |
|-----------|---------|----------|------------------------------|
| Message Flood (N conns × 1 msg/s) | `ws-message-flood.ts` ✅ | round-trip `ping`/`pong` bajo concurrencia | `ws_message_flood_rt_latency p95 < P95_MS`, `checks rate > 0.95`, `ws_message_flood_rate_limited count==0` |
| Reconnect Storm | `ws-reconnect-storm.ts` ✅ | handshake tras corte, rate de conexión | `ws_reconnect_handshake_latency p95 < P95_MS`, `checks rate > CONNECT_RATE` |
| Matchmaking Queue | `ws-matchmaking.ts` ✅ | `queue:join` → primer mensaje del server | `ws_matchmaking_join_latency p95 < P95_MS`, `checks{endpoint:matchmaking} rate > 0.99` |
| WS Concurrent (100/500/1000 VUs) | — ❌ no versionado | connection time, heartbeat latency | — |

> Dos lecciones ya escritas en esos scripts, no repetirlas mal:
> 1. **`http_req_duration` no mide el queue ni el round-trip WS** — el módulo `k6/ws` no registra mensajes como HTTP. De ahí los `Trend` propios (`ws_matchmaking_join_latency`, `ws_message_flood_rt_latency`).
> 2. **El flood va a 1 msg/s por conexión, no a 50.** El rate limiter del worker (`apps/worker/src/ws/rate-limiter.ts`: bucket `_default` capacidad 10 / refill 5/s, y límite global 60 msg/min por conexión, 3 violaciones cierran el socket) convierte un flood agresivo en un test del limiter que pasa en verde. La carga se genera por concurrencia.

> `ws-message-flood.ts` solo manda `ping` a propósito: `queue:join` deja ghost players en la cola de staging y `duel:cancel` cancelaría duelos reales.

### Lo que NO se load-testea en la app

**Deposit / Withdraw on-chain**: el bottleneck es externo (RPC Alchemy/Chainstack, gas limit de Ronin). La app solo encola la operación en el worker. Testear el encolado sí (POST /api/withdraw latencia), pero NO simular el flujo on-chain completo bajo carga — gastaría gas real y no mide nada de la app.

### CI smoke test con `--once` — ya en uso, así es como está montado

> A diferencia de lo que decía esta skill antes de 2026-11-18, **sí hay workflow**: `.github/workflows/performance.yml`. Dos jobs, ninguno necesita infra propia.

**Job `validate` (cada PR que toque `tests/load/**` o `apps/worker/**`)** — `k6 inspect` sobre cada script: parsea el JS, valida la estructura de exports e imprime el árbol de scenarios/thresholds. Cero red, cero secretos, ~segundos.

```bash
k6 inspect tests/load/ws-matchmaking.ts   # lo que corre el job, por cada *.ts
```

**Job `smoke` (cron `0 4 */4 * *` + dispatch)** — `k6 run --once` contra un worker vivo. `--once` convierte el escenario en 1 VU × 1 iteración **preservando la config del escenario**; `--vus/--iterations` la reemplazan por default y el script muere con `executor default: function 'default' not found in exports` (los scripts del repo exportan funciones con nombre, no `default`).

```bash
# HTTP: contra la variable PERF_BASE_URL (URL pública, probe read-only)
k6 run --once --env BASE_URL="$PERF_BASE_URL" --env HEALTH_PATH=/healthz tests/load/api-healthcheck.ts

# WS: contra el secret PERF_WS_URL, con Origin de la allowlist (CSWSH)
k6 run --once --env WS_URL="$PERF_WS_URL" --env ORIGIN="$PERF_ORIGIN" tests/load/ws-message-flood.ts
k6 run --once --env WS_URL="$PERF_WS_URL" --env ORIGIN="$PERF_ORIGIN" tests/load/ws-reconnect-storm.ts
```

**Por qué `ws-matchmaking.ts` NO está en el smoke programado**: `queue:join` mete jugadores reales en una cola real; contra un endpoint vivo deja ghost players, así que ese script se queda manual hasta que exista staging. El loop del workflow lista los dos scripts a mano justo por eso — un glob `ws-*.ts` lo re-incluiría en silencio.

**Knobs de los scripts** (todos por `__ENV`, ningún default apunta a producción): `WS_URL` (`ws://localhost:3000/ws`), `BASE_URL` (`http://localhost:3000`), `HEALTH_PATH` (`/api/healthcheck` en web, `/healthz` en el health server del worker), `ORIGIN` (vacío → sin header, el worker rechaza el upgrade por CSWSH), `P95_MS` (500), `CHECK_RATE` (0.95), `CONNECT_RATE` (0.95), `FLOOD_VUS` (50), `FLOOD_MESSAGES` (1), `FLOOD_DURATION` (30s), `RECONNECT_VUS` (20), `RECONNECT_DURATION` (30s).

### k6 Cloud free tier (500 VUh)

Grafana Cloud k6 ofrece 500 Virtual User Hours gratuitos — suficiente para smoke tests desde CI sin infraestructura propia. Para tests completos (1000 VUs × 30 min = 500 VUh), usar k6 OSS local o k6 Operator en Kubernetes.

### Nota: k6 v1.8.1 — Cloud Secret Source Revert

Si tu pipeline CI usa `k6 cloud run --local-execution` con secret-source personalizado y la versión de k6 es la v1.8.0, **fallará** con `no secret source with name "default" is configured`. El fix llegó en v1.8.1; la rama v1.x va por 1.8.3. `setup-k6-action@v1` instala la stable 2.x (hoy 2.4.0), que no tiene el bug (era v1.x-only), pero CI que bindea k6 1.x directamente necesita ≥ 1.8.3.

## Capa 2: Lighthouse CI (lhci 0.16.1, Lighthouse 13.6.0) — Core Web Vitals

> **Nota web-vitals v6**: La librería `web-vitals` (para instrumentación en runtime) está en 6.2.3 con soporte para Soft Navigation metrics (CrUX v2). Lighthouse CLI es herramienta separada y trae sus propias mediciones LCP/INP/CLS. No confundir: `web-vitals` 6.x → instrumentación frontend; `lighthouse` → CLI de auditoría dentro de `@lhci/cli`.
>
> **lhci 0.16.x cambió el motor**: desde 0.16.0 (2026-11-02) `@lhci/cli` empaqueta **Lighthouse 13.6.0** (antes 12.6.1) y exige **Node.js 22 mínimo** (imagen Docker `node:22-bookworm-slim`). El repo corre Node 24, así que el mínimo se cumple; el motivo que esta skill daba para quedarse en 0.15.1 («Lighthouse 13 sin peer LHCI») ya no existe. 0.16.1 (2026-11-11) arregla fragmentos `#hash` de URL en upload/assert. [releases](https://github.com/GoogleChrome/lighthouse-ci/releases) · [v0.16.0](https://github.com/GoogleChrome/lighthouse-ci/releases/tag/v0.16.0)
>
> **Ni `lighthouse` ni `@lhci/cli` están instalados en `apps/web`** (verificado 2026-11-18): `apps/web/lighthouserc.cjs` existe pero ningún workflow lo ejecuta. Instalarlo es una decisión pendiente, no un hecho.

### Setup

```bash
pnpm add -D --filter web @lhci/cli@0.16.1
```

> PWA category removida en Lighthouse 12 (mayo 2024) — no añadirla a `assertions` (rompe el collect en 13.x también). LHCI v0.15.0 en adelante: wizard default branch `main`, `--viewerOrigin` configurable.

### Configuracion

**Objetivo** (lo que esta skill exige). El archivo real del repo diverge: ver el bloque siguiente.

```javascript
// apps/web/lighthouserc.cjs — landing + lobby de CryptoDuels
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter web start',  // NUNCA 'pnpm dev' (sin minificar, no representa producción)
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

**Drift conocido del archivo real** (`apps/web/lighthouserc.cjs`): arranca `pnpm dev` en vez de `build && start`, y solo asserta `categories:*` — sin `largest-contentful-paint` ni `cumulative-layout-shift`, así que un LCP de 4s pasa en verde siempre que el score global quede ≥ 0.8. Medir un dev server y llamarlo Core Web Vitals es el anti-patrón que esta misma skill lista. `references/rules.yaml` marca ambas cosas.

### Ejecutar

pnpm exclusivo — `npx` ignora `pnpm-workspace.yaml` y está fuera de las reglas del repo.

```bash
# Build + run (pnpm dlx, nunca npx)
pnpm --filter web build && pnpm dlx @lhci/cli@0.16.1 autorun

# Solo collect (sin asserts)
pnpm dlx @lhci/cli@0.16.1 collect

# Solo assert (contra resultados previos)
pnpm dlx @lhci/cli@0.16.1 assert

# Viewer origin configurable (v0.15.0+)
pnpm dlx @lhci/cli@0.16.1 autorun --config=apps/web/lighthouserc.cjs --viewerOrigin=https://lighthouse.example.com
```

## Material de referencia

El contenido de profundidad de este documento vive en [`references/capa-3-bundle-analysis.md`](references/capa-3-bundle-analysis.md): Capa 3: Bundle Analysis, Capa 4: Playwright — Web Vitals en E2E, CI Integration (GitHub Actions), Anti-Patrones, Mapa de Contenido, Related Skills.
