# Estrategia de Alertas

## Niveles de Severidad

| Nivel | Descripcion | Respuesta | Canal |
|-------|-------------|-----------|-------|
| **P0 — Critico** | App caida, BD inaccesible, auth rota | Inmediato (< 15min) | SMS + Slack + Email |
| **P1 — Alto** | Error spike, cron jobs fallando, latencia > 5s | < 1 hora | Slack + Email |
| **P2 — Medio** | Nuevo tipo de error, latencia > 3s | < 24 horas | Email |
| **P3 — Bajo** | Warning, deprecation, performance degradada | Siguiente sprint | Dashboard |

## Vercel Monitors — Alertas Principales

### P0: App Health (Vercel Health Check)

```
Monitor: "Production Down"
Type: Cron health check
Interval: 1 minute
Condition: HTTP response != 200 OR timeout > 5s
Filter: environment:production
Action: Page on-call via Slack #alerts-critical + SMS
```

### P1: Error Rate Spike (Log-based)

```
Monitor: "Error Rate Spike"
Type: Log-based alert
Condition: Error log volume > 300% vs 1h baseline in 5min window
Filter: environment:production, level:>=error
Action: Slack #alerts + Email on-call
Rate limit: Once per 30 minutes per alert
```

### P1: Cron Job Failure (Vercel Cron Monitor)

```
Monitor: "Cron Job Failed"
Type: Vercel Cron Check-in
Condition: Missed check-in OR check-in failed
Filter: environment:production
Action: Slack #alerts + Email on-call
Requires: Vercel Cron Jobs tab configured with check-in URLs
```

### P2: New Error Pattern (Log-based)

```
Monitor: "New Unhandled Error Pattern"
Type: Log pattern detection
Condition: New error pattern not seen in 30-day baseline
Filter: environment:production, level:error
Action: Email team for triage
Rate limit: Once per 24h per pattern
```

### P2: Performance Degradation (Vercel Speed Insights)

```
Monitor: "API Latency High"
Type: Performance threshold
Condition: P95(transaction.duration) > 3000ms in 5 minutes
Filter: environment:production, transaction:/api/*
Action: Slack #alerts
Rate limit: Once per hour
```

## Alert Fatigue Prevention Rules

1. **No alertar en staging/dev** — solo `environment:production`
2. **Rate limit**: nunca mas de 1 alerta del mismo tipo por 30 min
3. **Auto-resolve**: si la condicion se resuelve, cerrar la alerta
4. **Escalar gradualmente**: P2 primero → si no se resuelve en 24h → P1
5. **Revisar weekly**: eliminar alertas que nunca se actuan
6. **On-call rotation**: minimo 2 personas en el rotation

## Vercel Monitoring Complementario

| Feature | Que monitorea | Donde |
|---------|---------------|-------|
| **Deployment Protection** | Builds fallidos | Vercel Dashboard → Deployments |
| **Function Logs** | Stdout/stderr de API routes | Vercel → Logs tab |
| **Edge Config** | Latencia de config reads | Vercel → Edge Config |
| **Cron Jobs** | Ejecucion y errores de crons | Vercel → Cron Jobs tab |
| **Speed Insights** | LCP, INP, CLS scores | Vercel → Speed Insights |
| **Analytics** | Pageviews, visitors, events | Vercel → Analytics |

## Dashboard Mental Model

```
Vercel Speed Insights (performance)    Vercel Analytics (trafico)
├─ LCP, INP, CLS scores              ├─ Pageviews, visitors
├─ Pages con peor performance        ├─ Top pages
└─ Tendencia historica                └─ Custom events (contract_created, etc)

Vercel Logs (errores)                 Vercel Cron (cron jobs)
├─ Error level logs                   ├─ Check-in status
├─ Pattern detection                  ├─ Missed check-ins
└─ Log-based alerting                 └─ Cron failure alerts
```

No necesitas Grafana ni Datadog para MVP. Vercel (Speed Insights + Analytics + Cron + Logs) da cobertura completa para el MVP.