# WebSocket Rate Limiting — Token Bucket Implementation

Full implementation of per-connection rate limiting with token bucket algorithm.

## Token Bucket per Connection

```typescript
interface TokenBucket {
  tokens: number;
  capacity: number;
  refillRate: number; // tokens per second
  lastRefill: number; // timestamp
}

const RATE_LIMITS: Record<string, { capacity: number; refillRate: number }> = {
  join_queue: { capacity: 3, refillRate: 1 },
  cancel_queue: { capacity: 3, refillRate: 1 },
  _default: { capacity: 10, refillRate: 5 },
};

const buckets = new WeakMap<AuthenticatedWebSocket, Map<string, TokenBucket>>();

function checkRateLimit(ws: AuthenticatedWebSocket, messageType?: string): boolean {
  const type = messageType ?? "_default";
  const config = RATE_LIMITS[type] ?? RATE_LIMITS._default;

  let wsBuckets = buckets.get(ws);
  if (!wsBuckets) { wsBuckets = new Map(); buckets.set(ws, wsBuckets); }

  let bucket = wsBuckets.get(type);
  const now = Date.now();
  if (!bucket) {
    bucket = { tokens: config.capacity, capacity: config.capacity, refillRate: config.refillRate, lastRefill: now };
    wsBuckets.set(type, bucket);
  }

  // Refill
  const elapsed = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(bucket.capacity, bucket.tokens + elapsed * bucket.refillRate);
  bucket.lastRefill = now;

  if (bucket.tokens < 1) {
    sendError(ws, "RATE_LIMITED");
    ws.rateLimitViolations++;
    if (ws.rateLimitViolations >= 3) {
      ws.close(4003, "Rate limit exceeded");
    }
    return false;
  }

  bucket.tokens--;
  return true;
}
```

## Rate Limit Table

| Message Type | Capacity | Refill/sec |
|-------------|----------|-----------|
| `join_queue` | 3 | 1 |
| `cancel_queue` | 3 | 1 |
| Other | 10 | 5 |

## Rules

- 3 rate-limit violations → `ws.close(4003)` (persistent abuse)
- Max connections per IP: 3 (enforced in upgrade handler)
- Max connections per address: 1 (enforced in session map)
- `WeakMap` for buckets — auto-cleanup when socket is GC'd

## Upgrade Handler with Connection Limits

```typescript
const connectionsByIp = new Map<string, number>();
const MAX_CONNECTIONS_PER_IP = 3;

server.on("upgrade", (request, socket, head) => {
  socket.on("error", console.error);

  const ip = request.socket.remoteAddress ?? "unknown";
  const currentCount = connectionsByIp.get(ip) ?? 0;

  if (currentCount >= MAX_CONNECTIONS_PER_IP) {
    socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
    socket.destroy();
    return;
  }

  connectionsByIp.set(ip, currentCount + 1);

  wss.handleUpgrade(request, socket, head, (ws) => {
    // Decrement on close
    ws.on("close", () => {
      const count = connectionsByIp.get(ip) ?? 1;
      if (count <= 1) connectionsByIp.delete(ip);
      else connectionsByIp.set(ip, count - 1);
    });
    wss.emit("connection", ws, request);
  });
});
```

Full SIWE auth handshake with origin validation: see `references/siwe-auth-flow.md`.
