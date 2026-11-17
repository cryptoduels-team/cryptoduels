# WS ↔ HTTP ↔ degradado — comportamiento real

> Verificado: 2026-11-17 contra `apps/worker/src/events/listener.ts` y `effect-listener-resilience.ts`. La versión compacta vive en `SKILL.md` (§ Fallback).

## Lo que hace el código

```
start()
  ├─ replayMissedEvents (HTTP, checkpoint → head, timeout 120s)
  └─ wsClient?
       ├─ sí → startWsSubscription
       │        ├─ handle  → WS MODE
       │        └─ null    → startPolling
       └─ no → startPolling

onError del watch / subscribe throw
  → switchToPolling(): unwatch(), startPolling()
  → cada tick de polling: tryReconnectWs() → resilientResubscribe()
        ├─ handle devuelto → deja de pollar, WS MODE
        └─ null            → sigue pollando (events:ws_reconnect_failed_keep_polling)
```

No hay un modo "degraded" separado en el código: el estado degradado **es** polling con el circuit breaker abierto (se salta el tick hasta que expira `resetTimeoutMs`). Las métricas de degradado que esta skill describía antes (`degradedTotalMs`, alerta por `blockLag > 600`) no existen en el repo; se retiran.

## Replay al volver a WS

El replay no es una función aparte: lo hace el propio barrido. El polling y el replay comparten `sweepBlocks`, así que al reactivar el WS no hace falta "recuperar el hueco primero y suscribirse después":

1. `lastProcessedBlock` solo avanza tras procesar un chunk (y persiste a Redis fire-and-forget).
2. Al volver el WS, el siguiente tick de polling ya no existe; lo que falta lo cubre el siguiente `sweepBlocks` si el WS falla otra vez, o el replay del próximo arranque.
3. El solape WS↔HTTP se resuelve con dedup (`ProcessedEvents`), no con lógica de ventana.

Consecuencia práctica: entre la caída del WS y el siguiente tick de polling hay como máximo `EVENTS_POLL_INTERVAL_MS` (2000 ms) de latencia añadida. Aceptable frente a la alternativa (dos caminos con estado propio sincronizándose).

## Circuit breaker

```ts
// effect-listener-resilience.ts — valores reales del listener
failureThreshold: 3      // 3 fallos consecutivos → OPEN
resetTimeoutMs:   30_000 // OPEN → HALF_OPEN al expirar
halfOpenMax:      1      // una sonda en HALF_OPEN
```

- Fallo cuenta: cualquier excepción del tick (RPC caído, `-32602`, timeout del barrido).
- Éxito cuenta: tick completo con `recordListenerSuccess` → resetea contadores.
- OPEN → el tick retorna sin trabajo (`checkListenerCB` falla) y no se gasta RPC.

El backoff 30 s → 60 s → 120 s → cap 5 min que documentaba la versión anterior **no está implementado**; el intervalo entre intentos lo fija `EVENTS_POLL_INTERVAL_MS` y la espera del CB. No lo describas como si existiera.

## Métricas y alertas que sí se pueden observar

| Señal | Dónde vive | Cuándo mirar |
|---|---|---|
| `events:checkpoint_loaded` / `events:first_run` / `events:first_run_from_deploy` | `listener.ts` | arranque: ¿el checkpoint es plausible? |
| `events:replaying` (`fromBlock`, `toBlock`, `strategy`) | `listener.ts` | hueco de arranque: ¿acotado o gigante? |
| `events:replay_failed_continue_polling` | `event-replay.ts` | replay no terminó; el worker escucha, pero con hueco |
| `events:ws_error` / `events:ws_subscribed` / `events:ws_reconnect_failed_keep_polling` | `ws-manager.ts`, `listener.ts` | salud del canal WS |
| `events:polling_error`, `events:polling_started` | `listener.ts` | salud del canal HTTP |
| `event:poll_sweep_lag` (`safe`, `latest`, `lag`) | `listener-recovery-strategy.ts` | cadena estancada o `safe` raro |
| `events:checkpoint_persist_failed` | `listener.ts` | Redis escribiendo mal |
| `events:log_removed` / `events:reconciliation_failed` | `reorg-handler.ts` | reorg |
| `events:skipping_reverted_tx` | `processor.ts` | tx revertidas llegando donde no deberían |
| `events:unhandled_event` | `processor.ts` | handler ausente tras un upgrade del ABI |

Umbral razonable de lag: `checkpoint` vs head > 100 bloques (**~3.5 min** a 2 s/bloque) sostenido. Ojo con los 600 bloques de versiones anteriores: ese número asumía 250 ms/bloque, una cifra sin fuente que este refresh retira.

## Qué hacer cuando entra en bucle malo

1. `events:ws_error` repetido + `events:polling_error` repetido → problema de endpoint, no de código: mira `RONIN_RPC_FALLBACK_URLS`.
2. `getContractEvents` devolviendo `-32602` → rango. El chunk debería ser 200; si alguien subió `RONIN_MAX_BLOCK_RANGE`, vuelve a 200.
3. Polling sano pero sin eventos y lag subiendo → el chequeo es de la chain (RPC devolviendo bloques sin logs) o el `vaultAddress` está mal configurado.
4. `events:replay_failed_continue_polling` en cada arranque → el hueco no cabe en `RECOVERY_TIMEOUT_MS` (120 s). Mide: 120 s a 5 chunks/s ≈ 600 chunks ≈ 120.000 bloques ≈ 66 h de downtime. Si el hueco es mayor, sube el timeout o asume el replay por fases; no lo dejes reintentando en bucle.
