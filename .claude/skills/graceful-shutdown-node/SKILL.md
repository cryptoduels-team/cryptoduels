---
name: graceful-shutdown-node
description: >-
  Graceful shutdown for CryptoDuels Node.js WebSocket worker on Railway.
  Signal handling (SIGTERM/SIGINT), ordered drain sequence, WS connection
  close with code 1001, operator nonce queue flush, viem event listener
  cleanup, Redis quit, matchmaking queue preservation, Railway-specific
  integration (drainingSeconds, health probe switching to 503 on SIGTERM),
  and hard force-exit after timeout.
  Triggers on SIGTERM, graceful shutdown, drain, process exit, signal
  handler, going away, railway restart, shutdown sequence, nonce flush,
  ws close, event listener cleanup, redis quit, matchmaking drain.
trigger: "cuando se implementa el ciclo de vida del proceso, shutdown, o drenado de conexiones del worker"
scope: backend
auto_invoke:
  - "Implementing graceful shutdown for the worker process"
  - "Handling SIGTERM or SIGINT signal registration"
  - "Draining WebSocket connections before restart"
  - "Flushing operator nonce queue on shutdown"
  - "Cleaning up viem event listeners on process exit"
  - "Configuring Railway deploy drain period"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/shutdown/**"
    - "**/lifecycle/**"
    - "**/graceful/**"
    - "**/signal/**"
    - "**/*shutdown*"
    - "**/*lifecycle*"
    - "**/server.ts"
    - "**/worker.ts"
    - "**/main.ts"
    - "**/index.ts"
  bashPattern:
    - "shutdown"
    - "SIGTERM"
    - "SIGINT"
    - "drain"
    - "graceful"
    - "process.exit"
    - "drainingSeconds"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: This skill is self-contained. Only cross-reference the
> related skills listed in section 11 when you need implementation detail for
> that specific domain (nonce management, WS protocol, etc.).

# Graceful Shutdown — CryptoDuels Worker

## 1. Why Graceful Shutdown Matters

Railway sends `SIGTERM` on every deploy, restart, and scale-down. Without a
shutdown handler the process dies instantly — WebSocket clients are dropped
mid-duel, operator transactions may be orphaned, and matchmaking queue entries
are lost. The drain window (`drainingSeconds = 30`) is the budget to make the
transition invisible to players.

**What must survive a restart:**
- Active duel state → already on-chain, but in-flight callbacks must not be
  abandoned
- Operator nonce sequence → save pending txs so next instance recovers them
- Matchmaking queue → players re-enter automatically; do not leave orphans
- Redis checkpoint → last processed block for event listener backfill

---

## 2. Signal Handling

```typescript
// Register ONCE per signal. process.once() prevents double-trigger.
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT',  () => shutdown('SIGINT'));

// Windows: no SIGTERM in child processes spawned by cmd.exe.
// Use IPC message from parent instead.
if (process.env.WINDOWS_IPC === '1') {
  process.on('message', (msg) => {
    if (msg === 'shutdown') shutdown('IPC');
  });
}
```

**Rules:**
- `process.once()` — ignore a second signal while draining (Railway may send
  SIGKILL after SIGTERM; do not re-enter shutdown)
- Never `process.on('SIGKILL')` — SIGKILL cannot be caught; design drain to
  complete before the kill arrives
- Log the signal name for ops visibility

---

## 3. Shutdown Sequence

```
SIGTERM / SIGINT
      │
      ▼
1. isShuttingDown = true    ← health /readyz → 503 immediately
2. Stop accepting new WS    ← wsServer.close() stops new upgrades
3. Notify WS clients        ← send close frame 1001 "Server restarting"
4. Drain WS connections     ← wait for clients to ack close (max 10s)
5. Pause matchmaking        ← stop popping new pairs; save queue to Redis
6. Flush nonce queue        ← wait for in-flight txs (max 20s); save remainder
7. Unsubscribe event        ← viem watchContractEvent unwatch(); save block
   listeners                   checkpoint to Redis
8. Flush Redis ops          ← any queued writes
9. redis.quit()             ← graceful disconnect (not disconnect())
10. httpServer.close()      ← stop HTTP after readyz already returns 503
11. Log final state         ← active duels count, pending txs, WS clients left
12. clearTimeout(hardKill)  ← cancel the forced exit watchdog
13. process.exit(0)         ← clean exit
```

**Hard watchdog** (parallel with sequence):
```
setTimeout → process.exit(1)   ← fires at drainingSeconds - 2s if not done
```

---

## 4. GracefulShutdown Class

```typescript
import type { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import type Redis from 'ioredis';

const DRAIN_SECONDS = Number(process.env.RAILWAY_GRACE_PERIOD_SECONDS ?? 30);
const HARD_EXIT_AFTER_MS = (DRAIN_SECONDS - 2) * 1000;

interface ShutdownDeps {
  wsServer:       WebSocketServer;
  httpServer:     Server;
  redis:          Redis;
  nonceQueue:     NonceQueue;         // see nonce-management skill
  eventUnwatchers: Array<() => void>; // viem unwatch() functions
  matchmaking:    MatchmakingEngine;  // see matchmaking-engine skill
}

let isShuttingDown = false;

export function registerShutdownHandlers(deps: ShutdownDeps): void {
  const handler = (signal: string) => void shutdown(signal, deps);
  process.once('SIGTERM', () => handler('SIGTERM'));
  process.once('SIGINT',  () => handler('SIGINT'));
}

async function shutdown(signal: string, deps: ShutdownDeps): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  // Structured log — ops can correlate with Railway deploy events
  console.log(JSON.stringify({
    action: 'shutdown_start', signal, timestamp: new Date().toISOString(),
    wsClients: deps.wsServer.clients.size,
  }));

  // Hard watchdog — Railway sends SIGKILL after DRAIN_SECONDS
  const hardKill = setTimeout(() => {
    console.log(JSON.stringify({ action: 'shutdown_timeout_force_exit' }));
    process.exit(1);
  }, HARD_EXIT_AFTER_MS);
  hardKill.unref(); // don't keep event loop alive

  try {
    // Step 1 done: isShuttingDown = true → health probe returns 503

    // Step 2+3: stop new upgrades, notify clients
    await drainWebSockets(deps.wsServer);

    // Step 4+5: pause matchmaking, preserve queue state
    await deps.matchmaking.pauseAndSave();

    // Step 6: flush nonce queue
    await deps.nonceQueue.flushAndSave();

    // Step 7: unsubscribe event listeners, save block checkpoint
    for (const unwatch of deps.eventUnwatchers) unwatch();
    await saveBlockCheckpoint(deps.redis);

    // Step 8+9: Redis
    await deps.redis.quit();

    // Step 10: HTTP
    await closeHttpServer(deps.httpServer);

    // Step 11: final state log
    console.log(JSON.stringify({
      action: 'shutdown_complete', signal, timestamp: new Date().toISOString(),
    }));

    clearTimeout(hardKill);
    process.exit(0);
  } catch (err) {
    console.error(JSON.stringify({ action: 'shutdown_error', err: String(err) }));
    process.exit(1);
  }
}

export function isInShutdown(): boolean {
  return isShuttingDown;
}
```

---

## 5. WS Connection Draining

```typescript
const WS_DRAIN_TIMEOUT_MS = 10_000;

async function drainWebSockets(wsServer: WebSocketServer): Promise<void> {
  // Stop accepting new upgrade requests
  wsServer.close();

  if (wsServer.clients.size === 0) return;

  // Send close frame to all connected clients
  for (const client of wsServer.clients) {
    if (client.readyState === client.OPEN) {
      // 1001 Going Away — tells client to reconnect immediately
      client.close(1001, 'Server restarting — please reconnect');
    }
  }

  // Wait for clients to acknowledge close, with timeout
  const deadline = Date.now() + WS_DRAIN_TIMEOUT_MS;
  while (wsServer.clients.size > 0 && Date.now() < deadline) {
    await sleep(200);
  }

  // Force-terminate any stragglers
  for (const client of wsServer.clients) {
    client.terminate(); // immediate TCP close, no handshake
  }

  console.log(JSON.stringify({
    action: 'ws_drain_complete',
    remaining: wsServer.clients.size,
  }));
}
```

**Close code 1001** signals the client that the server is going away and the
client should reconnect. Browsers and the ws library both honor this. Do NOT
use 1000 (Normal Closure) — clients may not reconnect automatically.

---

## 6. Health Check During Shutdown

```typescript
import type { Request, Response } from 'express';
import { isInShutdown } from './shutdown.js';

// Readiness — Railway uses this to stop routing traffic
app.get('/readyz', (_req: Request, res: Response) => {
  if (isInShutdown()) {
    return res.status(503).json({ status: 'draining' });
  }
  // ... check Redis + RPC ...
  res.status(200).json({ status: 'ready' });
});

// Liveness — Railway /healthcheckPath — always 200 while process lives
app.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});
```

| Probe | Path | During Shutdown |
|---|---|---|
| Liveness | `GET /healthz` | 200 (process is alive) |
| Readiness | `GET /readyz` | 503 immediately on SIGTERM |

Railway routes traffic to the instance until `/healthz` fails or the instance
is removed. Set `healthcheckPath = "/healthz"` in `railway.toml`. Use an
external monitor (Better Stack / Sentry) for readiness alerting.

---

## 7. Operator Nonce Queue Flush

```typescript
const NONCE_FLUSH_TIMEOUT_MS = 20_000;

// In NonceQueue class:
async flushAndSave(): Promise<void> {
  // Stop accepting new transaction submissions
  this.accepting = false;

  const deadline = Date.now() + NONCE_FLUSH_TIMEOUT_MS;

  // Wait for in-flight transactions to confirm or timeout
  while (this.inFlight.size > 0 && Date.now() < deadline) {
    await sleep(500);
  }

  // Serialize any unconfirmed txs to Redis for next instance recovery
  const pending = [...this.queue, ...this.inFlight.values()];
  if (pending.length > 0) {
    await this.redis.set(
      'nonce:pending_shutdown',
      JSON.stringify(pending),
      'EX',
      300, // 5-minute TTL — next instance picks this up on startup
    );
    console.log(JSON.stringify({
      action: 'nonce_queue_saved',
      pendingCount: pending.length,
    }));
  }
}
```

**Rules:**
- Do NOT submit new transactions once `isShuttingDown = true`
- Log every transaction that could not confirm before timeout
- Save with TTL — stale pending state from a crash should expire
- Next instance reads `nonce:pending_shutdown` during startup (see
  `duel-state-recovery` skill)

---

## 8. Event Listener Cleanup

```typescript
// Store unwatch functions when registering listeners
const unwatchers: Array<() => void> = [];

const unwatch = publicClient.watchContractEvent({
  address: VAULT_ADDRESS,
  abi: VaultABI,
  eventName: 'DuelCreated',
  onLogs: handleDuelCreated,
});
unwatchers.push(unwatch);

// On shutdown, call each unwatch and save checkpoint
async function saveBlockCheckpoint(redis: Redis): Promise<void> {
  // lastProcessedBlock is maintained by the event listener
  await redis.set('events:last_block', String(lastProcessedBlock));
  console.log(JSON.stringify({
    action: 'event_checkpoint_saved',
    block: lastProcessedBlock,
  }));
}
```

**Checklist:**
- Call `unwatch()` before closing the viem WebSocket transport
- Save `lastProcessedBlock` to Redis before `redis.quit()`
- Next instance reads this checkpoint and calls `getLogs` to backfill

---

## 9. Redis Cleanup

```typescript
async function closeRedis(redis: Redis): Promise<void> {
  try {
    // quit() sends QUIT command and waits for server acknowledgment
    // disconnect() is immediate and may lose buffered writes
    await redis.quit();
  } catch (err) {
    // Connection may already be closed (Railway network tear-down)
    if (!(err as Error).message.includes('Connection is closed')) {
      console.error(JSON.stringify({ action: 'redis_quit_error', err: String(err) }));
    }
  }
}
```

**`quit()` vs `disconnect()`:**
- `quit()` — sends QUIT, waits for ACK, closes cleanly. Use this always.
- `disconnect()` — immediate TCP close. Only use if `quit()` hangs (catch and
  fallback).

---

## 10. Railway-Specific Integration

```toml
# railway.toml
[deploy]
healthcheckPath    = "/healthz"
healthcheckTimeout = 30
restartPolicyType  = "on_failure"
drainingSeconds    = 30
```

**Railway shutdown timeline:**

```
t=0s    Railway sends SIGTERM to process
t=0s    isShuttingDown = true → /readyz returns 503
t=0s    Railway sees /readyz 503 → stops routing new requests to this instance
t=1-28s Worker drains: WS clients, nonce queue, event listeners, Redis
t=28s   Worker calls process.exit(0)  ← hard watchdog fires at t=28s
t=30s   Railway sends SIGKILL (if process still running)
```

**Environment variable** — read `RAILWAY_GRACE_PERIOD_SECONDS` if Railway
exposes it, fall back to 30. Add 2s safety margin for the hard watchdog so
`process.exit(0)` beats the SIGKILL.

**Zero-downtime deploys** — Railway keeps old instance alive until new instance
passes its health check. Old instance receives SIGTERM only after new instance
is ready. The 30s drain window is for the old instance to empty its WS
connections after traffic has already shifted to the new instance.

---

## 11. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| `process.on()` instead of `process.once()` | Handler fires multiple times | Use `process.once()` |
| Not checking `isShuttingDown` in WS upgrade handler | Accepts new connections during drain | Check flag in `server.on('upgrade', ...)` |
| Using WS close code 1000 | Client may not auto-reconnect | Use 1001 Going Away |
| `redis.disconnect()` on shutdown | Buffered writes lost | Always `redis.quit()` |
| `unwatch()` after `redis.quit()` | Last block not saved | Save checkpoint before `redis.quit()` |
| No hard watchdog | Process hangs if a step deadlocks | Always set `setTimeout(process.exit(1), ...)` |
| Hard watchdog keeps event loop alive | Process never exits cleanly on its own | Call `hardKill.unref()` |
| Submitting new txs during drain | Nonce gaps, partial state | Check `!accepting` guard in NonceQueue |
| Logging inside `shutdown()` after Redis quit | Log transport unavailable | Use `console.log` (stdout), not Redis-backed loggers |
| Not saving matchmaking state | Queue orphans on restart | `matchmaking.pauseAndSave()` before exit |

---

## 12. Windows Compatibility

Node.js on Windows does not support `SIGTERM` for processes started by the
shell (only `SIGINT` via Ctrl+C works reliably). For local development on
Windows:

```typescript
// Local dev only — Railway (Linux) always has SIGTERM
if (process.platform === 'win32') {
  process.on('message', (msg) => {
    if (msg === 'shutdown') void shutdown('WIN_MSG', deps);
  });
}
```

Railway runs Linux containers — `SIGTERM` always works in production.

---

## 13. Reference Map

| Topic | Location |
|---|---|
| Circuit breaker, health checks, lifecycle | `resilience-patterns` skill |
| WS server setup, close codes, heartbeat | `ws-protocol` skill |
| Nonce queue implementation and recovery | `nonce-management` skill |
| State recovery on next-instance startup | `duel-state-recovery` skill |
| Matchmaking queue drain and preservation | `matchmaking-engine` skill |
| Railway deploy config, `railway.toml` | `railway-general-knowledge` skill |
| viem `watchContractEvent` + backfill | `evm-event-listener` skill |

---

```typescript
// Utility used throughout
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
```
