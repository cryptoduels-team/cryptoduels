# Connection Lifecycle — Implementation Details

> Parent: [SKILL.md](../SKILL.md) § Connection Lifecycle, Player Session Map, Heartbeat

## AuthenticatedWebSocket Interface

```typescript
interface AuthenticatedWebSocket extends WebSocket {
  address?: string;
  authenticated: boolean;
  connectedAt: number;
  isAlive: boolean;
  authTimeout?: NodeJS.Timeout;
  rateLimitViolations: number;
}
```

## Connection Handler

```typescript
wss.on("connection", (ws: AuthenticatedWebSocket, request: IncomingMessage) => {
  ws.authenticated = false;
  ws.connectedAt = Date.now();
  ws.isAlive = true;
  ws.rateLimitViolations = 0;

  // ALWAYS register error handler — without it, errors crash the process
  ws.on("error", (err) => {
    console.error(`[ws] Socket error for ${ws.address ?? "unknown"}:`, err.message);
  });

  ws.on("pong", () => { ws.isAlive = true; });

  // Auth timeout: 10s to authenticate or get kicked
  ws.authTimeout = setTimeout(() => {
    if (!ws.authenticated) {
      ws.close(4001, "Auth timeout");
    }
  }, 10_000);

  // Send nonce for SIWE
  const nonce = generateNonce();
  ws.send(JSON.stringify({ type: "nonce", nonce }));

  ws.on("message", (data: Buffer) => {
    if (!ws.authenticated) {
      handleAuthMessage(ws, data, nonce);
      return;
    }
    handleMessage(ws, data);
  });

  ws.on("close", () => {
    if (ws.authTimeout) clearTimeout(ws.authTimeout);
    if (ws.address) {
      removeSession(ws.address);
      matchmakingQueue.removePlayer(ws.address);
    }
  });
});
```

**Critical rule**: Reject ALL non-auth messages until `ws.authenticated === true`.

## Player Session Map

```typescript
// apps/worker/src/ws/sessions.ts
const sessions = new Map<string, AuthenticatedWebSocket>();

function registerSession(address: string, ws: AuthenticatedWebSocket): void {
  const existing = sessions.get(address);
  if (existing && existing.readyState === WebSocket.OPEN) {
    existing.close(4002, "New session opened");
  }
  sessions.set(address, ws);
}

function removeSession(address: string): void {
  sessions.delete(address);
}

function notifyPlayer(address: string, payload: object): boolean {
  const ws = sessions.get(address);
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(payload));
  return true;
}

function notifyPlayers(addresses: string[], payload: object): void {
  const msg = JSON.stringify(payload);
  for (const addr of addresses) {
    const ws = sessions.get(addr);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function getSession(address: string): AuthenticatedWebSocket | undefined {
  return sessions.get(address);
}

function getOnlineCount(): number {
  return sessions.size;
}
```

**1 session per address** — if a player reconnects, the previous session closes with code 4002. Stringify once in `notifyPlayers` to avoid repeated serialization.

## Heartbeat (Ping/Pong)

```typescript
const HEARTBEAT_INTERVAL = 30_000; // 30s

const heartbeatTimer = setInterval(() => {
  for (const ws of sessions.values()) {
    if (!ws.isAlive) {
      ws.terminate();
      if (ws.address) removeSession(ws.address);
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL);
```

- Server sends ping (opcode 0x9), browser responds with pong automatically (WS spec)
- 1 missed pong = `terminate()` — conservative, detects zombies fast
- `clearInterval(heartbeatTimer)` on server shutdown
- Browsers CANNOT send protocol-level pings — only the server initiates them

## SIWE Auth Handler

```typescript
async function handleAuthMessage(ws: AuthenticatedWebSocket, data: Buffer, expectedNonce: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(data.toString()); } catch { return; }

  const result = AuthMessage.safeParse(parsed);
  if (!result.success) { ws.close(4001, "Invalid auth message"); return; }

  try {
    const address = await verifySiwe(result.data.message, result.data.signature, expectedNonce);
    ws.authenticated = true;
    ws.address = address.toLowerCase();
    if (ws.authTimeout) clearTimeout(ws.authTimeout);
    registerSession(ws.address, ws);
    ws.send(JSON.stringify({ type: "auth_success", address: ws.address }));
  } catch (err) {
    ws.close(4001, "Authentication failed");
  }
}
```

**ChainId validation**: 2020 (mainnet) or 202601 (Saigon) — per config.
