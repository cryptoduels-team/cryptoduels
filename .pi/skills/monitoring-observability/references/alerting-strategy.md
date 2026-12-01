# Estrategia de Alertas

## Niveles de Severidad

| Nivel | Descripcion | Respuesta | Canal |
|-------|-------------|-----------|-------|
| **P0 — Critico** | App caida, BD inaccesible, auth rota | Inmediato (< 15min) | SMS + Slack + Email |
| **P1 — Alto** | Error spike, cron jobs fallando, latencia > 5s | < 1 hora | Slack + Email |
| **P2 — Medio** | Nuevo tipo de error, latencia > 3s | < 24 horas | Email |
| **P3 — Bajo** | Warning, deprecation, performance degradada | Siguiente sprint | Dashboard |

## Monitores de Axiom — la fuente real

El **que** vigilar esta en `ops/axiom-alerts.json` (fuente unica, validada por `pnpm check:alerts`), no en este documento. Hoy hay cuatro monitores activos y uno pendiente de despliegue:

| Monitor | Severidad | Sintoma del jugador |
|---|---|---|
| `duels-expiring` | critical | Su duelo no se resolvio y recibio devolucion |
| `vrf-fulfilment-failing` | critical | Se resolvio por la escalera, no por el oraculo |
| `vrf-keeper-off` | critical | Todo duelo de azar depende del fallback |
| `vrf-sla-missed` | warning | Espera mas de lo prometido |
| `operator-balance-low` | warning | Sin saldo para crear duelos (`pending-deploy`) |

Reglas de forma medidas el 2026-11-16 contra el dataset real:

- **APL va con `attributes.<campo>`** — `where action == 'x'` falla con `invalid field: "action"`, y Axiom valida la query antes de guardar el monitor, asi que el alta no se crea.
- **Un monitor sobre un campo nunca ingerido no se puede crear**; el sync lo marca `pending-deploy` con el motivo en vez de abortar el resto.
- **Notifier nativo de Axiom** (email + push al director): cada servicio self-hosted extra es otra dependencia que puede estar caida cuando importa.

Procedimiento, comandos y runbooks por monitor: `docs/runbooks/alerts-axiom.md`.

## Vercel Alerts — solo la capa web

El worker no vive en Vercel; estas alertas cubren `apps/web` y su disponibilidad. Fuente: https://vercel.com/docs/alerts/configure-alerts (actualizado 2026-09-16).

```
Monitor: error anomaly (built-in)
Trigger: 5xx por defecto; 4xx se configura como monitor aparte para no tapar el de 5xx
Severidad: Critical (se entrega a TODOS los destinos por defecto)
Coste del triage: Vercel Agent credits — Observability Plus incluye 10 investigaciones por ciclo
Destinos: Slack / webhook / incident.io (con alert source + tags y mapeo de severidad)
```

Antes de prometer "gratis": el triage automatico de criticas no lo es. Si el presupuesto no cubre credits, limitar los destinos a `Critical Only` y triagear a mano.

**No existe el tab Monitoring** donde configurar log-based alerts: Vercel lo descontinuo (Pro: fin del ciclo de noviembre 2025; Enterprise conserva la version deprecada) — https://vercel.com/docs/query/monitoring/. Los charts guardados se migran a Observability Query + Notebooks.

## Alert Fatigue Prevention Rules

1. **No alertar en staging/dev** — solo `environment:production`
2. **Rate limit**: nunca mas de 1 alerta del mismo tipo por 30 min
3. **Auto-resolve**: si la condicion se resuelve, cerrar la alerta
4. **Escalar gradualmente**: P2 primero → si no se resuelve en 24h → P1
5. **Revisar weekly**: eliminar alertas que nunca se actuan
6. **On-call rotation**: minimo 2 personas en el rotation

## Donde vive cada senal (2026-11-18)

| Senal | Herramienta | Nota |
|---|---|---|
| Logs del worker, con `action` | Axiom (OTLP) | Aplanado a `attributes.*` |
| p50/p95/p99 por operacion | Histograma `op.duration` en Axiom | `timeOp('<op>')` en `apps/worker/src/infra/telemetry.ts` |
| Trazas HTTP del worker | Axiom (dataset de trazas) | `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` |
| Invariante contable (duelos que expiran) | Monitor `duels-expiring` | El sintoma; el diagnostico va al dashboard |
| Web Vitals | Vercel Speed Insights | Hard + soft navigations |
| Pageviews y eventos de juego | Vercel Analytics | `trackEvent` de `apps/web/src/shared/lib/analytics.ts` |
| CPU, memoria, reinicios | Dashboards de Railway | Deliberadamente **sin** alerta |
| Consultas ad-hoc en Vercel | Observability Query + Notebooks | Nunca el tab "Monitoring" (descontinuado) |

Detalle de medicion y calibracion de thresholds: `docs/runbooks/performance-measurement.md`.

No necesitas Grafana ni Datadog para el MVP: Axiom (logs, trazas, metricas, alertas) + Vercel (web) + Railway (infra) dan la cobertura completa.