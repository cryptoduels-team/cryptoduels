# Estrategia de Alertas

## Niveles de Severidad

| Nivel | Descripcion | Respuesta | Canal |
|-------|-------------|-----------|-------|
| **P0 — Critico** | App caida, BD inaccesible, auth rota | Inmediato (< 15min) | SMS + Slack + Email |
| **P1 — Alto** | Error spike, cron jobs fallando, latencia > 5s | < 1 hora | Slack + Email |
| **P2 — Medio** | Nuevo tipo de error, latencia > 3s | < 24 horas | Email |
| **P3 — Bajo** | Warning, deprecation, performance degradada | Siguiente sprint | Dashboard |

## Alertas Sentry Recomendadas

### P0: App Health

```
Alert: "Production Down"
Condition: Number of events with tag level:fatal > 0 in 1 minute
Filter: environment:production
Action: Email all team + Slack #alerts-critical
Frequency: Every occurrence
```

### P1: Error Spike

```
Alert: "Error Rate Spike"
Condition: Percent change of events > 300% in 5 minutes compared to 1 hour ago
Filter: environment:production
Action: Slack #alerts + Email on-call
Frequency: Once per 30 minutes
```

### P1: Cron Job Failure

```
Alert: "Cron Job Failed"
Condition: Monitor check-in missed or failed
Filter: environment:production
Action: Slack #alerts + Email on-call
```

Requiere `automaticVercelMonitors: true` en `withSentryConfig`.

### P2: New Issue

```
Alert: "New Unhandled Error"
Condition: A new issue is created
Filter: environment:production, level:error
Action: Email team
Frequency: Every new issue (deduped by Sentry)
```

### P2: Performance Degradation

```
Alert: "API Latency High"
Condition: P95(transaction.duration) > 3000ms in 5 minutes
Filter: environment:production, transaction:/api/*
Action: Slack #alerts
Frequency: Once per hour
```

## Reglas para Evitar Alert Fatigue

1. **No alertar en staging/dev** — solo `environment:production`
2. **Rate limit**: nunca mas de 1 alerta del mismo tipo por 30 min
3. **Auto-resolve**: si la condicion se resuelve, cerrar la alerta
4. **Escalar gradualmente**: P2 primero → si no se resuelve en 24h → P1
5. **Revisar weekly**: eliminar alertas que nunca se actuan
6. **On-call rotation**: minimo 2 personas con acceso a Sentry

## Vercel Monitoring Complementario

| Feature | Que monitorea | Donde |
|---------|---------------|-------|
| **Deployment Protection** | Builds fallidos | Vercel Dashboard → Deployments |
| **Function Logs** | Stdout/stderr de API routes | Vercel → Logs tab |
| **Edge Config** | Latencia de config reads | Vercel → Edge Config |
| **Cron Jobs** | Ejecucion y errores de crons | Vercel → Cron Jobs tab |

## Dashboard Mental Model

```
Sentry (errores)          Vercel Speed Insights (performance)
├─ Issues list            ├─ LCP, INP, CLS scores
├─ Error trends           ├─ Pages con peor performance
├─ Session Replay         └─ Tendencia historica
├─ Performance traces
└─ Cron Monitors          Vercel Analytics (trafico)
                          ├─ Pageviews, visitors
                          ├─ Top pages
                          └─ Custom events (contract_created, etc)
```

No necesitas Grafana ni Datadog para MVP. Sentry + Vercel dan cobertura completa.
