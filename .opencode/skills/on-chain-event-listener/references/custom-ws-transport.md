# Custom WebSocket Transport con X-API-Key Header

## El problema

viem's `webSocket()` transport no expone un parámetro `headers` para el handshake WebSocket inicial. El header `x-api-key` de Sky Mavis debe ir en el HTTP upgrade request (handshake), no en los mensajes WebSocket.

## Opción 1: API key en URL (más simple)

Algunos proveedores permiten autenticación via URL:
```
wss://provider.com/rpc?api_key=YOUR_KEY
wss://provider.com/YOUR_KEY
```

Chainstack, dRPC y Moralis típicamente usan este patrón. Verificar en la documentación del proveedor específico.

```ts
const transport = webSocket(`wss://chainstack-endpoint.com/${process.env.CHAINSTACK_KEY}`)
```

## Opción 2: Custom Transport wrapper

Si el proveedor requiere un header en el handshake WS y no acepta auth por URL, crear un transport custom que use `ws` (el paquete nativo del worker) directamente:

```ts
import WebSocket from 'ws'
import { custom, type Transport } from 'viem'
import { rpc } from 'viem/utils'

// NOTA: Este patrón requiere implementar el JSON-RPC handler completo.
// Es complejo. Preferir proveedor que acepte auth por URL.

function roninWebSocketTransport(wsUrl: string, apiKey: string): Transport {
  return custom({
    async request({ method, params }) {
      // Crear conexión WS con header custom
      const ws = new WebSocket(wsUrl, {
        headers: { 'x-api-key': apiKey }
      })

      return new Promise((resolve, reject) => {
        ws.once('open', () => {
          const id = Math.random()
          ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
          ws.once('message', (data) => {
            const response = JSON.parse(data.toString())
            ws.close()
            if (response.error) reject(new Error(response.error.message))
            else resolve(response.result)
          })
        })
        ws.once('error', reject)
      })
    }
  })
}
```

**Problema**: este approach crea una conexión WS nueva por cada request (no reusable) y no soporta `eth_subscribe`. No es viable para event listening.

## Opción 3: Proxy local (más robusto)

Levantar un proxy WS local que añade el header y forwardea al RPC de Sky Mavis:

```ts
// proxy-ws.ts — ejecutar como proceso separado o como parte del worker init
import { createServer } from 'http'
import { WebSocketServer, WebSocket } from 'ws'

const UPSTREAM_WS = 'wss://api-gateway.skymavis.com/rpc/socket'
const API_KEY = process.env.RONIN_API_KEY!

const proxyServer = createServer()
const wss = new WebSocketServer({ server: proxyServer })

wss.on('connection', (clientWs) => {
  // Conectar al upstream con el header
  const upstreamWs = new WebSocket(UPSTREAM_WS, {
    headers: { 'x-api-key': API_KEY }
  })

  upstreamWs.on('message', (data) => clientWs.send(data))
  upstreamWs.on('close', () => clientWs.close())
  clientWs.on('message', (data) => upstreamWs.send(data))
  clientWs.on('close', () => upstreamWs.close())
})

proxyServer.listen(8545, '127.0.0.1')
// Ahora viem conecta a: wss://127.0.0.1:8545 (sin auth requerida localmente)
```

## Recomendación para CryptoDuels

En orden de preferencia:
1. **Chainstack o dRPC** — autenticación via URL, sin necesidad de headers custom
2. **Sky Mavis con proxy local** — si se queda con Sky Mavis antes de la deprecación
3. **Custom transport** — solo para HTTP (no WS), donde `fetchOptions.headers` funciona nativamente en viem

Para el HTTP client (backfill, getLogs), usar `fetchOptions` que sí funciona:

```ts
const httpClient = createPublicClient({
  chain: roninChain,
  transport: http(process.env.RONIN_RPC_URL!, {
    fetchOptions: {
      headers: { 'x-api-key': process.env.RONIN_API_KEY! }
    }
  })
})
```
