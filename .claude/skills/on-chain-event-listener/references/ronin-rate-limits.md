# Ronin RPC Rate Limits y Estrategia de Throttling

> Verificado: 2026-05-29 (hardfork L2 completado 2026-05-12, bloque 55.577.490). Sky Mavis Skynet SUNSET completado.
> Fuente: docs.roninchain.com/developers/tools/node-providers, docs.chainstack.com/reference/ronin-getlogs, crypto.news/ronin-l2-hard-fork-completes, conduit.xyz/blog/how-to-interact-with-ronin-mainnet-using-conduit-rpc, tatum.io/chain/ronin, dwellir.com/blog/top-ronin-rpc-providers-2026.

## Proveedores Recomendados — Post-L2 (2026)

| Proveedor | WS | Ronin L2 | Saigon | Modelo precio | Notas |
|-----------|-----|----------|--------|---------------|-------|
| **Conduit** | ✅ | ✅ | ✅ | API key; pricing variable | **Proveedor preferido oficial de Ronin** (infraestructura core). Endpoint: `rpc-ronin-mainnet-<id>.t.conduit.xyz`. Auth vía API key. 20% descuento primer año. Flexible multi-chain. |
| **Chainstack** | ✅ | ✅ | ✅ | 1 RU/call (flat) | Free tier 3M req; archive desde plan paid. Mejor predicibilidad de coste. |
| **Alchemy** | ✅ Smart WS | ✅ | ✅ | CU-based (60 CU / getLogs) | Free tier 300M CU; mejor DX y Smart WebSockets. |
| **Dwellir** | ✅ | ✅ | ✅ | 1 crédito/respuesta | 100K req/día gratis. Distributed global; determinismo de coste por método. |
| **dRPC** | ✅ (~2s latencia) | ✅ | ✅ | $6/1M flat, 20 CU/método | Multi-region 5000 RPS. WS ~2s `eth_subscribe` latency — no usar como WS primario; idóneo como fallback HTTP. |
| **QuickNode** | ✅ | ✅ | ✅ | CU-based (variable) | WS subscriptions premium en paid tiers. |
| **Tatum** | ✅ (Business) | ✅ | ✅ | Free tier + Business | WS **solo en plan Business** (no en free). Free tier útil solo para dev/testing. 200+ RPS en Business. Endpoint: `ronin-mainnet.gateway.tatum.io`. |
| ~~Sky Mavis Skynet~~ | ❌ | ❌ | ❌ | DEPRECATED | Sunset confirmado. Migrar ASAP. |

**Nota dRPC WS**: la latencia ~2s en `eth_subscribe` hace que dRPC sea subóptimo para el canal WS primario de tiempo real. Usar como proveedor HTTP fallback, o cuando Alchemy/Chainstack WS no estén disponibles.

**Nota Tatum WS**: WebSocket disponible solo en plan Business. No usar free tier para event listener en producción.

## Límites Ronin Public RPC (sin proveedor)

| Método | Límite |
|--------|--------|
| Requests | 100 req/min |
| WebSocket JSON-RPC | NO expuesto en RPC público |

El RPC público es solo para desarrollo/testing. **No usar en producción** para worker event listener.

## Rate Limits por Proveedor (referencia)

### Chainstack
- HTTP: hasta RPS ilimitado en Growth tier (1 RU/call)
- WS: hasta 10 conexiones simultáneas en Starter; más en Growth

### Alchemy
- HTTP: 60 CU por `eth_getLogs`, 10 CU por `eth_getBlockNumber`, 25 CU por `eth_call`
- WS: Smart WebSockets incluidos; push real-time blocks/logs

### dRPC
- HTTP/WS: $6/1M requests flat; Growth tier 5.000 RPS
- WS: soportado pero con ~2s de latencia `eth_subscribe` (validado en benchmarks 2026)

## Presupuesto de Requests por Época

### Pre-L2 (referencia histórica — block < 55,577,490)
```
Block time: ~3s
POLLING_INTERVAL_MS: 4_000
GETLOGS_BATCH_SIZE:  200n
```

| Operación | Frecuencia | Req/día estimado |
|-----------|-----------|-----------------|
| getLogs polling (steady) | 1 req/4s | ~21.600 |
| getBlockNumber (watchdog) | 1 req/60s | ~1.440 |
| Operator txs | Variable | ~5.000 |
| getTransactionReceipt | 1 por tx | ~5.000 |
| Nonce queries | 1 por tx | ~5.000 |
| **Total estimado** | | **~38.000** |

### Post-L2 (block ≥ 55,577,490 mainnet / ≥ 45,528,550 Saigon)
```
Block time: ~250ms
POLLING_INTERVAL_MS: 1_000
GETLOGS_BATCH_SIZE:  2000n  (paid RPC — misma cobertura temporal, 1/10 requests)
```

| Operación | Frecuencia | Req/día estimado |
|-----------|-----------|-----------------|
| getLogs polling (steady) | 1 req/1s | ~86.400 |
| getBlockNumber (watchdog) | 1 req/10s | ~8.640 |
| Operator txs | Variable | ~5.000 |
| getTransactionReceipt | 1 por tx | ~5.000 |
| Nonce queries | 1 por tx | ~5.000 |
| **Total estimado** | | **~110.040** |

**Por qué no más rápido que 1s/poll**: 250ms saturaría el budget con múltiples consumidores. 1s = 4 bloques/ciclo, ~86.400 req/día; ~29% del budget Chainstack free tier (3M). Margen aceptable.

**Con batchSize = 2000n**: en catch-up, cada request cubre ~8 min de historia L2 (2000 × 0.25s). En steady, solo ~4 bloques por ciclo → 1 getLogs por poll. La clave es que paid RPCs OP Stack soportan hasta 10.000n; 2000n es conservador.

## Estrategia WS

Límites típicos post-L2 (por proveedor, verificar en dashboard):
- Suscripciones simultáneas: 3 (Vault + VRF + watchdog heartbeat) — bien dentro de cualquier límite
- Reconexiones/día: conservar ≤ 50 (max 5 intentos × posibles incidentes/día)

```ts
// Suscripciones activas típicas en CryptoDuels
// 1. Vault contract events (eth_subscribe logs) = 1 sub
// 2. VRF Coordinator events (eth_subscribe logs) = 1 sub
// 3. watchBlocks heartbeat (eth_subscribe newHeads) = 1 sub
// Total: 3 suscripciones simultáneas
```

## Headers y Autenticación

```ts
// HTTP con proveedor (Chainstack/Alchemy/dRPC)
// Autenticación típica vía URL (no header) — compatibles con viem webSocket()
// Ejemplo Chainstack: wss://ronin-mainnet.core.chainstack.com/<api-key>
// Ejemplo Alchemy: wss://ronin-mainnet.g.alchemy.com/v2/<api-key>

// HTTP viem (header auth si el proveedor lo requiere)
transport: http(process.env.RONIN_RPC_URL!, {
  fetchOptions: { headers: { 'x-api-key': process.env.RONIN_API_KEY! } },
})

// WS viem — NO hay soporte nativo de headers en viem webSocket()
// Solución: embeber key en URL (Chainstack/Alchemy/dRPC lo soportan vía URL)
// Alternativa: custom transport — ver custom-ws-transport.md
```
