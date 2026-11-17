# Ronin RPC / WS — qué límites son dato y cuáles no

> Verificado: 2026-11-17. `docs.roninchain.com` publica la doc de red y la lista de node providers; **no publica** rate limits numéricos de RPC/WS por proveedor. Cualquier cifra concreta de req/s, req/día o subs/día depende del contrato que tengas firmado: se mide en tu dashboard, no se copia de un blog.

## Dato duro (verificado)

| Hecho | Valor | Fuente |
|---|---|---|
| Block time | ~2 s, mainnet y Saigon | https://docs.roninchain.com/developers/network/ |
| Finality | ~12 min | misma página |
| Rango máximo `eth_getLogs` | 200 bloques inclusive (201 → `-32602`) | medición propia 2026-10-25 + `rpc-log-range.ts` |
| Stack de consenso | OP Stack | docs de red |
| `safe` vs head | 5-6 min de lag | `getBlockNumberSafe()` / `listener-safe-block-tag.test.ts` |

## Lo retirado de esta skill

Las versiones anteriores afirmaban, sin fuente primaria: "Ronin HTTP limita 100 req/s, 140k/día", "100 subs/día por WS", "público 100 req/min", "Chainstack free 3M req", "dRPC $6/1M a ~2s de `eth_subscribe`", "5000 RPS". Nada de eso es verificable hoy y una cifra inventada en un skill se convierte en una decisión de diseño equivocada (el re-tuning `200n → 2000n` salió justo de ahí). Se elimina.

Regla: si no está en la doc del proveedor que **usas** o en una medición del repo con fecha, no entra.

## Proveedores

Lista viva mantenida por Ronin: https://docs.roninchain.com/developers/tools/node-providers

Criterios que sí se pueden exigir a cualquiera de ellos (verificables en su doc/panel, no en un ranking):

1. Soporte Ronin L2 (mainnet y Saigon si despliegas a testnet).
2. `eth_subscribe` con `logs` (el listener cae a polling sin él, y eso se nota en latencia).
3. Rango de `eth_getLogs` ≥200 inclusive — si fuera menor, baja `RONIN_MAX_BLOCK_RANGE`.
4. Auth WS: por URL/query param (lo que `buildWsUrl()` soporta) o header (requiere transport custom).
5. Endpoint de archive si vas a hacer backfill desde un deploy block antiguo.

## Cómo se dimensiona en este repo

```
tick de polling (WS caído)  = getBlock(latest) + getBlock(safe) + 1 getContractEvents      ≈ 3 req / EVENTS_POLL_INTERVAL_MS
catch-up                    = 2 + ceil(bloques_del_hueco / 200)                            = 5 req para 30 min
WS mode                     = 1 subscription; 0 req/s en régimen
```

- `EVENTS_POLL_INTERVAL_MS` default **2000**. A 2 s/bloque es ~1 bloque por tick: más rápido no reduce latencia, solo multiplica requests.
- Un solo listener por worker. Miles de jugadores concurrentes no mueven estas cifras porque el fan-out es WS a clientes, no RPC a la chain.
- En modo WS el coste RPC es prácticamente cero; el riesgo real es de **suscripción**, no de throughput.

## Autenticación

```ts
// HTTP: header o URL, según proveedor. viem respeta fetchOptions.headers desde 2.57.17.
transport: http(process.env.RONIN_RPC_URL!, {
  fetchOptions: { headers: { 'x-api-key': process.env.RONIN_API_KEY! } },
  timeout: 10_000,
})

// WS: query param, lo que hace buildWsUrl() en operator/clients.ts
// wss://host/path?apiKey=<encoded>   (o &apiKey= si la URL ya trae query)
transport: webSocket(buildWsUrl(cfg.roninWsUrl, cfg.roninWsApiKey ?? ''))
```

`readyState`/`wss://` obligatorio: `createClients()` solo crea `wsPublicClient` si `RONIN_WS_URL` empieza por `wss://`. Un `ws://` en producción deja el worker en polling silencioso.

Si el proveedor exige header en el handshake: `custom-ws-transport.md`.

## Si el proveedor te limita

Orden de reacción, de menos a más invasivo:

1. Subir `EVENTS_POLL_INTERVAL_MS` (menos requests, misma cobertura; el replay compensa el lag).
2. Añadir `RONIN_RPC_FALLBACK_URLS` (el transport `fallback()` rota endpoints; aísla credenciales por endpoint).
3. Mover el WS a un proveedor con `eth_subscribe` y dejar HTTP donde está.
4. Bajar `RONIN_MAX_BLOCK_RANGE` si el rechazo viene por rango, no por frecuencia (`-32602` vs `429`: no son lo mismo).
