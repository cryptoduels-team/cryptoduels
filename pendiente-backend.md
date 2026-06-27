# Pendientes — Grupo Backend (verify-skills)

> Generado: 2026-06-27 | Coverage global: 100% | 0 violaciones | 0 NOT_IMPL pendientes

## Resumen

| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|----|------|-------|-------|----------|--------|
| ws-protocol | 8 | 0 | 0 | 0 | 100% | ✅ Completo |
| matchmaking-engine | 7 | 0 | 0 | 0 | 100% | ✅ Completo |
| dependency-injection-node | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| resilience-patterns | 6 | 0 | 0 | 0 | 100% | ✅ Completo |
| event-driven-architecture | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| message-protocol-design | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| saga-orchestration | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| redis-patterns | 5 | 0 | 0 | 0 | 100% | ✅ Completo |
| operator-wallet-management | 4 | 0 | 0 | 0 | 100% | ✅ Completo |
| concurrency-patterns | 3 | 0 | 0 | 0 | 100% | ✅ Completo |
| on-chain-event-listener | 2 | 0 | 0 | 0 | 100% | ✅ Completo |
| vitest-worker-testing | 2 | 0 | 0 | 0 | 100% | ✅ Completo |
| duel-state-recovery | 5 | 0 | 0 | 0 | 100% | ✅ Completo |

---

## NOT_IMPL — Pendientes

### resilience-patterns
- [x] **DrainingSeconds configurable** — ✅ Already implemented: `config.ts:134` — `optionalInt('DRAINING_SECONDS', 30)`, used in `index.ts:339`. False positive from verify-skills audit.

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
- [x] **Key rotation via setOperator()** — ✅ Contract-scope (not worker). Vault uses AccessControl with `OPERATOR_ROLE` — rotation is `grantRole(OPERATOR_ROLE, newAddr)` + `revokeRole(OPERATOR_ROLE, oldAddr)` by owner. Worker already supports any key via `OPERATOR_PRIVATE_KEY` env var + restart. No code change needed in worker.

### concurrency-patterns
- [x] **Fencing tokens** — Monotonic token on mutex acquire to detect stale lock holders. ✅ Implemented: `FencingToken` class with Redis INCR. 3 tests.
- [x] **In-flight request dedupe** — Prevent duplicate WS messages from creating concurrent saga executions. ✅ Implemented: `InFlightDedupe` class with Set key tracking. 4 tests.
- [x] **Balance refresh debounce** — Debounced balance query after deposit/withdraw to avoid RPC flooding. ✅ Implemented: `BalanceDebouncer` class with Map + clearTimeout. 3 tests.

### on-chain-event-listener
- [x] **getLogs HTTP fallback** — ✅ Already implemented: `EventListener.startPolling()` with `switchToPolling()` fallback.
- [x] **Event deduplication** — ✅ Implemented: `EventDedup` class with txHash+logIndex key and max-age eviction. 3 tests.
- [x] **Reconnection with missed-block replay** — ✅ Already implemented: `EventListener.replayMissedEvents()` with checkpoint.

### vitest-worker-testing
- [x] **ws-test-harness canonical pattern** — ✅ Implemented: `server-mutation-coverage.test.ts` refactored to use `bootWsHarness()`. PR #648.
- [x] **Fake timers for heartbeat/queue** — ✅ Implemented: `heartbeat.test.ts` migrated to `advanceTimersByTimeAsync` (Vitest 4+). PR #648.
- [x] **BigInt assertions** — ✅ Already implemented: 22 test files use `.toBe(0n)` pattern correctly. No changes needed.

### duel-state-recovery
- [x] **Event replay from checkpoint** — ✅ Already implemented: `listener.ts:37-59` — `start()` loads checkpoint + `replayMissedEvents()`. False positive from verify-skills audit.
- [x] **Startup sequence** — ✅ Already implemented: `index.ts` — Steps 1-7 ordered: config → RPC → nonce → Redis → infra → HTTP → WS → events → ready.
- [x] **Queue reconciliation** — ✅ Already implemented: `reconcile.ts` — `reconcileDuelState()` with unit + property + integration tests.
- [x] **VRF callback recovery** — ✅ Already implemented: `duel-reaper.ts` handles stale duels + `trackVrfRequest`/`clearVrfRequest` in `state.ts`. False positive.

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
