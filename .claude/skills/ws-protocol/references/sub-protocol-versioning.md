# Sub-Protocol Versioning

CryptoDuels usa el header `Sec-WebSocket-Protocol` para versionar el contrato WS (independiente de la app version). Esto permite romper el protocolo en mayores sin desconectar clientes viejos abruptamente.

**Patron** (RFC 6455 + WHATWG WebSockets):

```typescript
// Client (apps/web/src/wallet/ws-client.ts)
const ws = new WebSocket(WS_URL, ["cryptoduels-v2", "cryptoduels-v1"]);
// Server picks first supported, exposes via ws.protocol
console.log(ws.protocol); // "cryptoduels-v2" or "cryptoduels-v1"

// Server (apps/worker/src/ws/upgrade-handler.ts)
const SUPPORTED_PROTOCOLS = ["cryptoduels-v2", "cryptoduels-v1"];

server.on("upgrade", (req, socket, head) => {
  const requested = (req.headers["sec-websocket-protocol"] ?? "")
    .split(",").map(p => p.trim());
  const selected = requested.find(p => SUPPORTED_PROTOCOLS.includes(p));

  if (requested.length && !selected) {
    // Cliente pidio protocolos pero ninguno es soportado — fail handshake
    socket.write("HTTP/1.1 426 Upgrade Required\r\n" +
                 `Sec-WebSocket-Protocol: ${SUPPORTED_PROTOCOLS.join(", ")}\r\n\r\n`);
    socket.destroy();
    return;
  }

  // ws library reads this from req — pasa selected via 4to arg de handleUpgrade
  wss.handleUpgrade(req, socket, head, (ws) => {
    // ws.protocol === selected (echo automatico via Sec-WebSocket-Protocol response header)
    wss.emit("connection", ws, req, { protocol: selected });
  });
});
```

**Reglas:**
- **Cliente**: lista en orden de preferencia (mas nueva primero)
- **Servidor**: selecciona la primera que soporta de la lista del cliente
- **WHATWG strict client check**: si el cliente envia protocolos pero el servidor no responde con uno valido, el browser **falla el handshake** — esto es deseado, evita que el cliente piense que esta hablando v2 cuando el server solo entiende v1
- **Mismatch**: HTTP `426 Upgrade Required` + header `Sec-WebSocket-Protocol` con las versiones soportadas (algunos browsers no leen 426, pero proxies y herramientas si)
- **Naming**: usar formato `cryptoduels-vN` (reverse-domain opcional para evitar colisiones publicas; CryptoDuels no expone API publica entonces el namespace privado basta)

**Cuando bumpear version**:
- Cambio breaking en envelope de mensajes (ver `message-protocol-design`)
- Cambio en flow de auth (ej. SIWE → WebAuthn)
- Cambio de close codes con semantica diferente

**Cuando NO bumpear**:
- Nuevos `type` de mensajes aditivos (cliente viejo los ignora con default case)
- Nuevos campos opcionales en payloads existentes (Zod `.optional()`)

---

## Anti-Patrón: Subprotocolo como Gate de Auth

**NUNCA usar `ws.protocol` (el subprotocolo negociado) para determinar si aplicar autenticación o qué hook de auth correr.** CVE-2026-35523 (strawberry-graphql, abr-2026) demostró exactamente este fallo: el handler del subprotocolo legacy no verificaba que se hubiera completado el handshake de init, permitiendo saltar el hook `on_ws_connect` completamente.

**El patrón incorrecto:**

```typescript
// ❌ MAL — gate de auth basado en subprotocolo
wss.on("connection", (ws) => {
  if (ws.protocol === "cryptoduels-v2") {
    handleAuthV2(ws); // nuevo flujo
  } else {
    // ❌ Asume que v1 no necesita re-auth o tiene flujo más laxo
    handleAuthV1Legacy(ws);
  }
});
```

**El patrón correcto:**

```typescript
// ✅ BIEN — auth siempre post-connect, subprotocolo solo para mensaje envelope/versioning
wss.on("connection", (ws) => {
  // Auth SIWE identica para TODOS los subprotocolos
  startAuthFlow(ws); // siempre; sin excepción por subprotocolo
});

function handleMessage(ws: AuthenticatedWebSocket, raw: string) {
  if (!ws.authenticated) {
    handleAuthMessage(ws, raw);
    return;
  }
  // Aqui SÍ se puede usar ws.protocol para decidir cómo parsear el envelope
  if (ws.protocol === "cryptoduels-v2") { /* ... */ }
  else { /* v1 fallback */ }
}
```

**Regla**: el subprotocolo informa el *formato de los mensajes*, NUNCA el *nivel de seguridad aplicado*. Un cliente que negocie `cryptoduels-v1` recibe exactamente el mismo challenge SIWE que uno con `cryptoduels-v2`.
