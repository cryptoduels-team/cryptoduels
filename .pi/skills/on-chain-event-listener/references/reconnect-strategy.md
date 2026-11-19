# Reconnect + watchdog — estado real

> Verificado: 2026-11-17 contra `apps/worker/src/events/{listener,ws-manager,effect-listener-resilience}.ts`. El código de ejemplo con `state` global y recursión infinita que había aquí no corresponde a nada del repo y se ha retirado.

## Qué hace viem y qué no

- **viem 2.58.0 (#5543)**: los clientes WS/IPC siguen reintentando tras un intento fallido y descartan el cliente cuyas tentativas se agotan — pero el reconnect nativo **no hace replay** de los eventos del hueco. Fuente: https://github.com/wevm/viem/releases/tag/viem%402.58.0
- **El repo está en 2.57.16**, así que ni siquiera tiene ese comportamiento todavía.
- Conclusión que no cambia con las versiones: el replay lo pone el listener, siempre.

## Lo que hay implementado

```ts
// ws-manager.ts — suscripción sin estado
startWsSubscription(wsClient, vaultAddress, onLogs, onSubscribeFailed)
  → watchContractEvent({ address, abi: vaultAbi, onLogs, onError })
  → onError → onSubscribeFailed(msg) → listener.switchToPolling()
  → throw   → return null           → listener.startPolling()
```

`EventListener.tryReconnectWs()` (llamado en cada tick de polling):

```ts
resilientResubscribe({
  subscribe: () => { const u = startWsSubscription(...); if (!u) throw new Error('ws_subscribe_returned_null'); return u; },
  onError:   (err) => logger.error('events:ws_resubscribe_attempt_failed', { error: ... }),
}, this.cbRef).then((unwatch) => {
  if (!unwatch) { logger.warn('events:ws_reconnect_failed_keep_polling'); return; }
  this.unwatch = unwatch; this.isPolling = false; clearTimeout(this.pollingTimer);
  logger.info('events:ws_reconnected');
});
```

- Reintentos: `Schedule.recurs(5)`, delay exponencial con jitter `1 s → 30 s` (`buildReconnectSchedule`, `DEFAULT_RETRY_MAX/BASE/MAX_DELAY_MS`).
- Agotados los 5 → `null` → **no hay recursión**: el siguiente tick de polling lo reintenta. La cadencia la marca `EVENTS_POLL_INTERVAL_MS`, no un backoff propio.
- El circuit breaker (`3 fallos / 30 s / half-open 1`) protege el tick de polling; no envuelve la resubscripción (comentario explícito en `resilientResubscribe`: el fail-fast vive en el tick).

## Watchdog

No hay `setInterval` de watchdog en el código. El "watchdog" es consecuencia de la arquitectura:

- Si el WS se cae, `onError` → polling. El polling, por definición, avanza el checkpoint.
- Si el WS se cuelga **sin** `onError` (socket zombi), no se detecta con silencio de eventos: un Vault tranquilo no emite nada legítimamente, y un umbral de silencio daría falsos positivos.
- La detección real de progreso es el checkpoint contra `latest - 2`. Si el checkpoint no avanza y hay bloques nuevos, el indicio está en `event:poll_sweep_lag` y en `events:polling_error`, no en un heartbeat de log.

Si algún día hace falta un heartbeat explícito, `watchBlocks` sobre el `wsPublicClient` con un `onError` que llame a `switchToPolling()` es la vía barata — un bloque cada ~2 s, así que 30 s de silencio son 15 bloques perdidos y una señal inequívoca. No lo añadas sin métrica que lo justifique: es una segunda suscripción que consume cupo del proveedor.

## Qué NO hacer

```ts
// ❌ recursión sin techo, dentro de onError
onError: async (err) => { await reconnect(...) }
```

- Se apilan catches sobre la misma suscripción muerta.
- No hay techo de reintentos ni jitter → martillea el RPC justo cuando está fallando.
- El estado (`state.unwatch`, `lastEventAt`) es global y queda inconsistente si hay dos intentos en vuelo.
- Crea un cliente nuevo por intento sin cerrar el anterior: fuga de sockets en un proceso de larga vida.

## Replay tras reconexión: lo que hay que garantizar

1. `lastProcessedBlock` es la única verdad; se actualiza en `processLogs` tras `onLogs` exitoso (`advanceCheckpointAtomic`, solo avanza).
2. Redis se escribe fire-and-forget; un fallo se loguea (`events:checkpoint_persist_failed`) y no bloquea el procesamiento.
3. Cualquier reconexión/arranque retoma desde ese checkpoint y barre por `sweepBlocks` (200 por chunk). No hay camino que empiece en `latest`.
4. `log.removed` se trata como retroceso: `handleReorg` devuelve el bloque padre y el siguiente barrido reprocesa desde ahí.
