# Delivery Semantics — Implementation Details

> Parent: [SKILL.md](../SKILL.md) § Delivery Semantics

WebSocket messages are **fire-and-forget** by default — the transport provides no acknowledgment mechanism. This means native delivery is **at-most-once**: if the client is disconnected or the message is lost in transit, the server has no way to know.

For non-critical messages (queue position updates, heartbeats), at-most-once is acceptable. For **critical messages** that affect player funds or duel outcomes, we layer acknowledgments on top of the transport.

## Mechanism: correlationId + Client ACK

```typescript
// Server sends critical message with correlationId
notifyPlayer(address, {
  type: "duel_resolved",
  correlationId: "dr_abc123",  // unique per message
  data: { duelId, winner, prize },
});

// Client must respond with ACK
// { type: "ack", correlationId: "dr_abc123" }

// Server tracks pending ACKs — if no ACK within timeout, re-send
```

**Flow:**
1. Server sends message with `correlationId` (UUID or prefixed ID)
2. Server stores message in `pendingAcks` map with timestamp
3. Client receives message, processes it, sends `{ type: "ack", correlationId }`
4. Server receives ACK → removes from `pendingAcks`
5. If no ACK within timeout (e.g., 5s) → server re-sends the message (becomes **at-least-once**)
6. Client deduplicates by `correlationId` using a seen-set with TTL → effectively **exactly-once** from the client's perspective

## Delivery Guarantee Table

| Message Type | Guarantee | ACK Required | Rationale |
|-------------|-----------|-------------|-----------|
| `duel_resolved` | Exactly-once (via dedup) | Yes | Player must know result + prize. Missed = confused user, support tickets |
| `balance_update` | Exactly-once (via dedup) | Yes | Incorrect balance display causes trust issues and bad UX |
| `duel_created` | Exactly-once (via dedup) | Yes | Player must know their duel started. Missed = thinks they're still in queue |
| `queue_update` | At-most-once | No | Informational — next update overwrites anyway |
| `heartbeat` (pong) | At-most-once | No | Protocol-level, handled by WS spec |
| `error` | At-most-once | No | Best-effort notification; client retries the action if needed |
| `auth_success` | At-most-once | No | If missed, auth timeout fires and client reconnects |

## Client-Side Deduplication

The client maintains a `Set<string>` of recently seen `correlationId` values with a TTL (e.g., 60s). If a message arrives with a `correlationId` already in the set, it is silently dropped (already processed). This converts at-least-once server delivery into effectively exactly-once processing.

```typescript
// Client pseudocode
const seenIds = new Map<string, number>(); // correlationId → timestamp

function onMessage(msg: ServerMessage) {
  if (msg.correlationId) {
    if (seenIds.has(msg.correlationId)) return; // duplicate — skip
    seenIds.set(msg.correlationId, Date.now());
    ws.send(JSON.stringify({ type: "ack", correlationId: msg.correlationId }));
  }
  processMessage(msg);
}

// Periodic cleanup of expired entries
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [id, ts] of seenIds) {
    if (ts < cutoff) seenIds.delete(id);
  }
}, 30_000);
```

## Server-Side Retry

```typescript
const pendingAcks = new Map<string, { message: object; address: string; sentAt: number; retries: number }>();
const ACK_TIMEOUT = 5_000;
const MAX_RETRIES = 3;

function sendWithAck(address: string, payload: object & { correlationId: string }): void {
  notifyPlayer(address, payload);
  pendingAcks.set(payload.correlationId, {
    message: payload,
    address,
    sentAt: Date.now(),
    retries: 0,
  });
}

// Periodic check for unacknowledged messages
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of pendingAcks) {
    if (now - entry.sentAt > ACK_TIMEOUT) {
      if (entry.retries >= MAX_RETRIES) {
        pendingAcks.delete(id); // give up — player will recover on reconnect
        continue;
      }
      entry.retries++;
      entry.sentAt = now;
      notifyPlayer(entry.address, entry.message);
    }
  }
}, 2_000);
```

On reconnect, the server should re-send any pending ACK messages for the player's address (state recovery).
