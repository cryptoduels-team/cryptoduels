# Medir rendimiento: el p95 antes y después

> **Clase: R (recetario)**

**Scope**: cómo demostrar que un cambio bajó el p95, y cómo se calibran los thresholds
de carga. Regla del director: *si no bajó el p95, no optimizaste; moviste líneas.*

**Verificado 2026-11-11**: Axiom soporta logs, trazas y métricas por OTLP en datasets
separados (doc oficial `https://axiom.co/docs/send-data/opentelemetry`); el worker expone
el histograma `op.duration` y lee el SLOWLOG de Redis.

## Qué mide cada pieza

| Pieza | Qué responde | Dónde |
|---|---|---|
| Logs (Pino → OTLP) | qué pasó, con `action` y campos | Axiom dataset `cryptoduels-worker` |
| Histograma `op.duration` | p50/p95/p99 por operación, con `op` y `op.outcome` | Axiom dataset de métricas |
| Trazas HTTP | latencia de las peticiones HTTP del worker y su cadena | Axiom dataset de trazas |
| SLOWLOG de Redis | comandos lentos, con duración y argumentos | eventos `redis:slow_command` |
| k6 | extremo a extremo: ¿el sistema aguanta N VUs? | `tests/load/*.ts` |

Operaciones instrumentadas hoy: `ws.message`, `matchmaking.try_match`,
`queue.position_push`. Añadir una es envolver el `await` con `timeOp('<op>', ...)` de
`apps/worker/src/infra/telemetry.ts`.

## Variables (Railway, servicio worker)

| Variable | Valor | ¿Secreta? |
|---|---|---|
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | `https://<edge-domain>/v1/traces` | no |
| `OTEL_EXPORTER_OTLP_TRACES_HEADERS` | `authorization=Bearer <token>,x-axiom-dataset=cryptoduels-traces` | **sí** |
| `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | `https://<edge-domain>/v1/metrics` | no |
| `OTEL_EXPORTER_OTLP_METRICS_HEADERS` | `authorization=Bearer <token>,x-axiom-metrics-dataset=cryptoduels-metrics` | **sí** |
| `OTEL_SERVICE_NAME` | `worker` | no |
| `OTEL_RESOURCE_ATTRIBUTES` | `service.version=${{RAILWAY_GIT_COMMIT_SHA}},deployment.environment=production` | no |
| `REDIS_SLOWLOG_ENABLED` | `true` (default); `false` para apagarlo | no |
| `REDIS_SLOWLOG_THRESHOLD_MICROS` | `10000` (10 ms) | no |

Dos avisos que cuestan caros si se ignoran:

- El dataset de **métricas** va en `x-axiom-metrics-dataset`, no en `x-axiom-dataset`.
  Con la cabecera equivocada Axiom rechaza o pierde las métricas y no hay error visible
  en el worker.
- El dataset de métricas debe ser de tipo **Metrics** en Axiom, no Events.

Sin endpoints configurados no arranca ningún SDK: el worker es idéntico y no hay coste.
Un endpoint inválido emite `otel:endpoint_rejected` una vez y sigue.

## Calibrar los thresholds de carga

Los números de `tests/load/*.ts` son objetivos, no medidas. Se calibran así, una vez, y
se escriben como default en el script:

```bash
# 1. Medir sin forzar threshold: k6 imprime p(95) al final.
k6 run tests/load/ws-matchmaking.ts                   # local
k6 run --env WS_URL=wss://staging.example/ws tests/load/ws-matchmaking.ts
```

2. Leer `p(95)=` y `p(99)=` del resumen, con la misma cantidad de VUs y la misma duración
que se usará en CI.
3. Escribir el valor medido + 20 % de margen como default del script, y el medido como
`P95_MS` del workflow.

Nunca calibrar contra producción, y nunca contra un entorno sin data comparable: el p95 de
una cola vacía no dice nada.

## Procedimiento: medir antes y después de UN cambio

1. **Baseline.** Mismo script k6, mismos VUs, misma duración, misma data:
   `k6 run --out json=baseline.json tests/load/<scenario>.ts`. Anotar `p(95)` y `p(99)`.
2. **Vista de producción.** En Axiom Console, dataset de métricas: p95 de `op.duration`
   agrupado por `op`, en la ventana de la medición. El nombre del campo se confirma en el
   Console la primera vez (Axiom normaliza los puntos de OTLP).
3. **Un cambio.** Uno, no tres.
4. **Repetir 1 y 2** con parámetros idénticos. Guardar `after.json`.
5. **Decidir.** p95 bajó → el cambio se queda y se pega la comparación en el PR.
   p95 igual o peor → **se revierte**: no queda una «optimización» que no midió.

Para el caso concreto que motivó esto —`queue.position_push` lee la cola entera y hace un
`ZRANK` por jugador— la prueba es la misma: el histograma de esa op antes y después, con
una cola de tamaño conocido.

## Lo que no se mide con esto

- **Depósitos y retiros on-chain**: el cuello es el RPC externo y el gas, no el worker.
  Cargarlo gasta fondos reales y mide a un tercero.
- **Carga real de miles de jugadores**: requiere staging con data y varios workers. Es el
  siguiente escalón, no este.

## Verificar que el cableado vive

```bash
# Trazas y métricas saliendo (una línea por señal al arrancar)
railway logs --service worker | grep -E "otel:started|otel:endpoint_rejected"

# Slowlog activo
railway logs --service worker | grep -E "redis:slowlog_configured|redis:slowlog_config_denied"

# Forzar un comando lento y verlo llegar (entorno de test)
redis-cli -u "$REDIS_URL" debug sleep 0.2
railway logs --service worker | grep redis:slow_command
```

Si `redis:slowlog_config_denied` aparece, el Redis gestionado no permite `CONFIG`: el
histograma `op.duration` sigue midiendo el camino caliente y el SLOWLOG queda como lectura
best-effort.
