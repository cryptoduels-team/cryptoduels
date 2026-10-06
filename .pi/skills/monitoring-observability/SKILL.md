---
name: monitoring-observability
description: Monitoring y observabilidad para Next.js en produccion con Vercel Analytics, Speed Insights, logs estructurados, alertas, accounting invariant monitoring, y game analytics. Use when setting up performance monitoring, Core Web Vitals, alerting, production dashboards, log aggregation, fund safety checks, or game event analytics. Triggers on error-tracking, monitoring, observability, Core-Web-Vitals, alerting, performance-dashboard, tracing, Speed-Insights, production-health, invariant, accounting, game-analytics, win-rate, sybil, anomaly-detection.
trigger: "cuando configures monitoring, observabilidad, alertas, o dashboards de produccion"
scope: shared
verified: 2026-10-06
auto_invoke:
  - "implementar monitoring produccion"
  - "crear alertas/dashboards"
  - "integrar Vercel Analytics/Speed Insights"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/alerting-strategy.md` — alerting thresholds, severity tiers (P0-P3), on-call rules
> - `references/custom-performance-metrics.md` — frontend custom timings (VRF wait, WS latency, LoAF, sendBeacon)
> - `references/opentelemetry-nextjs.md` — OTel setup (Next.js instrumentation hook + worker), semconv 1.43 ATTR_* naming, trace-connected logging, Node event-loop metrics
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Monitoring & Observability

## Contexto CryptoDuels

Stack de observabilidad para el proyecto en Vercel + Railway:

| Capa | Herramienta | Coste |
|------|-------------|-------|
| Web Vitals | **Vercel Speed Insights** | Incluido |
| Analytics | **Vercel Analytics** | Incluido |
| Logs | **Vercel Logs / Railway stdout** + logger estructurado (Pino) | Incluido |
| Uptime | **Vercel Checks** o BetterUptime free | Gratis |
| Tracing cross-service | **OpenTelemetry** (`@vercel/otel` 2.1.3 (latest, no instalado aun en el repo)) → backend OTLP | Gratis |

No usamos Datadog/Grafana/Prometheus para MVP. Vercel + OTel + logs estructurados cubren el 95%.

> **Decision de stack (2026-09-20)**: NO usamos Sentry (ni esta previsto a corto plazo). Error tracking se resuelve con logs estructurados (wide events), alertas sobre metricas, y Vercel/Railway. No añadir dependencias de error tracking sin decision del director.

## Wide Events (Canonical Log Lines) — Patron Principal

> **Observability 2.0**: los 3 pilares (logs/metrics/traces) son *como almacenas* datos. Los wide events son *como los emites*. Un wide event = un log por request/accion con TODOS los atributos relevantes en una sola fila. A partir de esa fila, puedes derivar metricas y traces.

Patron originado en Stripe/Honeycomb: al terminar cada request o accion significativa, emitir **un solo evento** con business context + execution context + correlation IDs. Ejemplo para `duel.resolved`: `{ action, trace_id, requestId, duelId, gameType, tierId, winner, prizeAmount, resolutionMs, vrfRequestId, operatorNonce, retries }` — todo en una fila, sin logs separados.

Anti-patron: logs separados sin correlacion (`logger.info('VRF received')`, luego `logger.info('winner set')` — sin trace_id ni duelId comun). Ver `logging-best-practices` para formato y convenciones completas.

## Log Structure Best Practices

Patrones que aplican a CryptoDuels (complementan el patron wide events):

- **Event names**: `domain.action` en snake_case — ej. `duel.resolved`, `auth.login`, `deposit.completed`
- **Attribute keys**: dot-notation scoped — ej. `duel.result`, `duel.winner_address`, `player.tier`
- **Primitivos solo**: strings, numbers, booleans, arrays de primitivos. NUNCA objetos anidados
- **Inline attributes**: no spreads ni helper-returned attributes — cada log self-contained
- **Low-cardinality result**: `succeeded`, `failed`, `retried`, `canceled` para aggregation/alerting
- **Units en numericos**: `entry_cents`, `prize_cents`, `latency_ms` (nunca sin unidad)
- **No timing en logs**: timing va en spans (tracing), no en logs. Logs son trace-connected con spans

## Los 3 Pilares de Observabilidad

**Logs** (que paso), **Metricas** (tendencias), **Traces** (el camino completo de una request). Para entender el **por que**, necesitas los 3.

- **Logs**: Wide events estructurados (ver patron arriba + skill `logging-best-practices`). NEVER `console.log("error en algo")`.
- **Metricas**: Agregaciones — latencia p99, error rate, RPM. RED method para servicios (Rate/Errors/Duration), USE para infraestructura (Utilization/Saturation/Errors).
- **Traces**: Request path con tiempos. OTel para cross-service.
- **OTel**: Estandar abierto — instrumentar con OpenTelemetry permite cambiar proveedor sin cambiar codigo.

| Pilar | Herramienta | Estado |
|---|---|---|
| Logs | Wide events Pino JSON → Railway/Vercel stdout | Implementado |
| Metricas | Vercel Speed Insights + Analytics | Setup basico |
| Traces | OTel cross-service | Pendiente config (ver `references/opentelemetry-nextjs.md`) |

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
  ├─ Performance (TTFB, LCP, FCP, CLS, INP) → Vercel Speed Insights
  ├─ Trafico y pageviews → Vercel Analytics
  ├─ Trace cross-service (web → worker → Ronin) → OpenTelemetry (`@vercel/otel`)
  ├─ Custom timings (VRF wait, WS latency) → Performance API + metricas custom
  ├─ Errores y salud → logs estructurados (wide events) + alertas sobre metricas
  ├─ Logs de API/services → Vercel Logs / Railway stdout (ya usamos logger estructurado)
  └─ Uptime / health check → Vercel Checks o cron /api/health
```

> **OTel cross-service**: cuando se necesite seguir un duelo desde el click del usuario en web hasta el callback VRF del worker, ver `references/opentelemetry-nextjs.md`. Vercel Speed Insights cubre Web Vitals, pero **no hay traces end-to-end** sin OTel.

## Vercel Speed Insights — Core Web Vitals

> **v2.0.0** (2026-03): Resilient intake — endpoints dinamicos en vez de path predecible. Mejor cobertura de datos. Solo actualizar paquete y deploy, sin cambios de config. Licencia: MIT.
>
> > ⚠️ **FID deprecation (2026-11-01)**: Vercel Speed Insights deprecates First Input Delay on November 1st, 2026. ([Vercel Changelog](https://vercel.com/changelog)). CryptoDuels ya usa **INP** como metrica interactiva — no requiere cambios en el setup. Solo asegurarse de que dashboards internos (si los hay) migren cualquier referencia a FID a INP antes del 2026-11-01.

### Setup

```bash
pnpm --filter web add @vercel/speed-insights@latest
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

> **v2.0.1** (latest stable, 2026-09-29): parche sobre v2.0.0 (resilient intake, sin cookies, datos anonimizados, licencia MIT). Fuente: https://registry.npmjs.org/@vercel/analytics/latest. `apps/web` fija `^2.0.1`. Las 2.1.x/2.3.x publicadas en npm son SOLO canary — no usarlas en producción. La mayoria de releases v2.x posteriores son canary: no prometer features 2.1+ en esta skill.
>
> > ⚠️ **Edge Requests → CDN Requests rename**: Vercel renombra "Edge Requests" a "CDN Requests" en el dashboard y APIs. ([Vercel Changelog 2026-09-30](https://vercel.com/changelog)). Cualquier dashboard o script que referencia "Edge Requests" debe actualizarse al nuevo nombre. Si hay graficos/alertas custom en Vercel dashboards, verificar y renombrar.

```bash
pnpm --filter web add @vercel/analytics@latest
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

## Alertas

> Ver `references/alerting-strategy.md` para la estrategia completa (P0-P3, canales, anti-fatigue). Las alertas se configuran sobre metricas (Vercel monitors, uptime checks) y sobre logs estructurados — no dependen de ningun proveedor de error tracking.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/accounting-invariant-monitoring.md`](references/accounting-invariant-monitoring.md): Accounting Invariant Monitoring, Game Analytics Events, Frontend Performance Metrics, OpenTelemetry (cross-service tracing), Checklist de Produccion (Observabilidad), Mapa de Contenido, Related Skills.
