---
name: monitoring-observability
description: Monitoring y observabilidad para Next.js en produccion con Vercel Analytics, Speed Insights, logs estructurados, alertas, accounting invariant monitoring, y game analytics. Use when setting up performance monitoring, Core Web Vitals, alerting, production dashboards, log aggregation, fund safety checks, or game event analytics. Triggers on error-tracking, monitoring, observability, Core-Web-Vitals, alerting, performance-dashboard, tracing, Speed-Insights, production-health, invariant, accounting, game-analytics, win-rate, sybil, anomaly-detection.
trigger: "cuando configures monitoring, observabilidad, alertas, o dashboards de produccion"
scope: shared
verified: 2026-12-01
auto_invoke:
  - "implementar monitoring produccion"
  - "crear alertas/dashboards"
  - "integrar Vercel Analytics/Speed Insights"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/alerting-strategy.md` — severidades P0-P3, monitores de Axiom (`ops/axiom-alerts.json`), Vercel Alerts para la capa web, anti-fatigue
> - `references/custom-performance-metrics.md` — frontend custom timings (VRF wait, WS latency, LoAF, sendBeacon)
> - `references/opentelemetry-nextjs.md` — OTel setup (worker preload `otel-bootstrap.ts` + hook de Next.js), semconv 1.45.0 `ATTR_*` naming, trace-connected logging, Node event-loop metrics
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Monitoring & Observability

## Contexto CryptoDuels

Stack de observabilidad para el proyecto en Vercel + Railway:

| Capa | Herramienta | Coste |
|------|-------------|-------|
| Web Vitals | **Vercel Speed Insights** | Incluido (RES + FCP/LCP); breakdowns CWV → Plus |
| Analytics | **Vercel Analytics** | Incluido |
| Logs | **Vercel Logs / Railway stdout** + logger estructurado (Pino) | Incluido |
| Uptime | **Vercel Checks** o BetterUptime free | Gratis |
| Tracing cross-service | **OpenTelemetry** — worker ya instrumentado (`@opentelemetry/sdk-node` 0.223.0, `api` 1.10.0, preload `apps/worker/src/otel-bootstrap.ts`) → Axiom. Web aun sin `@vercel/otel` (latest 2.3.0) | Free tier Axiom |
| Alertas | **Monitores de Axiom** (`ops/axiom-alerts.json`, gate `pnpm check:alerts`) + Vercel Alerts para la capa web | Incluido |

No usamos Datadog/Grafana/Prometheus para MVP. Vercel + Axiom + OTel + logs estructurados cubren el 95%.

> **Decision de stack (2026-09-20)**: NO usamos Sentry (ni esta previsto a corto plazo). Error tracking se resuelve con logs estructurados (wide events), alertas sobre metricas, y Vercel/Railway. No añadir dependencias de error tracking sin decision del director.

> **Vercel Monitoring esta descontinuado (comprobado 2026-11-18)**: *"Monitoring is now deprecated. It is no longer available for Pro users or Enterprise customers who subscribed to Observability Plus after June 2025. Observability Plus includes Observability Query for monitoring your project"*. Vercel retiro Monitoring para Pro al final del ciclo de facturacion de noviembre 2025; Enterprise que ya tenia acceso conserva solo la version deprecada. ([docs](https://vercel.com/docs/query/monitoring/), actualizado 2026-08-11)
>
> **Que lo sustituye**: **Observability Query** ([docs](https://vercel.com/docs/query)) para consultas y charts, y **Notebooks** ([docs](https://vercel.com/docs/notebooks)) para organizar y guardar queries (personales o de equipo). En CryptoDuels el sunset no deja deuda — el frontend se mide con Speed Insights + Analytics y las alertas viven en Axiom — pero prohibe documentar o planificar un tab "Monitoring" que ya no existe.

## Wide Events (Canonical Log Lines) — Patron Principal

> **Observability 2.0**: los 3 pilares (logs/metrics/traces) son *como almacenas* datos. Los wide events son *como los emites*. Un wide event = un log por request/accion con TODOS los atributos relevantes en una sola fila. A partir de esa fila, puedes derivar metricas y traces.

Patron originado en Stripe/Honeycomb: al terminar cada request o accion significativa, emitir **un solo evento** con business context + execution context + correlation IDs. Ejemplo para `duel.resolved`: `{ action, trace_id, requestId, duelId, gameType, tierId, winner, prizeAmount, resolutionMs, vrfRequestId, operatorNonce, retries }` — todo en una fila, sin logs separados.

Anti-patron: logs separados sin correlacion (`logger.info('VRF received')`, luego `logger.info('winner set')` — sin trace_id ni duelId comun). Ver `logging-best-practices` para formato y convenciones completas.

## Log Structure Best Practices

Patrones que aplican a CryptoDuels (complementan el patron wide events):

- **Event names**: `domain.action` en snake_case — ej. `duel.resolved`, `auth.login`, `deposit.completed`
- **Attribute keys**: dot-notation scoped — ej. `duel.result`, `duel.winner_address`, `player.tier`. Ojo: el logger del worker ya emite camelCase (`duelId`, `txHash`, `playerId`) y en Axiom eso se lee `attributes.duelId`. La clave es no inventar una segunda convencion para el mismo dato: usa el nombre que el logger ya emite, o renombra todas sus lecturas (monitores de `ops/axiom-alerts.json` incluidos)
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
| Traces | OTel cross-service | Worker: activo y fail-open (`apps/worker/src/infra/otel.ts`); web: pendiente (ver `references/opentelemetry-nextjs.md`) |

---

## SLI / SLO / SLA

**SLI** mide (la metrica concreta), **SLO** aspira (objetivo interno), **SLA** compromete (contractual). No necesitas SLAs dia 1 — empieza con SLIs y SLOs internos. Ver skill `observability-sli-slo` para framework detallado.

| SLI | SLO Sugerido |
|---|---|
| Disponibilidad (% no 5xx) | 99.9% mensual |
| Latencia API p99 | < 500ms |
| LCP | < 2.5s en 90% de pageviews |
| Error rate | < 0.1% |

Para instrumentar estos SLIs CWV con nombres semconv en el worker (si Speed Insights no cubre la vista agregada): semconv **v1.44.0** estandariza las metricas `browser.web_vital.cls` / `.fcp` / `.inp` / `.lcp` / `.ttfb` (cada una con su `rating`) ([release v1.44.0](https://github.com/open-telemetry/semantic-conventions/releases)) — es la forma de derivar el SLI desde los wide events sin inventar nombres.

---

## Arbol de Decision

```
¿Que necesitas monitorear?
  ├─ Performance (TTFB, LCP, FCP, CLS, INP) → Vercel Speed Insights
  ├─ Trafico y pageviews → Vercel Analytics
  ├─ Trace cross-service (web → worker → Ronin) → OpenTelemetry: worker ya emite a Axiom; web aun sin `@vercel/otel`
  ├─ Custom timings (VRF wait, WS latency) → Performance API + metricas custom
  ├─ Errores y salud → logs estructurados (wide events) + monitores de Axiom
  ├─ Logs de API/services → Vercel Logs / Railway stdout → Axiom por OTLP (`docs/runbooks/log-shipping-axiom.md`)
  ├─ Consultas y charts guardados en Vercel → Observability Query + Notebooks (NO el tab "Monitoring")
  └─ Uptime / health check → Vercel Checks o cron sobre el `/health` del worker
```

> **OTel cross-service**: cuando se necesite seguir un duelo desde el click del usuario en web hasta el callback VRF del worker, ver `references/opentelemetry-nextjs.md`. Vercel Speed Insights cubre Web Vitals, pero **no hay traces end-to-end** sin OTel.

## Vercel Speed Insights — Core Web Vitals

> **v2.1.0** (latest; `apps/web` fija `^2.1.0`). v2.0.0 (2026-03) trajo resilient intake — endpoints dinamicos en vez de path predecible, sin cambios de config. Licencia: MIT. ([package.json en unpkg](https://unpkg.com/@vercel/speed-insights@2.1.0/package.json))
>
> > **Tiers (doc actualizada 2026-12-01, [docs](https://vercel.com/docs/speed-insights), [metrics](https://vercel.com/docs/speed-insights/metrics))**: Speed Insights es gratis en todos los planes e incluye el **Real Experience Score (RES)** — RUM real con scoring **Lighthouse 10** (criterios nuevos frente a Lighthouse 6; los umbrales de la tabla de métricas de abajo siguen coincidiendo: LCP 2.5s, CLS 0.1, INP 200ms, FCP 1.8s, TTFB 800ms). **Speed Insights Plus** es ahora el requisito para los **breakdowns detallados de TODOS los Core Web Vitals** (CLS/INP por página) y para Drains (enviar el data a otro destino). El filtro de navegaciones All/Hard/Soft está incluido — relevante porque CryptoDuels es un App Router con transiciones soft donde TTFB no se mide.
>
> > ⚠️ **Impacto en los SLI/SLO gratuitos**: el free tier da RES + FCP/LCP; el SLO de LCP < 2.5s y RES cubren la capa gratuita, pero los SLO de **CLS y INP requieren Plus** o se miden auto-informados (web-vitals en wide events → Axiom). No prometer dashboards CWV por página en un plan sin Plus.
>
> > ⚠️ **FID fuera, INP manda**: el doc de Speed Insights ya no lista First Input Delay; la metrica interactiva es INP (verificado 2026-11-18 en https://vercel.com/docs/speed-insights). CryptoDuels no necesita cambios de setup; solo no reintroducir FID en dashboards internos.
>
> > **Soft navigations**: Speed Insights mide navegaciones soft (requiere framework moderno tipo Next.js y navegador Chromium) y permite filtrar por Hard/Soft; **TTFB no se captura en soft navigations** — un TTFB bueno no salva una transicion de App Router lenta ([docs](https://vercel.com/docs/speed-insights)).

### Setup

```bash
pnpm --filter web add @vercel/speed-insights@latest
```

```tsx
// apps/web/app/(interactive)/layout.tsx — NO en app/layout.tsx
// El layout raiz es server-only a proposito (medido 2026-11-08): un solo componente
// cliente ahi mete el runtime de hidratacion en TODAS las rutas (+126 KB gzip).
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function InteractiveLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SpeedInsights />
    </>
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
// apps/web/app/(interactive)/layout.tsx — mismo motivo que SpeedInsights
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

export default function InteractiveLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Analytics />
      <SpeedInsights />
    </>
  )
}
```

Opciones v2:
- `beforeSend`: filtrar/modificar eventos antes de enviar (redactar datos sensibles)
- `sampleRate`: porcentaje de eventos enviados (default: 1.0 = 100%). Bajar para reducir costes

Eventos custom — **usa el wrapper del repo, no `track()` directo** (`apps/web/src/shared/lib/analytics.ts`): tipa cada evento y nunca deja salir una wallet del navegador.

```typescript
import { trackEvent } from '@/shared/lib/analytics'

// Nombres y props validos salen de GameEventProps: un typo es error de compilacion
trackEvent('duel_created', { gameType: 1, tier: 2 })
trackEvent('withdraw_confirmed', { amount: 10 })
```

`trackEvent` es fire-and-forget por contrato (nunca lanza) y devuelve early en SSR: un beacon que falla no puede convertir un deposito correcto en un toast de error.

> **Tip**: Vercel Agent puede instalar Analytics + Speed Insights automaticamente via PR (Public Beta).

## Health Checks

Dos endpoints, dos propositos — no confundirlos:

| Proceso | Endpoint | Que responde |
|---|---|---|
| worker (Railway) | `/healthz` | liveness: `starting` \| `ready` \| `draining` (`apps/worker/src/health/server.ts`) |
| worker (Railway) | `/readyz` | readiness: conectividad RPC **y** no estar drenando |
| web (Vercel) | `/api/healthcheck` | diagnostico de inicializacion de modulos; en produccion no expone detalles de entorno |

**No pongas la dependencia en el liveness probe**: si la RPC esta caida, reiniciar el worker no la arregla — provoca un bucle de reinicios. La dependencia va en `/readyz`, que saca la instancia del balanceador sin matarla. Ese comentario es literal del codigo (`server.ts`), no teoria.

## Alertas

**Fuente de verdad en el repo: `ops/axiom-alerts.json`** — dataset `cryptoduels-worker`, monitores sintomaticos `duels-expiring`, `vrf-fulfilment-failing`, `vrf-keeper-off`, `vrf-sla-missed` (mas `operator-balance-low`, que queda `pending-deploy` hasta que el build que emite `attributes.duelsServable` este desplegado). Se aplican con `pnpm check:alerts:sync`; CI valida el contrato con `pnpm check:alerts`; el procedimiento y los runbooks por monitor viven en `docs/runbooks/alerts-axiom.md`.

- **APL direcciona `attributes.<campo>`**: OTLP aplana el log `{ action }` a `attributes.action`, y una query `where action == 'x'` falla con `invalid field` (medido 2026-11-16). No cambiar esa forma en alertas nuevas.
- **Pocas y sintomaticas**: cada monitor dispara sobre lo que sufre el jugador. CPU, memoria y reinicios viven en los dashboards de Railway — un reinicio que se recupera solo no es incidente.
- **Vercel Alerts cubre la capa web, no el worker**: monitores built-in de *error anomaly* (5xx y 4xx se configuran por separado), `Critical` se entrega a todos los destinos por defecto, el triage de criticas consume **Vercel Agent credits** (Observability Plus incluye 10 investigaciones por ciclo) y existe destination nativo de **incident.io** con alert source + tags ([docs](https://vercel.com/docs/alerts/configure-alerts), actualizado 2026-09-16).
- **Sin tab Monitoring**: no hay "Vercel monitors" que configurar en el dashboard — ver la nota de descontinuacion arriba.

> Ver `references/alerting-strategy.md` para la estrategia completa (P0-P3, canales, anti-fatigue). Nada depende de un proveedor de error tracking.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/accounting-invariant-monitoring.md`](references/accounting-invariant-monitoring.md): Accounting Invariant Monitoring, Game Analytics Events, Frontend Performance Metrics, OpenTelemetry (cross-service tracing), Checklist de Produccion (Observabilidad), Mapa de Contenido, Related Skills.
