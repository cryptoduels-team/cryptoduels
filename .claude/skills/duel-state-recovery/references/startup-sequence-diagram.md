# Startup Sequence Diagram — Detailed

Full ASCII diagram of the worker startup sequence, derived from `apps/worker/src/index.ts` (commit debb65a, 2026-05-28).

> **Note**: A previous version of this diagram had the wrong order (Redis before RPC, Redis marked fatal, wrong checkpoint key, VRF recovery step that no longer exists). This version matches the real code.

```
Process starts
      │
      ▼
┌─────────────────────────────────────────┐
│ Step 1: Create RPC clients              │
│   createClients(config)                 │
│   → HTTP PublicClient                   │
│   → WS PublicClient                     │
│   → WalletClient + OperatorAccount      │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 2: Verify RPC connectivity         │ ← process.exit(1) if fails (FATAL)
│   publicClient.getBlockNumber()         │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 3: Sync operator nonce             │ ← process.exit(1) if fails (FATAL)
│   nonceQueue.sync()                     │
│   → getTransactionCount(op, 'pending')  │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 3b: Connect Redis (OPTIONAL)       │ ← NOT fatal — worker continues degraded
│   if REDIS_URL present:                 │
│     redis.connect() → RedisCheckpointStore │
│                     → RedisMatchmakingQueue │
│                     → PlayerMutex       │
│   if absent:                            │
│     InMemoryCheckpointStore (no persist)│
│     MatchmakingQueue (in-memory)        │
│     PlayerMutex = null                  │
│   logs: redis:ready | redis:disabled    │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 4: Start HTTP server               │
│   healthServer.listen(config.port)      │
│   /health/live → 200 (always)           │
│   /health/ready → 503 "recovering" now  │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 5: Start WS server + heartbeat     │
│   WsServer attached to HTTP server      │
│   Heartbeat ping/pong every 30s         │
│   StatsBroadcaster + DeliveryManager    │
│   NOTE: WS accepts upgrade but state    │
│   is not 'ready' yet → clients see 503  │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 6: Start EventListener             │
│   eventListener.start()                 │
│   → getLastProcessedBlock()             │
│      key: worker:lastProcessedBlock     │
│      (0n if no checkpoint → use         │
│       vaultDeployBlock from config)     │
│   → chooseStrategy (wall-clock gap):    │
│      < 1800s  → incremental from ckpt  │
│      >= 1800s → full rebuild from       │
│                 vaultDeployBlock        │
│   → replayMissedEvents() in chunks:     │
│      getContractEvents() (not getLogs)  │
│      chunk = 200 blocks (code real)     │
│      toBlock ceiling: blockTag 'safe'   │
│      split at hardfork if range spans   │
│      #55,577,490 (mainnet)              │
│   → subscribe WS watchContractEvent     │
│      (HTTP polling fallback if WS down) │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 6a: Start game resolvers           │
│   chessResolver.start(bus)              │
│   pong.resolver.start(bus)              │
│   MUST be AFTER replay — if started     │
│   before, replay of historical          │
│   DuelCreated events triggers resolve() │
│   → nonce desync in NonceQueue          │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 6b: reconcileDuelState()           │
│   For each duel with status === ACTIVE: │
│     readContract(duels, [duelId])        │
│     validate tuple shape first          │
│     if RESOLVED → duelState.resolve()   │
│     if CANCELLED → duelState.cancel()   │
│     clearDuel() for both players        │
│   Sequential loop (safe; RPC budget     │
│   100/s — use p-limit if duels > ~50)   │
│   Logs: reconcile:stale_duel on each    │
│   Soft failure on RPC errors (continues)│
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 6c: Start DuelReaper               │
│   duelReaper.start()                    │
│   Periodic tick every reaperIntervalMs  │
│   Handles: zombie duels stuck ACTIVE    │
│   → self-heal if on-chain resolved      │
│   → emergencyCancel() if timed out +    │
│      blocksElapsed >= threshold         │
│   Replaces VrfTimeoutMonitor            │
└─────────────────┬───────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────┐
│ Step 7: Set state → ready               │
│   healthServer.setState('ready')        │
│   /health/ready → 200 "ready"           │
│   WS now fully serves clients           │
└─────────────────────────────────────────┘
```

**Rules** (from code, not convention):

1. **RPC before Redis** — nonce sync requires RPC; Redis is optional. Never reorder.
2. **Redis is NOT fatal** — missing `REDIS_URL` → degraded mode (in-memory). Log `redis:disabled`.
3. **HTTP before WS** — WS attaches to HTTP server; HTTP must be listening first.
4. **EventListener before reconcile** — replay fills DuelStateManager; reconcile then verifies it.
5. **Game resolvers after replay** — starting before replay causes nonce desync.
6. **DuelReaper after reconcile** — avoids double-handling duels that reconcile already cleaned.
7. **setState('ready') last** — never before all 6b/6c steps complete.

**Post-L2 notes** (Ronin L2, 12-may-2026 onwards):
- Block time: ~2s (deployed target). `INCREMENTAL_THRESHOLD_SECONDS = 1800` (30 min wall-clock, NOT block count).
- Replay uses `blockTag: 'safe'` as `toBlock` ceiling, NOT `latest`.
- Chunk size in code: `200n` (hardcoded). Post-L2 upgrade to `500n` pending RPC provider confirmation (limits are provider-side, not viem or protocol).
- Skynet RPC decommissioned — configure `RONIN_RPC_HTTP` / `RONIN_RPC_WS` with Conduit / Chainstack / dRPC.
- `CONFIRMATION_DEPTH` numeric constant deprecated — use `blockTag: 'safe'` everywhere.
