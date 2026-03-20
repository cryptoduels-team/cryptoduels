# Ronin RPC Rate Limits y Estrategia de Throttling

## Límites oficiales (Sky Mavis / Ronin RPC)

### WebSocket (WS)
| Límite | Valor |
|--------|-------|
| Requests por segundo | 10 req/s |
| Suscripciones simultáneas | 100 subs/día |
| Suscripciones activas por conexión | No documentado (asumir ~10) |

### HTTP
| Límite | Valor |
|--------|-------|
| Requests por segundo | 100 req/s |
| Requests por día | 140.000 req/día |

### Notas
- WS requiere permiso explícito en Ronin Developer Console (App Permission → Ronin WebSocket → Request Access)
- WS requiere API key (`x-api-key` header)
- Sky Mavis está deprecando Skynet → migrar a proveedores alternativos en producción
- Endpoints públicos (sin API key): NO usar en producción

## Endpoints

### Sky Mavis (en proceso de deprecación)
```
HTTP mainnet:   https://api.roninchain.com/rpc
HTTP Saigon:    https://api-gateway.skymavis.com/rpc/testnet
WS mainnet:     wss://api-gateway.skymavis.com/rpc/socket
WS Saigon:      wss://api-gateway.skymavis.com/rpc/testnet-socket
```

### Alternativas recomendadas (post-Skynet)
| Proveedor | Ronin | Saigon | WS | Notas |
|-----------|-------|--------|----|-------|
| Chainstack | ✅ | ✅ | ✅ | Free tier disponible |
| dRPC | ✅ | ✅ | ? | Globalmente distribuido |
| Moralis | ✅ | ✅ | ? | Archive nodes, free tier |
| Tatum | ✅ | ✅ | ✅ | 200+ RPS en Business Plan |

## Presupuesto de Requests (140k/día HTTP)

Con el worker de CryptoDuels:

| Operación | Frecuencia | Req/día estimado |
|-----------|-----------|-----------------|
| getLogs polling (steady) | 1 req/4s | ~21.600 |
| getBlockNumber (watchdog) | 1 req/60s | ~1.440 |
| Operator txs (sendRawTransaction) | Variable (duelos) | ~5.000 estimado |
| getTransactionReceipt (confirmaciones) | 1 por tx | ~5.000 estimado |
| Nonce queries (eth_getTransactionCount) | 1 por tx | ~5.000 estimado |
| **Total estimado** | | **~38.000 (~27% del límite)** |

Margen de seguridad: 73%. Si el volumen aumenta, aumentar `batchSize` (menos requests de getLogs) o usar WS puro.

## Cálculo de pollingInterval

Para no superar los 100 req/s con HTTP:
- Un poll de getLogs = 1 req (+ 1 getBlockNumber = 2 req total por ciclo)
- `pollingInterval = 4000ms` → 0.5 ciclos/s → 1 req/s por polling
- Muy conservador — dejar headroom para operator txs

Con `batchSize = 500n` y blocks a 3s/bloque:
- Procesas hasta 500 bloques en un request
- En catch-up mode: 500 × 3s = 1500s de historia por request
- En steady mode: solo 1-2 bloques por poll cycle → el batch nunca se llena

## Estrategia WS (10 req/s, 100 subs/día)

El límite de "100 subs/día" es ambiguo — probablemente significa reconexiones/día, no suscripciones concurrentes.

Con reconect strategy conservador (max 5 intentos por incidente, varios incidentes/día):
- Máx ~50 reconexiones/día → bien dentro del límite
- Si el WS cae frecuentemente → investigar causa raíz, no solo reintentar

Suscripciones activas típicas en CryptoDuels:
1. Vault contract events (`eth_subscribe logs`) = 1 sub
2. VRF contract events (`eth_subscribe logs`) = 1 sub
3. watchBlocks heartbeat = 1 sub
**Total: 3 suscripciones simultáneas** — muy por debajo de cualquier límite razonable.

## Headers requeridos

```ts
// HTTP con Sky Mavis
fetchOptions: {
  headers: { 'x-api-key': process.env.RONIN_API_KEY }
}

// WS con Sky Mavis — NO hay soporte nativo de headers en viem webSocket()
// Opciones:
// 1. Embeber key en URL (si el proveedor lo soporta): wss://...?api_key=XXX
// 2. Custom transport (ver custom-ws-transport.md)
// 3. Usar proveedor que autentique por URL (Chainstack, dRPC, Moralis)
```
