---
name: monitoring-observability
description: Monitoring y observabilidad para Next.js en produccion con Sentry, Vercel Analytics, Speed Insights, alertas, accounting invariant monitoring, y game analytics. Use when setting up error tracking, performance monitoring, Core Web Vitals, alerting, production dashboards, log aggregation, fund safety checks, or game event analytics. Triggers on Sentry, error-tracking, monitoring, observability, Core-Web-Vitals, alerting, performance-dashboard, tracing, Speed-Insights, production-health, invariant, accounting, game-analytics, win-rate, sybil, anomaly-detection.
trigger: "cuando configures monitoring, observabilidad, alertas, o dashboards de produccion"
scope: shared
auto_invoke:
  - "configurar error tracking"
  - "implementar monitoring produccion"
  - "crear alertas/dashboards"
  - "integrar Vercel Analytics/Speed Insights"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/alerting-strategy.md` — load only when configuring alerting thresholds or pagerduty/on-call rules
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Monitoring & Observability

## Contexto CryptoDuels

Stack de observabilidad recomendado para SaaS B2B en Vercel:

| Capa | Herramienta | Coste |
|------|-------------|-------|
| Error tracking | **Sentry** ^10.43.0 (free tier: 5K errors/mes) | Gratis → $26/mes |
| Web Vitals | **Vercel Speed Insights** (incluido en Pro) | Incluido |
| Analytics | **Vercel Analytics** (incluido en Pro) | Incluido |
| Logs | **Vercel Logs** + logger estructurado existente | Incluido |
| Uptime | **Vercel Checks** o BetterUptime free | Gratis |

No necesitamos Datadog/Grafana/Prometheus para MVP. Sentry + Vercel cubren el 95%.

> **Versiones actuales (2026-04-02):** `@sentry/nextjs` ^10.47.0 (OTel v2, FID removido→INP, tunnelRoute ad-blocker bypass, Turbopack component annotation), `@vercel/analytics` v2.0.0, `@vercel/speed-insights` v2.0.0. Speed Insights y Analytics v2 usan **resilient intake** (endpoints dinamicos, mejor cobertura). Licencia cambiada de Apache-2.0 a MIT.

## Los 3 Pilares de Observabilidad

**Logs** (que paso), **Metricas** (tendencias), **Traces** (el camino completo de una request). Para entender el **por que**, necesitas los 3.

- **Logs**: Structured JSON (ver skill `logging-best-practices`). NEVER `console.log("error en algo")`.
- **Metricas**: Agregaciones — latencia p99, error rate, RPM. Sentry Performance + Vercel Speed Insights.
- **Traces**: Request path con tiempos. Sentry Performance con `tracesSampleRate`.
- **OTel**: Estandar abierto — instrumentar con OpenTelemetry permite cambiar proveedor sin cambiar codigo.

| Pilar | Herramienta | Estado |
|---|---|---|
| Logs | Logger estructurado con requestId | Implementado |
| Metricas | Vercel Speed Insights + Analytics | Setup basico |
| Traces | Sentry Performance (tracesSampleRate) | Pendiente config |

---

## SLI / SLO / SLA

**SLI** mide (la metrica concreta), **SLO** aspira (objetivo interno), **SLA** compromete (contractual). No necesitas SLAs dia 1 — empieza con SLIs y SLOs internos. Ver skill `observability-sli-slo` para framework detallado.

| SLI | SLO Sugerido |
|---|---|
| Disponibilidad (% no 5xx) | 99.9% mensual |
| Latencia API p99 | < 500ms |
| LCP | < 2.5s en 90% de pageviews |
| Error rate | < 0.1% |

---

## Arbol de Decision

```
¿Que necesitas monitorear?
  ├─ Errores JS (client + server) → Sentry
  ├─ Performance (TTFB, LCP, FCP, CLS, INP) → Vercel Speed Insights
  ├─ Trafico y pageviews → Vercel Analytics
  ├─ Logs de API/services → Vercel Logs (ya usamos logger estructurado)
  └─ Uptime / health check → Vercel Checks o cron /api/health
```

## Sentry

> **Skill dedicada**: ver skill `sentry` para setup completo, configuracion, error tracking, Sentry.logger, crons, Session Replay GDPR, span metrics, y AI monitoring.

Resumen rapido (^10.43.0, OTel v2):
- `npx @sentry/wizard@latest -i nextjs` — genera 5 archivos (incluye `instrumentation-client.ts`)
- `tunnelRoute: '/monitoring'` — evita ad-blockers
- `tracesSampleRate: 0.1` en produccion
- `maskAllText: true` + `blockAllMedia: true` para GDPR
- `Sentry.captureException(error, { tags, extra })` para contexto
- `Sentry.logger.info('msg', { attrs })` para structured logging
- Turbopack: `thirdPartyErrorFilterIntegration` experimental con Next.js 16+ (`_experimental: { turbopackApplicationKey }`)
- `sourcemaps.filesToDeleteAfterUpload` ahora top-level option

## Vercel Speed Insights — Core Web Vitals

> **v2.0.0** (2026-03): Resilient intake — endpoints dinamicos en vez de path predecible. Mejor cobertura de datos. Solo actualizar paquete y deploy, sin cambios de config. Licencia: MIT.

### Setup

```bash
npm install @vercel/speed-insights@latest
```

```tsx
// src/app/layout.tsx
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  )
}
```

### Metricas rastreadas

| Metrica | Bueno | Necesita mejora | Malo |
|---------|-------|-----------------|------|
| **LCP** (Largest Contentful Paint) | < 2.5s | 2.5-4.0s | > 4.0s |
| **INP** (Interaction to Next Paint) | < 200ms | 200-500ms | > 500ms |
| **CLS** (Cumulative Layout Shift) | < 0.1 | 0.1-0.25 | > 0.25 |
| **FCP** (First Contentful Paint) | < 1.8s | 1.8-3.0s | > 3.0s |
| **TTFB** (Time to First Byte) | < 800ms | 800ms-1.8s | > 1.8s |

Dashboard: Vercel → proyecto → Speed Insights tab.

## Vercel Analytics — Trafico

> **v2.0.0** (2026-03): Resilient intake — misma mejora que Speed Insights. Sin cookies, datos anonimizados. Licencia: MIT.

```bash
npm install @vercel/analytics@latest
```

```tsx
// src/app/layout.tsx
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
```

Opciones v2:
- `beforeSend`: filtrar/modificar eventos antes de enviar (redactar datos sensibles)
- `sampleRate`: porcentaje de eventos enviados (default: 1.0 = 100%). Bajar para reducir costes

Eventos custom:

```typescript
import { track } from '@vercel/analytics'

// Trackear acciones de negocio
track('duel_created', { gameType: 'CoinFlip', tierId: 'tier-1' })
track('withdrawal_completed', { amount: '10.00', currency: 'USDC' })
```

> **Tip**: Vercel Agent puede instalar Analytics + Speed Insights automaticamente via PR (Public Beta).

## Health Check Endpoint

```typescript
// src/app/api/health/route.ts
export async function GET() {
  try {
    // Verificar conectividad con Ronin RPC
    const res = await fetch(process.env.RONIN_RPC_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
    })
    const data = await res.json()

    return Response.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
      blockNumber: data.result,
    })
  } catch {
    return Response.json(
      { status: 'unhealthy', timestamp: new Date().toISOString() },
      { status: 503 },
    )
  }
}
```

## Alertas Sentry

> Ver `references/alerting-strategy.md` para la estrategia completa (P0-P3, canales, anti-fatigue).
> Ver skill `sentry` para anti-patrones y checklist de produccion.

## Accounting Invariant Monitoring

The critical fund-safety invariant for CryptoDuels Vault:

```
sum(balances[all_players]) + sum(activeEscrows[all_duels]) == USDC.balanceOf(vaultAddress)
```

If this breaks, funds are either lost, stuck, or being drained. This is the **single most important health check** in the system.

### Why It Can Break

| Cause | Example |
|-------|---------|
| Bug in duel resolution | Winner credited but escrow not released |
| Reentrancy / double-spend | `withdraw()` called before state update |
| VRF late callback | Callback arrives after duel cancelled, credits winner twice |
| Operator bug | `createDuel` called with wrong escrow amount |
| Upgrade regression | UUPS upgrade changes storage layout |

### Verification Script (viem)

```typescript
// scripts/verify-invariant.ts — uses viem multicall + readContract
export async function checkInvariant(vault: `0x${string}`, usdc: `0x${string}`, players: `0x${string}`[]) {
  const client = createPublicClient({ chain: ronin, transport: http() })
  // 1. Sum player balances via multicall on vault.balances(addr)
  const results = await client.multicall({ contracts: players.map((addr) => ({
    address: vault, abi: VAULT_ABI, functionName: 'balances' as const, args: [addr],
  }))})
  const totalBalances = results.reduce((sum, b) => sum + (b.result as bigint ?? 0n), 0n)
  // 2. Sum active escrows: vault.getActiveDuelIds() → vault.duels(id).amount × 2
  const duelIds = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'getActiveDuelIds' })
  let totalEscrows = 0n
  for (const id of duelIds) {
    const duel = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: 'duels', args: [id] })
    totalEscrows += (duel[2] as bigint) * 2n
  }
  // 3. Compare: expected == USDC.balanceOf(vault)
  const usdcBalance = await client.readContract({ address: usdc, abi: ERC20_ABI, functionName: 'balanceOf', args: [vault] })
  const delta = usdcBalance - (totalBalances + totalEscrows)
  return { totalBalances, totalEscrows, usdcBalance, delta, ok: delta === 0n }
}
```

### Periodic Verification + Sentry Alert

Run every ~5 min (100 blocks on Ronin) via `setInterval` in the worker or Railway cron:

```typescript
async function invariantCheckLoop() {
  const result = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!result.ok) {
    Sentry.captureMessage('INVARIANT_VIOLATION', {
      level: 'fatal',
      tags: { component: 'vault', check: 'accounting-invariant' },
      extra: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, String(v)])),
    })
    logger.fatal({ action: 'invariant.violation', ...result })
  }
}
setInterval(invariantCheckLoop, 5 * 60 * 1000)
```

### Railway Health Check Integration

Expose the invariant status in the worker health endpoint so Railway restarts on persistent failure:

```typescript
// GET /health — extend existing endpoint
app.get('/health', async (req, res) => {
  const invariant = await checkInvariant(VAULT, USDC, knownPlayers)
  if (!invariant.ok) {
    return res.status(503).json({
      status: 'unhealthy',
      reason: 'INVARIANT_VIOLATION',
      delta: invariant.delta.toString(),
    })
  }
  res.json({ status: 'healthy', invariantDelta: '0' })
})
```

### Dashboard Metric

Track `vault.invariant.delta` as a time-series gauge. Any non-zero value triggers P0 alert. Recommended SLO: `delta == 0` at 100% of checks (no error budget — fund safety is binary).

---

## Game Analytics Events

### Event Definitions

| Event | When | Key Properties |
|-------|------|----------------|
| `game_selected` | Player clicks a game card | `gameType`, `source` (lobby/featured) |
| `queue_joined` | Player enters matchmaking | `gameType`, `tierId`, `entryAmount` |
| `queue_left` | Player leaves queue (timeout/cancel) | `gameType`, `tierId`, `waitDurationMs`, `reason` |
| `duel_created` | Operator creates on-chain duel | `duelId`, `gameType`, `tierId`, `entryAmount`, `player1`, `player2` |
| `duel_resolved` | VRF callback resolves duel | `duelId`, `gameType`, `tierId`, `winner`, `loser`, `prizeAmount`, `resolutionMs`, `vrfRequestId` |
| `verification_completed` | Player verifies result on-chain | `duelId`, `gameType`, `verified` (bool), `verificationMethod` |

### Implementation (Vercel Analytics + structured log)

```typescript
import { track } from '@vercel/analytics'

// Frontend — user-facing events
track('game_selected', { gameType: 'CoinFlip', source: 'lobby' })
track('queue_joined', { gameType: 'CoinFlip', tierId: 'tier-2', entryAmount: '5.00' })

// Backend — system events (structured log, forwarded to Sentry breadcrumbs)
logger.info({
  action: 'duel.resolved',
  duelId: '42',
  gameType: 'CoinFlip',
  tierId: 'tier-2',
  winner: '0xabc...',
  loser: '0xdef...',
  prizeAmount: '9.50',
  resolutionMs: 3200,
})
```

### Win Rate Anomaly Detection

Track per-address win rate to detect manipulation or collusion:

```typescript
interface PlayerStats {
  address: string
  wins: number
  losses: number
  winRate: number  // wins / (wins + losses)
}

function detectWinRateAnomaly(
  player: PlayerStats,
  globalStats: { meanWinRate: number; stdDev: number },
  sigmaThreshold = 3,
): boolean {
  if (player.wins + player.losses < 20) return false  // minimum sample size
  const zScore = (player.winRate - globalStats.meanWinRate) / globalStats.stdDev
  return Math.abs(zScore) > sigmaThreshold
}

// On anomaly detection:
if (detectWinRateAnomaly(player, globalStats)) {
  Sentry.captureMessage('WIN_RATE_ANOMALY', {
    level: 'warning',
    tags: { component: 'analytics', detection: 'win-rate' },
    extra: {
      address: player.address,
      winRate: player.winRate,
      totalDuels: player.wins + player.losses,
      zScore,
    },
  })
}
```

Expected win rate for fair VRF games is ~50%. Alert thresholds:
- **> 3 sigma** (win rate > ~65% over 20+ duels): `warning` — flag for review
- **> 4 sigma** (win rate > ~70% over 50+ duels): `error` — auto-restrict from matchmaking

### Sybil Detection Signals

Track patterns that suggest one person controlling multiple accounts:

| Signal | How to detect | Action |
|--------|---------------|--------|
| Same IP in same queue | Two addresses from same IP join same tier queue | Log + flag |
| Device fingerprint overlap | Same browser fingerprint across addresses | Log + flag |
| Coordinated queue timing | Addresses consistently queue within < 2s of each other | Statistical alert |
| One-sided duels | Same pair of addresses repeatedly, same winner | Block pair |

Implementation: maintain `Map<hashedIP, Set<address>>` in worker memory. On `queue_joined`, check if multiple addresses share the same hashed IP in the same tier queue. Log `sybil.signal` with `hashForPrivacy(ip)` — **never store raw IPs**. Discard map entries after session/TTL.

---

## Frontend Performance Metrics

Custom performance measurement for CryptoDuels-specific timings: VRF wait, WS latency, animation smoothness.

### Custom Marks, Measures, and Observer

```typescript
// Mark start/end of CryptoDuels-specific operations
performance.mark("vrf-request-sent");
// ... VRF callback received via WS ...
performance.mark("vrf-result-received");
performance.measure("vrf-wait-time", "vrf-request-sent", "vrf-result-received");

// WS round-trip: performance.mark("ws-send") → mark("ws-ack") → measure("ws-latency", ...)

// PerformanceObserver with buffered:true captures retroactively
const observer = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    if (entry.name === "vrf-wait-time") {
      Sentry.metrics.distribution("vrf_wait_ms", entry.duration, { unit: "millisecond" });
    }
    if (entry.name === "ws-latency") {
      Sentry.metrics.distribution("ws_latency_ms", entry.duration, { unit: "millisecond" });
    }
  }
});
observer.observe({ type: "measure", buffered: true });
```

### Long Animation Frames (LoAF) Detection

Frames >50ms cause jank during game animations. LoAF API (Chrome 123+, Edge 123+):

```typescript
if (PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame")) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration > 100) { // only report severe jank
        Sentry.metrics.distribution("loaf_duration_ms", entry.duration, {
          unit: "millisecond", tags: { page: window.location.pathname },
        });
      }
    }
  }).observe({ type: "long-animation-frame", buffered: true });
}
```

### Sending Metrics on Page Unload

`navigator.sendBeacon()` sends data without blocking navigation. Use `visibilitychange` (not `beforeunload` — unreliable on mobile). Payload limit ~64KB.

```typescript
const metricsBuffer: Array<{ name: string; value: number; timestamp: number }> = [];

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && metricsBuffer.length > 0) {
    navigator.sendBeacon("/api/metrics",
      new Blob([JSON.stringify(metricsBuffer)], { type: "application/json" }));
    metricsBuffer.length = 0;
  }
});
```

### Sentry Integration

Use `Sentry.metrics.distribution()` for custom performance data. Alert thresholds in Sentry dashboard:
- `vrf_wait_ms` p95 > 15s → P1 alert
- `ws_latency_ms` p95 > 500ms → P2 alert
- `loaf_duration_ms` count > 10/min → investigate animation perf

### What to Measure

| Metric | Expected range | Alert threshold |
|--------|---------------|-----------------|
| VRF wait (duel created → result WS msg) | 3-9s | p95 > 15s |
| WS latency (send → ACK) | 20-100ms | p95 > 500ms |
| Animation FPS (rAF loop) | 55-60 fps | < 30 fps sustained |
| LoAF (browser API, automatic) | < 50ms | > 100ms frames |

---

## Checklist de Produccion (Observabilidad)

- [ ] Sentry configurado (ver skill `sentry`)
- [ ] SpeedInsights + Analytics en root layout
- [ ] `/api/health` endpoint con verificacion BD
- [ ] Alertas configuradas en Sentry (error spike, new issue, cron failure)
- [ ] Accounting invariant check running every 5 min in worker
- [ ] `INVARIANT_VIOLATION` Sentry alert configured as P0/fatal
- [ ] Game analytics events emitting (game_selected, queue_joined, duel_resolved)
- [ ] Win rate anomaly detection active (3-sigma threshold, 20+ duel minimum)

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/alerting-strategy.md` | Estrategia de alertas por severidad y canal | Configurar alertas en Sentry |

## Related Skills

| Necesidad | Skill |
|---|---|
| Logs estructurados (canonical log lines, wide events) | `logging-best-practices` |
| Performance testing (k6, Lighthouse CI) | `performance-load-testing` |
| Core Web Vitals — diagnóstico profundo | `core-web-vitals` |
| Deploy seguro con rollback | `deployment-strategies` |
| SLI/SLO framework detallado | `observability-sli-slo` |
| Error handling y fail-fast patterns | `error-handling-patterns` |
| Autenticación SIWE — errores de sesión a monitorear | `siwe-authentication` |
| Operator wallet — monitorear nonce queue y txs | `operator-wallet-management` |
| On-chain events — monitorear VRF callbacks | `on-chain-event-listener` |
