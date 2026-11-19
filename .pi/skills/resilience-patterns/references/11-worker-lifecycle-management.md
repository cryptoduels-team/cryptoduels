# resilience-patterns — reference material

## 11. Worker Lifecycle Management

Init order: **1)** load+validate config (fatal), **2)** connect Redis (3× retry), **3)** verify Ronin RPC (`getBlockNumber()`), **4)** sync operator nonce, **5)** replay missed events from checkpoint (warn, continue), **6)** start WS server, **7)** set state → `ready`. Never accept WS antes de paso 7. Never skip paso 4 (nonce stale → todas las operator tx fallan).

Health states: `starting` → `ready` → `draining` (sin transición de vuelta). `/readyz` devuelve 200 solo en `ready`.

Tablas completas, código de startup secuencial, y `HealthState` enum: `references/lifecycle-management.md`

---

## 12. Health Checks (Liveness vs Readiness)

Two distinct endpoints. Never conflate them.

| Probe | Path | Question | Checks | Failure action |
|---|---|---|---|---|
| Liveness | `GET /healthz` | "Is process alive?" | None (always 200 if running) | Orchestrator restarts pod |
| Readiness | `GET /readyz` | "Can it serve traffic?" | Redis ping + RPC reachable | Orchestrator stops routing |

**Critical**: Do NOT check Redis/RPC in the **liveness** probe. If Redis is down, restarting the worker won't fix it — it just causes a restart loop.

```typescript
// Liveness — always 200 if process is running
app.get('/healthz', (_req, res) => { res.json({ status: 'ok' }); });

// Readiness — checks dependencies
app.get('/readyz', async (_req, res) => {
  if (isShuttingDown) return res.status(503).json({ status: 'draining' });
  const [redisOk, rpcOk] = await Promise.allSettled([
    redis.ping().then(() => true).catch(() => false),
    publicClient.getBlockNumber().then(() => true).catch(() => false),
  ]);
  const ready = redisOk.status === 'fulfilled' && redisOk.value
             && rpcOk.status === 'fulfilled' && rpcOk.value;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded' });
});
```

Railway only supports `healthcheckPath` (liveness). Use `/healthz` there. Use `/readyz` for internal monitoring.

---

## 13. Graceful Degradation

What to do when each dependency is unavailable — keep serving what you can.

| Dependency Down | Immediate Action | User Impact | Never Do |
|---|---|---|---|
| Ronin RPC | Pause matchmaking; keep existing WS open; broadcast "network issue" | No new duels; existing duels wait | Don't disconnect all players |
| Redis | Fail-closed: matchmaking stops pairing, pub/sub publish no-ops while degraded (`src/infra/pubsub.ts`); alert ops | No new duels across instances | Don't crash; don't fall back to local-only state that diverges between instances |
| VRF delayed >60s | Extend timeout; send WS event `duel:waiting_result`; retry VRF request | Players see "waiting" state | Don't resolve with default or cancel silently |
| Railway restart | Drain sequence (section 10) | Brief reconnect for players | Don't drop mid-duel; don't kill instantly |
| Operator wallet empty | Alert immediately; pause new duels; serve existing | No new entries | Don't silently fail txs |

> **NEVER-PAUSE invariant**: Circuit breaker abierto, modo degradado, y mantenimiento NUNCA bloquean `withdraw()` ni `cancelDuel()`. El jugador los llama on-chain directamente. Ver: `references/high-availability.md` → Degraded Mode Hierarchy.

---

## 14. Composing Policies (cockatiel)

`wrap()` applies policies outermost-first. Order matters.

```typescript
import { wrap, circuitBreaker, bulkhead, retry, timeout, handleAll,
         ConsecutiveBreaker, ExponentialBackoff, TimeoutStrategy } from 'cockatiel';

const cbPolicy      = circuitBreaker(handleAll, { halfOpenAfter: 10_000, breaker: new ConsecutiveBreaker(5) });
const bulkPolicy    = bulkhead(20, 50);
const retryPolicy   = retry(handleAll, { maxAttempts: 3, backoff: new ExponentialBackoff() });
const timeoutPolicy = timeout(10_000, TimeoutStrategy.Cooperative);

// Order: circuit breaker (outermost) → bulkhead → retry → timeout (innermost)
export const rpcPolicy = wrap(cbPolicy, bulkPolicy, retryPolicy, timeoutPolicy);

// Usage
const block = await rpcPolicy.execute(signal => publicClient.getBlockNumber());
```

---

## 15. High Availability Design

Full detail: `references/high-availability.md`

CryptoDuels handles **real money** — downtime means stuck duels and locked funds. Every availability decision prioritizes fund safety over feature availability.

### Key Concepts

**RPC fallback chain** — Primary WS → Secondary WS → HTTP polling (2s interval). WS for push-based events; HTTP as degraded fallback. Combine viem `fallback()` (section 7) with WS reconnect from `.pi/skills/on-chain-event-listener`.

**Worker failover** — Railway auto-restart (`restartPolicyType = "ALWAYS" en `.railway/railway.ts``) + checkpoint recovery on startup (event replay from last saved block + nonce resync). Single-instance by design — accepts < 30s unavailability over distributed leader election complexity. Cross-ref: `.pi/skills/duel-state-recovery`.

**Health check tiers** — Three levels, not one:

| Tier | Endpoint | Checks |
|---|---|---|
| Liveness | `/healthz` | None (process alive) |
| Readiness | `/readyz` | Redis + RPC + nonce synced |
| Deep health | `/health/detail` | All deps + block height + queue depth + operator RON balance |

**Degraded mode hierarchy** — Four modes, never binary:

| Mode | What works |
|---|---|
| Full service | Everything |
| Read-only | Existing WS open, cached balances; no new duels |
| Maintenance | Only withdrawals (on-chain, no operator needed) |
| Offline | Smart contract `withdraw()` / `cancelDuel()` still work directly |

**Anti-pattern: binary up/down** — Always have intermediate degraded states. A worker that can serve withdrawals but not new duels is vastly better than one that crashes entirely.

---

## 16. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| Retry non-idempotent mutations without dedup | Creates duplicate duels / double charges | Idempotency key on every `createDuel` tx |
| Retry on contract revert | Will always fail, wastes gas | Classify errors; never retry reverts |
| Liveness probe checks Redis/RPC | Causes restart loops when deps are down | Liveness = process-only; readiness = deps |
| No circuit breaker on RPC | One slow endpoint starves the event loop | Always wrap external calls |
| Global catch-all retry | Retries auth failures, 404s, etc. | Use `handleType(NetworkError)` or error filter |
| Timeout without AbortSignal | Underlying call keeps running after timeout fires | Use `AbortSignal.timeout()` or viem `timeout` option |
| Bulkhead too large | Provides false sense of safety; allows overload | Size to actual resource limits |
| Missing `finally` in bulkhead wrapper | Active count never decrements on error | Cockatiel handles this; manual impls must use `finally` |
| Shutdown without draining duels | Active duel left in ACTIVE with no resolution | Track active duels; wait with timeout |
| `process.exit()` before Redis quit | Pub/sub messages lost; inconsistent state | Always `await redis.quit()` before exit |
| No jitter on retry | Thundering herd — all workers retry simultaneously | `ExponentialBackoff` uses decorrelated jitter by default |
| Sharing one circuit breaker across subsystems | Redis failure trips RPC circuit breaker | Separate circuit breakers per subsystem |
| `process.on()` instead of `process.once()` | Handler fires multiple times during shutdown | Use `process.once()` |
| Using WS close code 1000 | Client may not auto-reconnect | Use 1001 Going Away |
| No hard watchdog | Process hangs if a step deadlocks | Always set `setTimeout(process.exit(1), ...)` |
| `redis.disconnect()` on shutdown | Buffered writes lost | Always `redis.quit()` |
| Submitting new txs during drain | Nonce gaps, partial state | Check `!accepting` guard in NonceQueue |
| No `closeIdleConnections()` after `httpServer.close()` | Keep-alive idle sockets bloquean shutdown forever | Llamar `closeIdleConnections()` justo despu\u00e9s de `close()` |
| WS sin `maxFragments`/`maxBufferedChunks` (ws < 8.21.3) | Tiny-fragment DoS OOM (CVE: remote memory exhaustion) | ws ≥ 8.21.3 reduce defaults y cuenta empty fragments |
| Circuit breaker sin `minimumRps` en SamplingBreaker | Trips falsos en bajo tr\u00e1fico (1 fallo = 100%) | Set `minimumRps: 2-5` en producci\u00f3n de bajo volumen |
| Breaker resetea a CLOSED en cada restart | Thundering herd contra backend roto al boot | Persistir estado con `toJSON()` + restaurar con `initialState` |
| Redis `commandTimeout` default (ioredis < 5.9.1) | Comandos lentos fallan sin aviso | ioredis ≥ 5.9.1: opt-in, confirmar no se setee |
| WS server sin `maxFragments`/`maxBufferedChunks` explicitos (ws 8.21.3) | Tiny-fragment DoS OOM exploitable remotamente | ws ≥ 8.21.3: defaults reducidos, empty fragments cuentan |

---

## 17. Library Choice — cockatiel vs opossum

Default CryptoDuels: **cockatiel** (composición `wrap()`, AbortSignal nativo, TS-first). Opossum (9.0 jun 2025) es alternativa válida si ya usás Prometheus (`opossum-prometheus` plug-and-play). Para composición de policies sobre RPC + Redis + WS, cockatiel sigue ganando.

Comparativa completa, snippets opossum equivalentes y guía de migración: `references/library-choice.md`

---

## 18. Reference Map

| Topic | Location |
|---|---|
| **Effect-TS RPC resilience (production)** | `apps/worker/src/infra/effect-rpc-layer.ts` — CB + retry + timeout wrapping `PublicClient.request` |
| **Effect-TS circuit breaker (reusable)** | `apps/worker/src/infra/effect-circuit-breaker.ts` — Ref-based CB state machine |
| **Effect-TS retry** | `apps/worker/src/infra/effect-retry.ts` — `Schedule.exponential` + `isRetryableError` |
| **Effect-TS listener resilience** | `apps/worker/src/events/effect-listener-resilience.ts` — event CB + reconnect + checkpoint |
| **Effect-TS operator resilience** | `apps/worker/src/operator/effect-operator-resilience.ts` — operator tx retry + timeout + simulate |
| Error classification (sole source) | `apps/worker/src/infra/error-classification.ts` — `isRetryableError()` |
| Full resilience code examples (cockatiel legacy) | `references/resilience-examples.md` |
| Startup sequence + health state machine | `references/lifecycle-management.md` |
| Full GracefulShutdown class (WS drain, nonce flush, event cleanup) | `references/graceful-shutdown.md` |
| High availability: RPC fallback, failover, degraded modes, health tiers | `references/high-availability.md` |
| Library choice: cockatiel vs opossum, snippets, migration guide | `references/library-choice.md` |
| CountBreaker, breaker state persistence, jitter formulas extendidas | `references/breaker-and-backoff-detail.md` |
| Hedged requests, retry budget, DLQ para WS, VRF callback retry detallado | `references/advanced-patterns.md` |
| Sibling skills | `operator-wallet-management`, `on-chain-event-listener`, `railway-general-knowledge`, `ws-protocol` |
| External docs | Effect-TS (effect.website, github.com/Effect-TS/effect), cockatiel (github.com/connor4312/cockatiel — legacy), opossum (github), undici CVE-2026-22036, AWS backoff+jitter, Node `closeIdleConnections`, Ronin RPC providers, ws DoS fix (websockets/ws 8.21.0-8.21.3), p-limit v7.3.0-7.3.1, ioredis GCRA/iTimeout (redis/ioredis 5.9.1/5.11.0) |
