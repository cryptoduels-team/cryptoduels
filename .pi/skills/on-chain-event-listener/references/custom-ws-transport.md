# WS con API key: lo que hace el repo y qué hacer si tu proveedor exige header

> Verificado: 2026-11-17 contra `apps/worker/src/operator/clients.ts` (`buildWsUrl`). Skynet/Sky Mavis RPC está retirada; los providers vigentes están en https://docs.roninchain.com/developers/tools/node-providers

## Lo que hay implementado (y basta en la mayoría de casos)

viem `webSocket()` no expone `headers` para el handshake. La solución del repo es la estándar del sector (Alchemy/QuickNode/Infura): **la key va en la URL**.

```ts
// operator/clients.ts
export function buildWsUrl(wsUrl: string, apiKey: string): string {
  if (!apiKey) return wsUrl;
  const separator = wsUrl.includes('?') ? '&' : '?';
  return `${wsUrl}${separator}apiKey=${encodeURIComponent(apiKey)}`;
}

if (cfg.roninWsUrl?.startsWith('wss://')) {
  wsPublicClient = createPublicClient({
    chain,
    transport: webSocket(buildWsUrl(cfg.roninWsUrl, cfg.roninWsApiKey ?? '')),
  }) as PublicClient;
}
```

Notas:
- `encodeURIComponent` no es opcional: una key con `+/=` sin codificar rompe la query.
- `wss://` obligatorio en `createClients()`; un `ws://` deja `wsPublicClient` en `null` y el worker arranca en polling sin avisar más que el log `events:polling_started`.
- HTTP sí acepta headers: `http(url, { fetchOptions: { headers: { 'x-api-key': key } } })`, y desde viem 2.57.17 se respeta también como `Headers` o array de tuplas (https://github.com/wevm/viem/pull/5404).

## Opción B: proxy local que inyecta el header

Solo si el proveedor **rechaza** auth por URL. Un `ws` proxy en loopback añade el header y reenvía; viem conecta a `ws://127.0.0.1`.

```ts
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

const upstreamUrl = process.env.RONIN_WS_URL!;      // sin key
const apiKey = process.env.RONIN_WS_API_KEY!;

const server = createServer();
const wss = new WebSocketServer({ server });

wss.on('connection', (client) => {
  const upstream = new WebSocket(upstreamUrl, { headers: { 'x-api-key': apiKey } });
  upstream.on('message', (d) => client.send(d));
  upstream.on('close', () => client.close());
  client.on('message', (d) => upstream.send(d));
  client.on('close', () => upstream.close());
  upstream.on('error', () => client.close());
});

server.listen(8546, '127.0.0.1');
```

Coste: un proceso más que vigilar, un hop de latencia y una superficie nueva (no lo expongas fuera de loopback). A cambio no tocas viem.

Aviso de seguridad del propio `ws`: el flood de frames Ping podía agotar memoria hasta `maxPendingAutoPongs` (8.23.0, https://github.com/websockets/ws/releases/tag/8.23.0). Esto afecta al **servidor** WS del worker (`ws 8.22.2`), no al cliente de este proxy, pero si acabas sirviendo WS propio, el pin importa — ver skill `ws-protocol`.

## Opción C: no lo hagas — `custom()` transport a mano

El patrón "una conexión nueva por request" que circula por ahí no sirve: no soporta `eth_subscribe`, no es reutilizable y multiplica handshakes. Si viem no puede hablar con el proveedor, cambia de proveedor antes que escribir un transport JSON-RPC completo con gestión de ids, backpressure y reconexión.
