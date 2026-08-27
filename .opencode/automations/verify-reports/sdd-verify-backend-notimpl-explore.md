# SDD Explore — verify-backend-notimpl: 26 FEATURE Mapping

- **Change:** `verify-backend-notimpl`
- **Fecha:** 2026-08-26
- **Author:** sdd-explore agent
- **Method:** Read-only exploration of `apps/worker/src/`, mapping each FEATURE to real code, test patterns, dependencies, and risks.

---

## Executive Summary

The worker has ~400+ TypeScript files across 16 domain directories. Many of the 73 NOT_IMPL items are naming-drift (pattern exists with different symbol names) or already implemented. The plan's 26 FEATURE items map to real gaps but several require structural changes beyond simple additions.

**Key finding:** The worker already has substantial infrastructure — hand-rolled circuit breaker, retry with jitter, in-flight dedupe, saga with compensation, checkpoint store, and event dedup. The gaps are mainly: gas parameters, RBF, bulkhead isolation, VRF monitoring, and some saga/refinements.

---

## Feature Mapping Table

### PR 2: Wallet Hardening (5 features)

| # | Feature | Integration Point | Test Pattern | Dependencies | Risk |
|---|---------|------------------|--------------|--------------|------|
| 2.1 | gas-floor-20gwei | `operator/clients.ts` chain def (line 23-33) | `clients.test.ts` — factory creates clients, verifies chain config | None (standalone) | LOW — only gas parameter. Wrong floor = dropped txs. |
| 2.2 | rbf-10pct-bump | `operator/tx-limiter.ts` + `operator/nounon-queue.ts` | `tx-limiter.test.ts` / `nonce-queue.test.ts` | 2.1 (gas params needed for RBF calc) | HIGH — RBF with wrong bump wastes RON. Requires tx tracking. |
| 2.3 | rbf-hard-cap | Same as 2.2 | Same as 2.2 | 2.2 | LOW — cap is defensive. |
| 2.4 | stuck-recovery-sequential | `operator/nounon-queue.ts` — needs new `detectStuck()` loop | `nonce-queue.test.ts` — extend with stuck scenario | None (new module inside operator/) | HIGH — funds blocked on-chain. Sequential processing required. |
| 2.5 | nonce-in-flight-persist | `operator/nounon-queue.ts` — add Redis persistence for in-flight txs | `nonce-queue.test.ts` — add persistence tests | 2.4 (needs stuck recovery first to be useful) | MEDIUM — crash recovery gap. If lost, nonce desync. |

### PR 3: Events (4 features)

| # | Feature | Integration Point | Test Pattern | Dependencies | Risk |
|---|---------|------------------|--------------|--------------|------|
| 3.1 | removal-flag | `events/listener.ts` — check `log.removed` in processLogs() | `listener.test.ts` — add reorg scenario test | None | LOW — silent state corruption if ignored. |
| 3.2 | ws-api-key | `operator/clients.ts` webSocket() transport — need custom transport or URL param | `clients.test.ts` — extend WS client test | None | LOW — transport customization. Viem doesn't support custom WS headers natively. |
| 3.3 | usdc-proxy-monitoring | New file: `events/usdc-proxy-monitor.ts` or extend `listener.ts` | New test: `usdc-proxy-monitor.test.ts` | 3.1 (removal-flag for reorg safety) | LOW — monitoring only. No fund movement. |
| 3.4 | vrf-double-check | `events/processor.ts` or handler — add VRF callback double-check inside player mutex | `skill-handlers.test.ts` / `processor.test.ts` | concurrency-patterns/VRF double-check (skill §17d, not in code) | MEDIUM — double VRF = double payout. Needs player mutex. |

### PR 4: Resilience (5 features)

| # | Feature | Integration Point | Test Pattern | Dependencies | Risk |
|---|---------|------------------|--------------|--------------|------|
| 4.1 | bulkhead-per-subsystem | New module in `infra/bulkhead.ts` + wire in `index.ts` | New test: `bulkhead.test.ts` | None (complements existing circuit-breaker) | LOW — isolation pattern. |
| 4.2 | http-close-idle | `index.ts` shutdown() line ~461 — add `httpServer.closeIdleConnections()` | `index.ts` / `infra.test.ts` — shutdown sequence test | None | LOW — prevents shutdown hang. Node 18.2+ feature. |
| 4.3 | error-classification-retry | `infra/retry.ts` — add `isRetryableError()` classifier, integrate with `withRetry` | `retry.test.ts` / `retry.bdd.test.ts` | None | MEDIUM — wrong classification = wasted retries or lost txs. |
| 4.4 | detect-async-leaks | `vitest.config.ts` — add `detectAsyncLeaks: true` | N/A — config only | None | NONE |
| 4.5 | afterall-cleanup | `src/__tests__/infra.test.ts` — add global `afterAll` for cleanup | Already exists at infra.test.ts | None | NONE — test infrastructure only. |

### PR 5: Saga (6 features)

| # | Feature | Integration Point | Test Pattern | Dependencies | Risk |
|---|---------|------------------|--------------|--------------|------|
| 5.1 | vrf-timeout-120s | `ws/saga/create-duel-saga.ts` line 166 — `SAGA_TIMEOUT_MS` default is 45s | `create-duel-saga-timeout.test.ts` already exists | None (just constant change + config) | MEDIUM — timeout change affects player UX. |
| 5.2 | saga-timeout-24h | Same as 5.1 — validate max timeout (24h) | `create-duel-saga-timeout.test.ts` | 5.1 | LOW — validation only. |
| 5.3 | saga-step-interface | MAJOR REFACTOR — saga is imperative (333 lines), needs step extraction | saga tests + new step interface tests | NONE but breaks current implementation | HIGH — structural refactor of entire saga. Affects: create-duel-saga.ts, compensate.ts, idempotency-key.ts. 333-line file needs splitting. |
| 5.4 | irreversible-action-manual | saga-compensate.ts — add `failed-needs-manual` state + DLQ pattern | `create-duel-compensate-requeue-timeout.test.ts` | 5.3 (needs step interface) | HIGH — fund safety. Incorrect compensation = lost funds. |
| 5.5 | dryrun-replay | `events/listener.ts` replay — add dryRun flag | `listener-recovery-strategy-wiring.test.ts` already tests recovery | None | LOW — observability only. |
| 5.6 | readonly-payloads | Saga handler params — change to `Readonly<>` types | saga tests | None (cosmetic/typing only) | NONE |

### PR 6: Matchmaking/Recovery (7 features)

| # | Feature | Integration Point | Test Pattern | Dependencies | Risk |
|---|---------|------------------|--------------|--------------|------|
| 6.1 | player-lock-setnx | `infra/player-mutex.ts` — `PlayerMutex.acquire()` with `SET NX PX` | `player-mutex.test.ts` / `player-mutex.property.test.ts` | **ALREADY IMPLEMENTED** — naming drift. | NONE |
| 6.2 | lock-release-lua | Same file — inline Lua compare-and-delete | Same as 6.1 | **ALREADY IMPLEMENTED** | NONE |
| 6.3 | idempotency-key | `ws/saga/create-duel-saga-idempotency.ts` — SISMEMBER/SADD | `idempotency-key.test.ts` — already exists! | **PARTIAL** — exists in saga but NOT in matchmaking queue | LOW |
| 6.4 | queue-reconciliation | New file: `matchmaking/queue-reconcile.ts` | New test: `queue-reconcile.test.ts` | None | MEDIUM — needs on-chain reads. |
| 6.5 | incremental-vs-full | `events/listener.ts` lines 51-57 — `chooseRecoveryStrategy()` | `listener-recovery-strategy-wiring.test.ts` | **ALREADY IMPLEMENTED** | NONE |
| 6.6 | getlogs-strict-mode | `events/listener.ts` line 169: `strict: true` | `listener-strict.test.ts` already exists | **ALREADY IMPLEMENTED** | NONE |
| 6.7 | stream-trim | No streams in use | N/A | **NOT APPLICABLE** | LOW — only needed if outbox added later |
| 6.8 | blocking-timeout | `infra/redis.ts` — blockingTimeout option | `redis-blocking-timeout.test.ts` already exists | **ALREADY IMPLEMENTED** | NONE |

---

## Already Implemented (No-op)

| Feature | Location |
|---------|----------|
| player-lock-setnx (6.1) | `infra/player-mutex.ts` — `PlayerMutex.acquire()` with `SET NX PX` |
| lock-release-lua (6.2) | Same file — inline Lua compare-and-delete |
| incremental-vs-full (6.5) | `events/listener.ts` — `chooseRecoveryStrategy()` |
| getlogs-strict-mode (6.6) | `events/listener.ts` — `strict: true` on `getContractEvents` |
| blocking-timeout (6.8) | `infra/redis.ts` — blockingTimeout config (test exists) |

## Plan Adjustments Recommended

### 1. Merge 6.1 + 6.2 (ALREADY IMPLEMENTED)
No implementation needed. Update rules.yaml to point to `infra/player-mutex.ts`.

### 2. Split PR5 into Two PRs
- **PR5a:** vrf-timeout + saga-timeout + dryrun-replay + readonly-payloads (small changes)
- **PR5b:** saga-step-interface + irreversible-action-manual (major refactor)

### 3. Remove 6.7 (stream-trim)
No streams in use. Mark as NO-GO/deferred.

### 4. 3.4 vrf-double-check needs new file
The skill documents the pattern but the file doesn't exist. Real gap — the VRF handler processes callbacks without double-checking inside player mutex.

### 5. cockatiel decision confirmed
`infra/backoff.ts` + `infra/retry.ts` already implement decorrelated jitter. No dependency change needed.

---

## Test Patterns Observed

- **Factory pattern:** `vi.hoisted()` for shared test setup with `instances: FakeRedis[]` arrays
- **Mocking:** `vi.mock('ioredis')` with manual interface + `createMock*` factories in `__tests__/factories/`
- **Property tests:** `*.property.test.ts` files with invariant testing
- **Integration tests:** `*.wire.test.ts` excluded from coverage but run in CI
- **Fake timers:** `vi.useFakeTimers()` / `vi.useRealTimers()` for timeout tests
- **Assert patterns:** `expect(fn).toThrow()`, `BigInt(500n)`, `vi.fn()`
- **Pool:** `pool: 'forks'` in vitest.config.ts

### New Test Files Needed
| Feature | Test File |
|---------|-----------|
| 2.2 RBF bump | `operator/rbf-bump.test.ts` |
| 2.4 stuck recovery | `operator/stuck-recovery.test.ts` |
| 3.3 USDC proxy | `events/usdc-proxy-monitor.test.ts` |
| 4.1 bulkhead | `infra/bulkhead.test.ts` |
| 4.3 error classification | extend `infra/retry.test.ts` |
| 5.3 saga step interface | `ws/saga/saga-step.test.ts` (new) |
| 6.4 queue reconciliation | `matchmaking/queue-reconcile.test.ts` |

---

## Risk Summary

### HIGH RISK (funds/security)
1. **2.2 RBF-10pct-bump**: Incorrect gas bump loses operator RON. Must test with viem tx simulation.
2. **2.4 stuck-recovery**: Sequential processing means N+1 cannot proceed until N is unblocked. Deadlock risk.
3. **3.4 VRF-double-check**: Double VRF callback = double payout. Must hold player mutex.
4. **5.4 irreversible-action-manual**: Compensation on paid winner = corrupted accounting. Needs `failed-needs-manual`.
5. **5.3 saga-step-interface**: Major refactor — regression risk during migration.

### MEDIUM RISK
6. **2.5 nonce-in-flight-persist**: Redis persistence adds complexity. Race condition on drain failure.
7. **4.3 error-classification-retry**: Wrong classification = wasted retries or lost txs.

### LOW/NONE
8. All config-only items (4.4, 4.5, 5.6, 6.5, 6.6, 6.8) — zero risk.
9. Bulkhead (4.1), close-idle (4.2) — infrastructure only.