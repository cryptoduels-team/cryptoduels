---
name: monitoring-observability
description: Monitoring y observabilidad para Next.js en produccion con Sentry, Vercel Analytics, Speed Insights, y alertas. Use when setting up error tracking, performance monitoring, Core Web Vitals, alerting, production dashboards, or log aggregation. Triggers on Sentry, error-tracking, monitoring, observability, Core-Web-Vitals, alerting, performance-dashboard, tracing, Speed-Insights, production-health.
verified: 2026-03-18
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

> **Versiones actuales (2026-03-18):** `@sentry/nextjs` ^10.43.0 (OTel v2), `@vercel/analytics` v2.0.0, `@vercel/speed-insights` v2.0.0. Speed Insights y Analytics v2 usan **resilient intake** (endpoints dinamicos, mejor cobertura). Licencia cambiada de Apache-2.0 a MIT.

## Los 3 Pilares de Observabilidad

Las metricas te dicen **QUE** esta pasando. Para entender **POR QUE**, necesitas los 3 pilares:

### 1. Logs — Que paso

Registros textuales de lo que hace tu app. Lo critico: **logs estructurados** (JSON con campos fijos) en vez de texto libre.

```typescript
// MAL: texto libre (inutil a escala)
console.log("error en algo")

// BIEN: log estructurado (buscable, filtrable, correlacionable)
logger.fail({
  action: 'contract.create',
  requestId: 'req-abc-123',
  userId: 'usr-456',
  duration: 234,
  error: 'VALIDATION_FAILED',
})
```

Un log estructurado se puede buscar, filtrar, agregar y correlacionar automaticamente. Texto libre no sirve cuando tenes 10.000 logs por minuto.

> Ver skill `logging-best-practices` para canonical log lines y wide events.

### 2. Metricas — Tendencias y alertas

Numeros agregados: latencia p99, tasa de errores, RPM, uso de CPU. A diferencia de los logs (eventos individuales), las metricas son **agregaciones** que muestran tendencias.

```
"La latencia p99 subio de 200ms a 800ms en 5 minutos"
→ Eso es una metrica disparando una alerta
```

| Metrica | Que mide | Herramienta |
|---|---|---|
| Latencia p95/p99 | Tiempo de respuesta (casos lentos) | Sentry Performance |
| Error rate | % requests con error | Sentry |
| RPM | Requests por minuto | Vercel Analytics |
| Core Web Vitals | LCP, INP, CLS | Vercel Speed Insights |

### 3. Traces — El camino completo

El recorrido de una request a traves del sistema: click → proxy → API route → service → DB queries → API externa → response. Un trace muestra **donde se gasto el tiempo y donde fallo**.

```
[Trace: req-abc-123]
├── proxy.ts           2ms
├── GET /api/duels     245ms
│   ├── verifySession      15ms
│   ├── DuelService        220ms
│   │   ├── vault.getDuel    180ms  ← cuello de botella (RPC call)
│   │   └── transformer      40ms
│   └── successResponse      10ms
```

### OpenTelemetry — El Estandar

OpenTelemetry (OTel) es el estandar abierto para instrumentar logs, metricas y traces. Lo soportan Sentry, Datadog, Grafana, New Relic y Vercel. Si instrumentas con OTel, podes cambiar de proveedor sin cambiar codigo.

### En CryptoDuels

| Pilar | Herramienta | Estado |
|---|---|---|
| Logs | Logger estructurado con requestId | Implementado |
| Metricas | Vercel Speed Insights + Analytics | Setup basico |
| Traces | Sentry Performance (tracesSampleRate) | Pendiente config |

---

## SLI / SLO / SLA

Framework para formalizar la salud del servicio:

| Concepto | Que es | Quien lo define | Consecuencia de no cumplir |
|---|---|---|---|
| **SLI** (Service Level Indicator) | La medicion concreta | Ingenieria | Visibilidad del problema |
| **SLO** (Service Level Objective) | El objetivo interno | Ingenieria + Producto | Se dedica tiempo a mejorar infra |
| **SLA** (Service Level Agreement) | Compromiso contractual | Negocio + Legal | Creditos, penalidades, perdida de confianza |

**El SLI mide, el SLO aspira, el SLA compromete.**

### SLIs Recomendados para CryptoDuels

| SLI | Medicion | SLO Sugerido |
|---|---|---|
| **Disponibilidad** | % requests exitosas (no 5xx) | 99.9% mensual (~43 min downtime/mes) |
| **Latencia API** | % requests con p99 < 500ms | 99% de requests |
| **Latencia paginas** | LCP < 2.5s | 90% de pageviews |
| **Tasa de errores** | % requests 5xx | < 0.1% |

### Cuando Definir Cada Uno

```
Dia 1 (MVP) → Nada formal. Monitorea lo basico con Sentry + Vercel
Primeros clientes → Define SLIs. Empieza a medir
Clientes que pagan → Define SLOs internos. Te dicen cuando algo va mal
Enterprise / contratos grandes → Define SLAs. Compromiso contractual con penalidades
```

> No necesitas SLAs dia 1. Pero SLOs internos si — te dicen cuando algo va mal antes de que el cliente se queje.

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

## Checklist de Produccion (Observabilidad)

- [ ] Sentry configurado (ver skill `sentry`)
- [ ] SpeedInsights + Analytics en root layout
- [ ] `/api/health` endpoint con verificacion BD
- [ ] Alertas configuradas en Sentry (error spike, new issue, cron failure)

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
