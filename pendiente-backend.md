# Pendientes — Grupo Backend (verify-skills)

> Generado: 2026-06-27 | Coverage global: 85% | 0 violaciones

## Resumen

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|----|------|-------|-------|----------|--------|
| ws-protocol | 8 | 0 | 0 | 0 | 100% | ✅ Completo |
| matchmaking-engine | 7 | 0 | 0 | 0 | 100% | ✅ Completo |
| dependency-injection-node | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| resilience-patterns | 6 | 0 | 1 | 0 | 86% | Parcial |
| event-driven-architecture | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| message-protocol-design | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| saga-orchestration | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| redis-patterns | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| operator-wallet-management | 4 | 0 | 1 | 0 | 75% | Parcial |
| concurrency-patterns | 3 | 0 | 3 | 0 | 50% | Parcial |
| on-chain-event-listener | 2 | 0 | 3 | 0 | 40% | Pre-impl |
| vitest-worker-testing | 2 | 0 | 3 | 0 | 40% | Pre-impl |
| duel-state-recovery | 1 | 0 | 4 | 0 | 20% | Pre-impl |

---

## NOT_IMPL — Pendientes

### resilience-patterns
- [ ] **DrainingSeconds configurable** — Railway `drainingSeconds` parameter for graceful shutdown drain period. Currently hardcoded, should be configurable via env var.

### event-driven-architecture
- [x] **CQRS lite** — Command vs query handler separation. ✅ Implemented: `handleDuelCreated`, `handleDuelResolved`, `handleDuelCancelled` extracted as standalone functions in `events/commands/`. Processor reduced from 399→~270 lines.

### message-protocol-design
- [x] **BigInt serialization** — Explicit BigInt handling in WS message schemas. ✅ Implemented: `BigIntDecimal` regex `/^\d+$/` + `.max(78)` applied to all duelId fields. 12 new tests + property tests updated.

### saga-orchestration
- [x] **Idempotency by eventKey** — `txHash:logIndex` deduplication for saga steps. ✅ Implemented: `SagaOptions.eventKey` + module-level Set with eviction. 4 new tests.

### redis-patterns
- [x] **Leaderboard sorted set** — Win counts and earnings per player via `ZINCRBY`/`ZREVRANGE`. ✅ Implemented: `Leaderboard` class with 5 methods. 15 tests.

### operator-wallet-management
- [x] **Volume caps** — Redis counter with TTL for configurable tx/hour limit per operator. ✅ Implemented: `VolumeCap` class with `checkAndIncrement()`, `getCount()`, `getRemaining()`. 14 tests.
- [ ] **Key rotation via setOperator()** — On-chain owner call to rotate operator address. Currently single-key, no rotation mechanism.

### concurrency-patterns
- [ ] **Fencing tokens** — Monotonic token on mutex acquire to detect stale lock holders. Current SETNX mutex has TTL expiry but no fencing on the lock holder side.
- [ ] **In-flight request dedupe** — Prevent duplicate WS messages (e.g., double-click "join duel") from creating concurrent saga executions. Currently handled per-player mutex but not cross-message dedup.
- [ ] **Balance refresh debounce** — Debounced balance query after deposit/withdraw to avoid RPC flooding. Currently no debounce on balance reads.

### on-chain-event-listener
- [ ] **getLogs HTTP fallback** — Polling fallback when WebSocket subscription fails. Currently only WS mode; no HTTP getLogs reconnection path.
- [ ] **Event deduplication** — `txHash+logIndex` dedup for on-chain events. Currently no explicit dedup layer on event processing.
- [ ] **Reconnection with missed-block replay** — On WS disconnect, replay events from last checkpoint block. Currently no reconnect replay logic.

### vitest-worker-testing
- [ ] **ws-test-harness canonical pattern** — `ws-test-harness.ts` exists in `__tests__/factories/` but not referenced as the canonical test pattern in vitest config or test files.
- [ ] **Fake timers for heartbeat/queue** — `vi.useFakeTimers()` for testing heartbeat intervals, queue timeouts, and reconnect logic. Currently tests use real timers.
- [ ] **BigInt assertions** — Explicit `BigInt` comparison patterns in tests. Currently tests avoid BigInt in assertions.

### duel-state-recovery
- [ ] **Event replay from checkpoint** — On startup, replay `DuelCreated`/`DuelResolved` events from last checkpoint block to reconstruct active duels.
- [ ] **Startup sequence** — Ordered initialization: Redis → RPC → checkpoint read → event replay → WS server accept connections.
- [ ] **Queue reconciliation** — Compare Redis matchmaking queue state against on-chain duel status after replay.
- [ ] **VRF callback recovery** — Detect pending VRF requests (requested, no callback) and re-request or timeout on startup.

---

## Archivos relevantes

| Skill | Archivos clave |
|-------|---------------|
| resilience-patterns | `infra/retry.ts`, `infra/resilient-rpc.ts`, `index.ts` |
| event-driven-architecture | `infra/event-bus.ts`, `infra/redis-pubsub.ts` |
| message-protocol-design | `ws/schemas.ts` |
| saga-orchestration | `ws/saga/create-duel-saga.ts` |
| redis-patterns | `infra/redis.ts`, `matchmaking/redis-queue.ts` |
| operator-wallet-management | `operator/nonce-queue.ts`, `operator/clients.ts` |
| concurrency-patterns | `infra/player-mutex.ts`, `matchmaking/lua/atomic-pair.lua` |
| on-chain-event-listener | `events/listener.ts`, `infra/checkpoint-store.ts` |
| vitest-worker-testing | `vitest.config.ts`, `__tests__/factories/ws-test-harness.ts` |
| duel-state-recovery | `infra/checkpoint-store.ts`, `index.ts` |
