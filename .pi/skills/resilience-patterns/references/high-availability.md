# High Availability Design — CryptoDuels Worker

CryptoDuels handles **real money** — downtime means duels stuck in `ACTIVE` status with funds locked in escrow and players unable to withdraw. Every availability decision must prioritize fund safety over feature availability.

## RPC Fallback Chain

The worker maintains a tiered connection strategy to Ronin:

```
Primary WebSocket (Alchemy, post-Skynet sunset)
      │ disconnect / timeout
      ▼
Secondary WebSocket (Chainstack dedicated)
      │ disconnect / timeout
      ▼
HTTP Polling (dRPC / public, 2s interval)
```

> **Skynet sunset (Q1 2026)**: Sky Mavis retiró su propio RPC. Primary es ahora Alchemy o Chainstack. dRPC tiene latencia ~2s en `eth_subscribe` — no usar como WS primario, solo como HTTP fallback.

**WebSocket** is the default because it provides push-based event delivery (deposit confirmations, VRF callbacks). When both WS endpoints fail, the worker degrades to **HTTP polling** — higher latency but still functional.

Implementation: combine viem `fallback()` transport (section 7 of main skill) with the WS reconnect logic from `.pi/skills/on-chain-event-listener`. The event listener skill covers reconnection, block replay from checkpoint, and missed-event backfill.

**Key rule**: The fallback chain is for the *transport layer* only. The circuit breaker (section 4) and retry (section 6) handle individual call failures within whichever transport is active.

## Worker Failover

Railway provides automatic restarts on crash (`restartPolicyType = "ALWAYS" en `.railway/railway.ts``). The worker is designed for **crash-and-recover**:

| Mechanism | What it does |
|---|---|
| Railway auto-restart | Process crashes → new instance in ~5s |
| Checkpoint recovery | On startup, replay events from last saved block (step 5 in section 11) |
| Nonce resync | On startup, query `getTransactionCount(operator, 'pending')` to realign (step 4 in section 11) |
| Duel state rebuild | Scan on-chain `DuelCreated` / `DuelResolved` events to reconstruct in-flight duels |

Duel state recovery detail: `.pi/skills/on-chain-event-listener` (event replay) and `references/lifecycle-management.md` (startup sequence).

**Single-instance constraint**: CryptoDuels runs one worker instance. There is no active-active failover. If the process is down, duels wait. The design accepts brief unavailability (< 30s restart) over the complexity of distributed leader election with operator wallet access.

## Health Check Tiers

Three distinct health signals, each answering a different question:

| Tier | Endpoint | Question | Checks | Failure means |
|---|---|---|---|---|
| **Liveness** | `GET /healthz` | Is the process alive? | None — always 200 | Process hung → restart |
| **Readiness** | `GET /readyz` | Can it handle new work? | Redis ping + RPC `getBlockNumber()` + nonce synced | Stop routing traffic |
| **Deep health** | `GET /health/detail` | What is the full system state? | All deps + last event block + queue depth + operator RON balance | Ops dashboard / alerting |

The deep health endpoint is NOT used for orchestration decisions — only for monitoring. It returns a JSON object with per-dependency status, last-seen block number, pending nonce queue size, and operator wallet RON balance (for gas).

See section 12 of the main skill for liveness vs readiness implementation. The deep health check extends readiness with additional operator-specific checks.

## Degraded Mode Hierarchy

Never treat availability as binary up/down. The worker operates in one of four modes:

```
┌─────────────────────────────────────────────────────────┐
│  FULL SERVICE (all systems go)                          │
│  • New duels, matchmaking, deposits, withdrawals        │
├─────────────────────────────────────────────────────────┤
│  DEGRADED — READ-ONLY (RPC intermittent or Redis down)  │
│  • No new duels or matchmaking                          │
│  • Existing WS connections stay open                    │
│  • Balance queries served from cache                    │
│  • Players see "service limited" banner via WS event    │
├─────────────────────────────────────────────────────────┤
│  MAINTENANCE (operator wallet empty or nonce stuck)      │
│  • Only withdrawals processed (on-chain, no operator)   │
│  • No new duels, no matchmaking                         │
│  • Active duels wait for resolution                     │
│  • Players see "maintenance" banner                     │
├─────────────────────────────────────────────────────────┤
│  OFFLINE (process down or all RPC unreachable)           │
│  • Nothing served                                       │
│  • Smart contract still allows direct withdrawals       │
│  • Railway restarts process automatically               │
└─────────────────────────────────────────────────────────┘
```

### Mode Transitions

Transitions are driven by the health check tier results:

| From | To | Trigger |
|---|---|---|
| Full → Read-only | RPC circuit breaker opens OR Redis unreachable |
| Full → Maintenance | Operator RON balance < threshold OR nonce queue stuck > 5 min |
| Read-only → Full | Circuit breaker closes AND Redis reconnects |
| Maintenance → Full | Operator funded AND nonce queue unstuck |
| Any → Offline | Process crash (Railway handles restart) |

**Critical invariant**: `withdraw()` and `cancelDuel()` are smart contract functions that players call directly — they work even when the worker is completely offline. The contract NEVER pauses these functions (see AGENTS.md conventions).

## Anti-Pattern: Binary Up/Down

The most dangerous availability mistake is treating the system as either "fully working" or "fully down". This leads to:

- **Unnecessary full outages** — Redis goes down, so you crash the whole worker. Degrade instead: fail closed on pub/sub and matchmaking (`src/infra/pubsub.ts`), keep serving reads and withdrawals
- **Stuck funds** — Worker is "down" so nothing happens, when withdrawals could still be served
- **Thundering herd on recovery** — Everything comes back at once, overloading the just-recovered dependency

**Always have intermediate states.** A worker that cannot create new duels but can still serve withdrawals is vastly better than a worker that crashes because Redis is unreachable.

## Cross-References

| Topic | Location |
|---|---|
| RPC failover transport | Main skill section 7 (viem `fallback()`) |
| WS reconnect + block replay | `.pi/skills/on-chain-event-listener` |
| Duel state recovery on restart | `.pi/skills/resilience-patterns/references/lifecycle-management.md` |
| Full duel state recovery skill | `.pi/skills/duel-state-recovery` |
| Circuit breaker driving mode transitions | Main skill section 4 (or section 3 for Effect-TS path) |
| Health check implementation | Main skill section 12 |
| Graceful shutdown sequence | Main skill section 10 |
| Railway deploy config | `.pi/skills/railway-general-knowledge` |
