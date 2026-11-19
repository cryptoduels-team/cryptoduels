# event-driven-architecture — reference material

## 17. Event Sourcing Pattern

CryptoDuels already does implicit event sourcing: the worker reconstructs duel state from on-chain events at startup. This section formalizes that pattern.

### The Blockchain IS the Event Log

In traditional event sourcing, you build and maintain an event store. CryptoDuels has one for free: **the Ronin blockchain**. Every state change is already recorded as an immutable, ordered, timestamped event:

| On-chain event    | State change                                      |
|-------------------|----------------------------------------------------|
| `Deposited`       | Player balance increases                           |
| `Withdrawn`       | Player balance decreases                           |
| `DuelCreated`     | New duel enters PENDING state, escrow locked       |
| `DuelResolved`    | Winner credited, loser debited, duel finalized     |
| `DuelCancelled`   | Escrow returned, duel removed                      |

These events are the **single source of truth**. The worker's in-memory state (balance cache, activeDuels map) is a **projection** -- a materialized view derived by replaying events.

### Benefits of Formalizing

1. **Audit trail** -- every fund movement and duel outcome is permanently recorded on-chain with block number, timestamp, and tx hash. No separate audit log needed.
2. **Replay for debugging** -- reproduce any bug by replaying events from a specific block range. "What happened to duel X?" -> replay `DuelCreated` through `DuelResolved` for that `duelId`.
3. **Deterministic state reconstruction** -- given the same sequence of events, the worker always produces the same state. No hidden state, no "it works on my machine."
4. **Duel history** -- player match history, win/loss records, and balance history are all derivable from the event log without any additional storage.

### Implementation: Checkpoint + Replay

The worker does NOT replay from genesis every time. It stores processed events with their resulting state changes and replays from a checkpoint:

```
Blockchain (event log)
  Block 1000: Deposited(alice, 10 USDC)
  Block 1001: Deposited(bob, 10 USDC)
  Block 1002: DuelCreated(duel-1, alice, bob, 5)
  Block 1003: DuelResolved(duel-1, alice, 9.5)       <- checkpoint here
  Block 1004: Deposited(carol, 20 USDC)              <- replay from here
  Block 1005: DuelCreated(duel-2, alice, carol, 5)

Worker state after replay:
  balances: { alice: 14.5, bob: 5, carol: 15 }
  activeDuels: { duel-2: PENDING }
```

Each processed event is stored with:
- `txHash:logIndex` -- dedup key
- `blockNumber` -- ordering and checkpoint reference
- `eventName` + `args` -- the event data
- `stateChange` -- what changed in the projection (optional, useful for debugging)

### Don't Over-Engineer

This is **event sourcing lite**, not a full CQRS+ES framework:

| Full event sourcing (overkill)             | CryptoDuels approach (pragmatic)                |
|--------------------------------------------|-------------------------------------------------|
| Custom event store database                | Blockchain IS the event store                   |
| Event versioning and schema evolution      | ABI is the schema; immutable once deployed      |
| Snapshotting projections to DB             | Checkpoint block number + in-memory rebuild     |
| Multiple projections from same events      | One projection: the worker's in-memory state    |
| Command-event separation with saga orchestration | Simple command handlers that emit domain events |

The blockchain gives us immutability, ordering, and durability for free. Don't rebuild what already exists.

### Cross-References

| Skill | Relationship |
|-------|-------------|
| `duel-state-recovery` | Implements the actual replay logic at startup |
| `on-chain-event-listener` | Captures raw events from the blockchain (the CDC layer) |
| `event-driven-architecture` section 8 | Event sourcing lite (the lightweight version documented above) |

## 18. Reference Map

| Related skill / file                  | Relationship                                                    |
|---------------------------------------|-----------------------------------------------------------------|
| `on-chain-event-listener`            | Captures raw blockchain events that the bridge consumes         |
| `state-machine-patterns`              | Duel state machine sits inside the `Duel*` event handlers       |
| `ws-protocol`                         | WS notifications are the primary side effect of domain events   |
| `concurrency-patterns`                | Mutex per player protects commands from concurrent emissions    |
| `operator-wallet-management`          | `PlayerMatched` handler uses the operator nonce queue           |
| `redis-patterns`                      | Redis data structures for pub/sub coordination (multi-worker)   |
| `apps/worker/src/infra/event-bus.ts`  | TypedEventBus implementation — DomainEvents, bus, error handling|
| `apps/worker/src/events/`             | Bridge, handlers, and VrfTimeoutMonitor implementation          |
| `apps/worker/src/events/commands/`       | CQRS command handlers                                              |
| `apps/worker/src/infra/pubsub.ts`        | RedisPubSub — typed pub/sub with fail-closed, instance filter      |
| `apps/worker/src/infra/redis-pubsub.ts`  | PubSubCoordinator — cross-worker notification bridge             |
| `apps/worker/src/matchmaking/congestion.ts` | SLO-based congestion alert system                  |
| `apps/worker/src/infra/redis.ts`       | Separate subscriber/publisher clients (ioredis limitation)    |

---

## 19. Pub/Sub Cross-Worker

When the worker runs multiple instances behind Railway's load balancer, a player's WS session may connect to instance A while a duel resolves on instance B. Redis pub/sub bridges this gap: instance B publishes a notification, instance A receives it and delivers to the player's WS connection.

### Architecture

Two distinct abstraction layers:

| Layer | File | Responsibility | Client type |
|-------|------|----------------|-------------|
| `RedisPubSub` (low-level) | `src/infra/pubsub.ts` | Generic typed message passing per-channel, instance-aware self-filtering, degraded mode | Dedicated `pubClient` + `subClient` |
| `PubSubCoordinator` (high-level) | `src/infra/redis-pubsub.ts` | WS notification routing: local delivery vs Redis broadcast, player lifecycle subscribe/unsubscribe | Dedicated `subscriber` + `publisher` + `ISessionManager` |

### Channels

| Channel | Type | Purpose |
|---------|------|---------|
| `worker:notify:{address}` | Per-player | Route WS notifications to the worker instance where the player's session lives |
| `worker:broadcast` | Global | Cross-instance coordination (shutdown signals, cache invalidation, future events) |
| `cryptoduels:mm:notifications` | Matchmaking | Multi-worker matchmaking sync (SLO alerts, congestion warnings) |

### Instance-Aware Self-Filtering (`RedisPubSub` — `src/infra/pubsub.ts`)

Messages include an `instanceId` field. When a worker publishes to a channel, all instances (including the publisher) receive the message. The subscriber discards any message where `instanceId === ownInstanceId`.

```typescript
// Message shape
interface PubSubMessage {
  readonly instanceId?: string;  // required for self-filtering
  readonly type: string;
  readonly [key: string]: unknown;
}

// Self-message filter in onMessage()
if (message.instanceId && message.instanceId === this.ownInstanceId) {
  return;  // discard
}
```

This prevents: self-echo, double notifications, and unnecessary handler invocations.

### Degraded Mode / Fail-Closed (`RedisPubSub`)

The `RedisPubSub` class detects Redis outages and manages a `degraded` flag:

- **Detection**: subscribes and catches errors on the sub client; also checks `_unavailable` for test mocks
- **Recovery**: listens for `reconnect` event on sub client, re-subscribes to all channels
- **Effect on publish**: in degraded mode, `publish()` logs a warning and returns immediately (no throw, no retry)
- **Effect on subscribe**: if subscribe rejects, `degraded` becomes true via `queueMicrotask`

```typescript
// Destructured error handler
subClient.on('error', () => { this.degraded = true; });
subClient.on('reconnect', () => {
  this.degraded = false;
  for (const ch of this.subscribedChannels) {
    void this.subClient.subscribe(ch);
  }
});

// Publish degrades gracefully
async publish(channel: string, message: PubSubMessage) {
  if (this.degraded) {
    logger.error('pubsub:degraded_publish', { channel });
    return;  // no throw, no retry
  }
  try {
    await this.pubClient.publish(channel, JSON.stringify(message));
  } catch {
    logger.error('pubsub:publish_error', { channel });
  }
}
```

`isDegraded()` returns `true` when `degraded === true`. Callers (matchmaking tick) check this flag before calling `tryMatch()` — if degraded, matchmaking stops pairing until recovery.

**FC.1: Fail-closed** — when pub/sub is degraded, matchmaking does NOT call `tryMatch()`. Players remain in queue, no new duels are created via multi-worker coordination. This prevents inconsistent state.

**FC.3: No queue cleanup on destroy** — `pubsub.destroy()` only cleans pub/sub resources (unsubscribe, quit clients). It does NOT clear matchmaking queues — queue management lives in the matchmaking layer.

**FC.4: Delivery is at-most-once, by design** — Redis pub/sub drops a message forever if the subscriber is mid-reconnect when it is published; streams are the durable option ([delivery semantics](https://redis.io/docs/latest/develop/pubsub/)). Consequences for fan-out: a dead instance loses its in-flight notifications, so the player's client must resync from the chain on reconnect, and anything that must not be lost goes to the outbox stream, never to the notify channel. This is why fail-closed (`degraded` → no `tryMatch()`) is correct rather than wasteful: pairing players across instances that cannot exchange state would create duels nobody can notify.

### PubSubCoordinator — WS Bridging (`src/infra/redis-pubsub.ts`)

The `PubSubCoordinator` sits between the WS session layer and Redis pub/sub:

```typescript
// Delivery strategy: local first, Redis as fallback
async notifyPlayer(address: `0x${string}`, payload: ServerMessage) {
  const delivered = this.sessions.notifyPlayer(address, payload);
  if (delivered) return;  // player on this instance — skip Redis
  await this.publisher.publish(`${NOTIFY_PREFIX}${address}`, JSON.stringify(payload));
  // player on different instance — Redis pub/sub handles cross-worker delivery
}
```

Lifecycle:
1. **start()** — subscribe to `worker:broadcast`, wire `message` handler
2. **subscribePlayer(addr)** — subscribe to `worker:notify:{addr}` when player connects
3. **unsubscribePlayer(addr)** — unsubscribe when player disconnects
4. **notifyPlayer(addr, payload)** — local delivery OR Redis publish
5. **stop()** — unsubscribe all, log cleanup
6. **Idempotent start** — calling start() twice is safe (double-subscribe guard)

Incoming messages: `worker:notify:{addr}` → parse → call `sessions.notifyPlayer(addr, payload)`. Malformed JSON → error log → skip (crash-proof).

### ioredis v6 Note — RESP3

ioredis v6.0.0 introduces native RESP3 protocol support. RESP3 allows issuing commands while already in subscribe mode (a limitation that currently forces the separate subscriber/publisher client pattern documented above).

The codebase uses the separate-client pattern as a stable compatibility baseline. When migrating to ioredis v6 with RESP3, the subscriber/publisher split may be simplified to a single client — but only after verifying that the RESP3 push-message format aligns with how the current `message` event listener is wired.

See `apps/worker/src/infra/redis.ts:6-7` for the current limitation comment and ioredis config.

## 20. SLO Congestion Alerts

SLO-based congestion alerts detect when matchmaking queue wait times approach tier timeout thresholds. Implemented in `apps/worker/src/matchmaking/congestion.ts` (41 lines).

### Logic

```typescript
// checkCongestion returns true when an alert is emitted
export function checkCongestion(
  queueKey: string,
  maxWaitMs: number,
  tierUsdc: number,
): boolean {
  const timeoutS = QUEUE_TIMEOUT_S[tierUsdc] ?? getQueueTimeout(tierUsdc);
  const thresholdMs = timeoutS * 1000 * 0.8;  // 80% of timeout SLO
  if (maxWaitMs > thresholdMs) {
    const now = Date.now();
    const last = lastAlert.get(queueKey);
    if (last === undefined || now - last >= ALERT_DEDUP_WINDOW_MS) {
      lastAlert.set(queueKey, now);
      logger.warn('mm:congestion_alert', { queueKey, maxWaitMs, tierUsdc });
      return true;
    }
  }
  return false;
}
```

### Key behaviors

- **80% threshold**: alert fires when wait time exceeds 80% of the tier's timeout SLO (QUEUE_TIMEOUT_S)
- **30s dedup**: alerts deduplicated within a 30-second window per queue key — prevents log spam and WS flood
- **Tier-proportional**: higher tiers have longer timeouts, so threshold scales automatically (no manual tuning)
- **Caller-integrated**: call `checkCongestion` at each matchmaking tick; return value tells whether an alert was just emitted

### When to call

Inside the matchmaking tick loop, after computing `maxWaitMs` for the queue. Don't call from WS message handlers or batch operations — only from the periodic tick that iterates queue pairs.

## 21. ioredis v6 Pub/Sub Behavior Changes

ioredis v6.0.0 brings RESP3 native support, which changes pub/sub semantics:

### RESP3: Commands While Subscribed

**Before (RESP2, all ioredis versions ≤ v5)**: A Redis client in subscribe mode was **blocked** — it could not issue `GET`, `SET`, `HGET`, or any other command. Only `SUBSCRIBE`, `PSUBSCRIBE`, `UNSUBSCRIBE`, `PUNSUBSCRIBE`, and `PING` were allowed. This forced the dual-client pattern: one client for pub/sub, another for everything else.

**After (RESP3, ioredis v6+ with `redisOptions: { family: 4, ... }`)**: RESP3's push-message delivery is decoupled from the command pipeline, allowing regular commands while subscribed. A single client can both listen for pub/sub messages and issue commands concurrently.

**Current state**: The codebase (`src/infra/redis-pubsub.ts`, `src/infra/redis.ts`) uses separate subscriber/publisher Redis clients. This is the proven stable pattern even on RESP3. Migration to single-client is an optimization opportunity but not required for correctness.

### Stream Idempotency (Redis 8.6+) — available, not adopted for the outbox

Redis 8.6 added at-most-once stream delivery via two `XADD` arguments: `IDMP` (manual idempotent identifier) and `IDMPAUTO` (auto-generated) ([what's new 8.6](https://redis.io/docs/latest/develop/whats-new/8-6/)). Note it is *not* "deterministic entry IDs": the dedup is carried by the idempotency arguments, not by the entry ID itself.

What the worker actually does (`apps/worker/src/Notifications/outbox.ts:enqueueNotification`) is claim-then-write, in two steps and without a transaction:

```typescript
const claimed = await redis.set(`ws:processed:${dedupKey}`, '1', 'EX', 86_400, 'NX');
if (!claimed) return { enqueued: false, dedupKey };
await xadd('ws:outbox', '*', fields);   // dedupKey = `${txHash}:${logIndex}`
```

Consequences to know before writing the consumer:

- **`claim` and `XADD` are not atomic** — a crash between the two loses the outbox entry while the dedup key lives 24h. Wrap them (`MULTI/EXEC` or a Lua script) before relying on the outbox for anything fund-adjacent.
- **The 24h TTL bounds memory, not correctness** — a reorg or backfill arriving later than the TTL re-enqueues the same event. The on-chain checkpoint, not the TTL, is the source of "already applied".
- **`IDMP`/`IDMPAUTO` is the drop-in upgrade** when claim-then-write becomes a problem: one `XADD` with an idempotency id removes the separate `SET NX`. Requires Redis 8.6+; latest stable is 8.10.3 ([release](https://github.com/redis/redis/releases/tag/8.10.3)).
- **Impact on pub/sub:** none — pub/sub stays lossy by design; idempotency only affects streams (the outbox layer).

### ioredis v6 Migration Notes for Pub/Sub

| Area | v5 (RESP2) | v6 (RESP3) |
|------|-----------|-----------|
| Client split | Required (blocked mode) | Optional (push decoupled) |
| `family` option | No RESP3 | Set `family: 4` or `family: 6` for IPv4/IPv6 |
| Error events | Same (`error`, `reconnect`) | Same — `degraded` pattern still valid |
| `end` event | Emitted on connection close | Same — handle in destroy() |
| Pub/sub message format | Bulk string | Array format (parser change) |
| `subscribe()` return value | Number of subscriptions (`Promise<number>`) | Same — but may return 0 while async push arrives |
| Auto-resubscribe on reconnect | Manual (`on reconnect` callback) | Same — ioredis still requires explicit re-subscribe |

### Impact on CryptoDuels

The fail-closed degraded pattern (§19) is **orthogonal** to RESP3 vs RESP2. The `degraded` flag is driven by Redis connection errors (network, auth timeout, server restart), not by protocol behavior. Both RESP2 and RESP3 need the same error/reconnect listeners.

The single-client simplification is optional and does not change the fail-closed semantics. Prefer keeping the current two-client pattern until a multi-instance deployment actually exists and proves the need.

## 22. Cross-References

| Skill / Module | Relationship |
|---------------|-------------|
| `on-chain-event-listener` / `on-chain-event-listener` | Captures raw blockchain events (the CDC layer) |
| `ws-protocol` | Notifications deliver via WebSocket to players |
| `redis-patterns` | Redis data structures backing pub/sub (sorted sets, pub/sub channels, Lua) |
| `concurrency-patterns` | Per-player mutex ensures commands don't race with event handlers |
| `matchmaking-engine` | Matchmaking tick consumes congestion state, calls tryMatch only when pub/sub is active |
| `resilience-patterns` | Circuit breaker, graceful shutdown, degraded recovery complement pub/sub fail-closed |
| `operator-wallet-management` | PlayerMatched handler uses operator nonce queue for on-chain creation |
