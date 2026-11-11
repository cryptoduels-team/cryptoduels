# Worker observability — medir el p95 antes y después

Instrumenta el worker para que «¿bajó el p95?» sea una pregunta con respuesta medida:
trazas y métricas por OTLP a Axiom (donde ya viven los logs de Pino), SLOWLOG de Redis
como registro de comandos lentos, los dos escenarios k6 que faltaban y un job de CI que
valide los scripts y corra el smoke cuando hay entorno.

## Specs

S1. **Trazas y métricas, no solo logs.** «`sdk-node` + spans en handlers WS y llamadas
RPC/Redis, con histograma de duración». Apagado por defecto y a prueba de fallos: sin
endpoint no se arranca el SDK y el worker queda idéntico.

S2. **k6 completo y calibrable.** «Escribir los 2 escenarios que la skill ya define y no
existen: message flood y reconnect storm», con thresholds leídos del entorno para poder
calibrarlos con un run real.

S3. **SLOWLOG de Redis.** «Como equivalente a "log de queries lentas"
(`slowlog-log-slower-than`), hoy no configurado», con degradación limpia si el Redis
gestionado niega `CONFIG`.

S4. **Job de perf en CI.** «`k6 run --once` por escenario, como smoke», más validación de
los scripts en cada PR sin necesidad de entorno.

## Decisiones

R1. **SDK en proceso, no Collector.** Un servicio y un volumen suave: un hop menos y nada
que desplegar. El Collector entra cuando haya muestreo o varios servicios que agregar.

R2. **Axiom para las tres señales, datasets separados.** Verificado en la doc oficial
(2026-11-11): Axiom soporta logs ✓, trazas ✓ y métricas ✓ por OTLP, con `x-axiom-dataset`
para logs/trazas y **`x-axiom-metrics-dataset`** para métricas, y endpoints `/v1/logs`,
`/v1/traces`, `/v1/metrics`. Sin proveedor nuevo, sin coste nuevo.

R3. **Arranque por `--import`, no por import en `index.ts`.** Las instrumentaciones tienen
que parchear undici/http antes de que se carguen; un import normal llega tarde.

R4. **Instrumentación elegida, no «auto todo».** HTTP/undici automático (mide el RPC) y
cinco histogramas con nombre para lo que decide el criterio del director: mensaje WS,
tick de matchmaking, resolución de duelo, push de posición en cola y comando Redis lento.
`auto-instrumentations-node` añade decenas de parches experimentales que nadie mira.

## Tasks

| ID | Spec | Cambio | Commit |
|---|---|---|---|
| T1 | S1 | `apps/worker/src/infra/otel.ts` + `otel-bootstrap.ts` + histogramas; deps OTel; test unitario | U1 `18436d63` |
| T2 | S3 | `apps/worker/src/infra/redis-slowlog.ts` + boot y reporte periódico; test unitario | U1 `18436d63` |
| T3 | S2 | `tests/load/ws-message-flood.ts`, `tests/load/ws-reconnect-storm.ts`, thresholds por entorno | U2 `51e32dbe` |
| T4 | S4 | `.github/workflows/performance.yml` (validate en PR, smoke agendado) | U2 `51e32dbe` |
| T5 | S1-S4 | Runbook `docs/runbooks/performance-measurement.md`, fila en `docs/dependencies.md`, `.env.example` | U3 `ce366ea8` |

## Verificación ejecutada

- `pnpm --filter worker test:run` → 2999 passed, 4 skipped.
- `pnpm --filter worker type-check` → limpio.
- `pnpm --filter worker lint` + `biome check tests/load` → limpio.
- `pnpm --filter worker build` → `dist/otel-bootstrap.js` generado (4.1 KB).
- `pnpm test:hooks` → 566/566.
- Preload real: sin endpoints arranca en silencio; con `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` emite `otel:started` y el proceso sigue vivo (fail-open probado, no argumentado).

## Casos cubiertos y fuera

Cubiertos (unitarios): guarda de configuración (sin endpoint / endpoint inválido / válido),
histograma registra con atributos y no rompe el flujo, SLOWLOG tolera `NOPERM` y comando
desconocido, reporte no duplica entradas.

Fuera (necesitan infraestructura viva): spans reales saliendo a Axiom, p95 bajo carga,
calibración de thresholds, y el E2E de reconnect storm. Se ejecutan con el runbook, no en
CI sin entorno.

## Log

L1 (verbatim): «Procede con lo que falta. Recuerda que para logs usamos Axiom (creo que
Pino)»

L2: la lista de lo que faltaba se definió en el informe de solo lectura previo
(«Lo que falta para poder medir (decisión tuya)») y el director la autorizó con L1; las
Specs la reproducen literalmente.
