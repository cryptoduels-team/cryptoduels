# Graceful Shutdown — Deep Dive Reference

Full `GracefulShutdown` class and helpers. Load only when implementing the shutdown sequence.

## Why Graceful Shutdown Matters

Railway sends `SIGTERM` on every deploy, restart, and scale-down. Without a shutdown handler the process dies instantly — WebSocket clients are dropped mid-duel, operator transactions may be orphaned, and matchmaking queue entries are lost. The drain window (`drainingSeconds = 30`) is the budget to make the transition invisible to players.

**What must survive a restart:**
- Active duel state → already on-chain, but in-flight callbacks must not be abandoned
- Operator nonce sequence → save pending txs so next instance recovers them
- Matchmaking queue → players re-enter automatically; do not leave orphans
- Redis checkpoint → last processed block for event listener backfill

---

## GracefulShutdown Class

```typescript
import type { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import type Redis from 'ioredis';

const DRAIN_SECONDS = Number(process.env.RAILWAY_GRACE_PERIOD_SECONDS ?? 30);
const HARD_EXIT_AFTER_MS = (DRAIN_SECONDS - 2) * 1000;

interface ShutdownDeps {
  wsServer:        WebSocketServer;
  httpServer:      Server;
  redis:           Redis;
  nonceQueue:      NonceQueue;         // see operator-wallet-management skill
  eventUnwatchers: Array<() => void>;  // viem unwatch() functions
  matchmaking:     MatchmakingEngine;  // see matchmaking-engine skill
}

let isShuttingDown = false;

export function registerShutdownHandlers(deps: ShutdownDeps): void {
  process.once('SIGTERM', () => void shutdown('SIGTERM', deps));
  process.once('SIGINT',  () => void shutdown('SIGINT', deps));

  // Windows dev only — Railway (Linux) always has SIGTERM
  if (process.platform === 'win32') {
    process.on('message', (msg) => {
      if (msg === 'shutdown') void shutdown('WIN_MSG', deps);
    });
  }
}

async function shutdown(signal: string, deps: ShutdownDeps): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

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

    // Step 2–4: stop new upgrades, notify clients, drain
    await drainWebSockets(deps.wsServer);

    // Step 5: pause matchmaking, preserve queue state
    await deps.matchmaking.pauseAndSave();

    // Step 6: flush nonce queue
    await deps.nonceQueue.flushAndSave();

    // Step 7: unsubscribe event listeners, save block checkpoint
    for (const unwatch of deps.eventUnwatchers) unwatch();
    await saveBlockCheckpoint(deps.redis);

    // Step 8: Redis
    await closeRedis(deps.redis);

    // Step 9: HTTP
    await closeHttpServer(deps.httpServer);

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

## WS Connection Draining

```typescript
const WS_DRAIN_TIMEOUT_MS = 10_000;

async function drainWebSockets(wsServer: WebSocketServer): Promise<void> {
  wsServer.close(); // stop accepting new upgrade requests

  if (wsServer.clients.size === 0) return;

  for (const client of wsServer.clients) {
    if (client.readyState === client.OPEN) {
      // 1001 Going Away — tells client to reconnect immediately
      client.close(1001, 'Server restarting — please reconnect');
    }
  }

  const deadline = Date.now() + WS_DRAIN_TIMEOUT_MS;
  while (wsServer.clients.size > 0 && Date.now() < deadline) {
    await sleep(200);
  }

  // Force-terminate any stragglers
  for (const client of wsServer.clients) {
    client.terminate();
  }

  console.log(JSON.stringify({
    action: 'ws_drain_complete',
    remaining: wsServer.clients.size,
  }));
}
```

**Close code 1001** signals "Going Away" — clients reconnect automatically. Do NOT use 1000 (Normal Closure).

---

## Nonce Queue Flush

```typescript
const NONCE_FLUSH_TIMEOUT_MS = 20_000;

// In NonceQueue class:
async flushAndSave(): Promise<void> {
  this.accepting = false; // stop accepting new tx submissions

  const deadline = Date.now() + NONCE_FLUSH_TIMEOUT_MS;
  while (this.inFlight.size > 0 && Date.now() < deadline) {
    await sleep(500);
  }

  // Serialize unconfirmed txs to Redis for next instance recovery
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

---

## Event Listener Cleanup

```typescript
const unwatchers: Array<() => void> = [];

// When registering listeners:
const unwatch = publicClient.watchContractEvent({ ... });
unwatchers.push(unwatch);

// On shutdown:
async function saveBlockCheckpoint(redis: Redis): Promise<void> {
  await redis.set('events:last_block', String(lastProcessedBlock));
  console.log(JSON.stringify({
    action: 'event_checkpoint_saved', block: lastProcessedBlock,
  }));
}
```

**Checklist:**
- Call `unwatch()` before closing the viem WebSocket transport
- Save `lastProcessedBlock` to Redis before `redis.quit()`
- Next instance reads this checkpoint and calls `getLogs` to backfill

---

## Redis Cleanup

```typescript
async function closeRedis(redis: Redis): Promise<void> {
  try {
    // quit() sends QUIT command and waits for ACK
    // disconnect() is immediate and may lose buffered writes — never use this
    await redis.quit();
  } catch (err) {
    if (!(err as Error).message.includes('Connection is closed')) {
      console.error(JSON.stringify({ action: 'redis_quit_error', err: String(err) }));
    }
  }
}
```

---

## Common Pitfalls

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
| Not saving matchmaking state | Queue orphans on restart | `matchmaking.pauseAndSave()` before exit |
| Relying on `closeAllConnections()` to close WS | Upgraded sockets excluded (Node.js issue #53536) | Always call `drainWebSockets()` explicitly BEFORE `closeHttpServer()` |
| No `overlapSeconds` in railway.toml | SIGTERM fires before new instance is ready → brief gap | Set `overlapSeconds` + `drainingSeconds` together for true zero-downtime |

---

```typescript
// Utility used throughout
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function closeHttpServer(server: import('http').Server): Promise<void> {
  return new Promise(resolve => {
    // Node 19+: server.close() already closes idle keep-alive connections automatically.
    // closeIdleConnections() is kept for belt-and-suspenders and pre-v19 compat.
    // ⚠️ closeAllConnections() does NOT close upgraded WebSocket sockets (Node.js issue #53536,
    // documented in official Node.js HTTP docs since v22). Always drain WS BEFORE this call.
    server.close(() => resolve());
    server.closeIdleConnections();
  });
}
```

---

## Debugging Handle Leaks (Node 24+)

If shutdown hangs past the hard watchdog budget, use `process.getActiveResourcesInfo()` to find what is keeping the event loop alive:

```typescript
// In the hard watchdog timeout handler:
const hardKill = setTimeout(() => {
  console.log(JSON.stringify({
    action: 'shutdown_timeout_force_exit',
    // Node 22.16+ / Node 24+: stable API (was experimental before)
    activeHandles: process.getActiveResourcesInfo(),
  }));
  process.exit(1);
}, HARD_EXIT_AFTER_MS);
hardKill.unref();
```

Typical offenders: open `net.Socket` (HTTP keep-alive), WS upgraded sockets not terminated, `setInterval` timers not cleared, Redis pub/sub channels not unsubscribed.
