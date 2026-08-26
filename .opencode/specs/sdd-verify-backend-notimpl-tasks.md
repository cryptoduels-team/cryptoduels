# Tasks: verify-backend-notimpl

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~800 (7 PRs, 30 archivos) |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Delivery strategy | ask-on-risk |
| Chain strategy | stacked-to-main |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Corregir rules.yaml: drift names, severity, NO-GO | PR 1 | `npx tsc --noEmit rules/` (0 errs) | N/A — solo texto | `rules/rules.yaml` revertible |
| 2 | Gas floor 20gwei + WS API key + RBF + nonce-persist | PR 2 | `npx vitest run src/operator/` worker | RPC gas params, in-flight tx | `operator/rbf.ts`, `operator/nonce-persist.ts` |
| 3 | Removal flag + VRF double-check + USDC proxy monitor | PR 3 | `npx vitest run src/events/` worker | Reorg, VRF callback, proxy events | `events/*.ts` revertible |
| 4 | Bulkhead p-limit + error-classification + async-leak-detect | PR 4 | `npx vitest run src/infra/` worker | p-limit instances, error classify | `infra/*.ts` revertible |
| 5 | Saga timeout 120s + dry-run replay + readonly payloads | PR 5 | `npx vitest run src/ws/saga/ src/config/` worker | 120s timeout, dry-run no-write | `config/saga.ts`, `events/listener.ts` |
| 6 | Saga refactor: step interface + irreversible + DLQ | PR 6 | `npx vitest run src/ws/saga/` worker | Steps execute/compensate, DLQ depth | `ws/saga/*.ts` revertible |
| 7 | Matchmaking idempotency + queue reconciliation | PR 7 | `npx vitest run src/matchmaking/` worker | SISMEMBER dedup, inDuel check | `matchmaking/*.ts` revertible |

---

## Phase 1: PR1 — Foundation (rules cleanup)

- [ ] 1.1 Scan `rules/rules.yaml` para 14 DRIFT-NAME, 8 RULE-BUG, 2 NO-GO
- [ ] 1.2 Renombrar DRIFT-NAME old → grep-able symbol real (ej. `acquirePlayerLock` → `PlayerMutex.acquire`)
- [ ] 1.3 Corregir severidad BLOCKER → WARNING para reglas observacionales (8 items)
- [ ] 1.4 Marcar `key-rotation` y `stream-trim` como DEFERRED con justificacion en `notes`
- [ ] 1.5 Verificar: `rg "acquirePlayerLock|key-rotation|stream-trim" rules/` → 0 matches

## Phase 2: PR2 — Wallet (gas floor + RBF + nonce-persist)

- [ ] 2.1 RED: `rbf.test.ts` — bumpGas(30gwei, 1.1) → 33gwei; bumpGas(95gwei) → cap 100gwei
- [ ] 2.2 GREEN: `operator/rbf.ts` — `bumpGas(v, f)`, `enforceGasCaps(params)` (BigInt, <=20 lineas)
- [ ] 2.3 RED: `nonce-persist.test.ts` — persistInflight SET con TTL; recoverInflight SCAN
- [ ] 2.4 GREEN: `operator/nonce-persist.ts` — persist, recover, clear (SCAN MATCH TTL)
- [ ] 2.5 RED: `clients.test.ts` — gas floor clamp 20gwei; WS API key transport (vi.mock viem)
- [ ] 2.6 GREEN: `operator/clients.ts` — Ronin fees + WS headers si RONIN_API_KEY
- [ ] 2.7 GREEN: `operator/nonce-queue.ts` — integrar RBF bump en speed-up + persist on submit
- [ ] 2.8 GREEN: `operator/tx-limiter.ts` — wrapper `enforceGasCaps()` en gas check

## Phase 3: PR3 — Events (removal flag + VRF double-check + USDC proxy)

- [ ] 3.1 RED: `removal-flag.test.ts` — revertBalance callback triggered on removed log
- [ ] 3.2 GREEN: `events/removal-flag.ts` — `handleRevertedLog(log, ctx)`, structured log
- [ ] 3.3 RED: `vrf-double-check.test.ts` — fast-path skip, concurrent, deadlock (vi.mock mutex)
- [ ] 3.4 GREEN: `events/vrf-double-check.ts` — fast-path Redis + mutex re-check (reutilizar infra/player-mutex)
- [ ] 3.5 RED: `usdc-proxy-monitor.test.ts` — Upgraded, Paused, Blacklisted handlers (vi.mock viem)
- [ ] 3.6 GREEN: `events/usdc-proxy-monitor.ts` — polling cada 100 blocks, circuit breaker propio
- [ ] 3.7 GREEN: `events/listener.ts` — integracion removal flag + replay pass desde reorg parent
- [ ] 3.8 GREEN: `events/processor.ts` — reemplazar onRandomnessFulfilled con processVrfCallback

## Phase 4: PR4 — Resilience (bulkhead + error-classification + async-leaks)

- [ ] 4.1 RED: `error-classification.test.ts` — string matching: network=retryable, revert=non-retryable
- [ ] 4.2 GREEN: `infra/error-classification.ts` — `isRetryableError()`, `classifyError()`
- [ ] 4.3 RED: `bulkhead.test.ts` — p-limit concurrency limit, rejection queue-full (cero deps)
- [ ] 4.4 GREEN: `infra/bulkhead.ts` — 4 bulkhead instances via p-limit (rpcRead=20, rpcWrite=5, redis=30, ws=50)
- [ ] 4.5 GREEN: `infra/retry.ts` — integrar `isRetryableError()` como default shouldRetry
- [ ] 4.6 GREEN: `vitest.config.ts` — add `detectAsyncLeaks: true`
- [ ] 4.7 GREEN: `test/setup.ts` — afterEach: vi.useRealTimers(), vi.clearTimers(), vi.clearAllMocks()
- [ ] 4.8 GREEN: `index.ts` — Node >= 18.2: `httpServer.closeIdleConnections()` tras close()

## Phase 5: PR5 — Saga (timeout + dry-run + readonly)

- [ ] 5.1 RED: `config/saga.test.ts` — 120s default, clamp to 24h max
- [ ] 5.2 GREEN: `config/saga.ts` — SAGA_TIMEOUT_MS=120_000, SAGA_MAX=86_400_000, validate()
- [ ] 5.3 RED: `create-duel-saga.test.ts` — VRF timeout 120s enforced (vi.mock abort-signal)
- [ ] 5.4 GREEN: `ws/saga/create-duel-saga.ts` — timeout default 45k → 120k (from config/saga)
- [ ] 5.5 RED: `listener.test.ts` — dry-run no Redis writes (vi.mock ioredis)
- [ ] 5.6 GREEN: `events/listener.ts` — DRY_RUN_REPLAY flag: log events, zero Redis writes, summary
- [ ] 5.7 GREEN: `events/listener.ts` — Readonly<T> type annotations en saga context params

## Phase 6: PR6 — Saga refactor (step interface + irreversible + DLQ)

- [ ] 6.1 RED: `saga-step.test.ts` — steps execute order, compensate reverse, irreversible post-resolve
- [ ] 6.2 GREEN: `ws/saga/saga-step.ts` — SagaStep<T> interface, createSagaEngine(steps)
- [ ] 6.3 RED: `dlq.test.ts` — enqueue, depth >3 Sentry error, >10 Sentry fatal
- [ ] 6.4 GREEN: `ws/saga/dlq.ts` — enqueueDLQ(LPUSH), checkDlqDepth(LLLEN), startDlqMonitor
- [ ] 6.5 GREEN: `ws/saga/step-implementations.ts` — 7 steps: lock, create, waitVrf, resolve, adjust, notify, unlock
- [ ] 6.6 GREEN: `ws/saga/create-duel-saga.ts` — refactor 333-line → composition of steps (top-level API same)
- [ ] 6.7 GREEN: `ws/saga/create-duel-compensate.ts` — extract compensation logic
- [ ] 6.8 RETRO: `create-duel-saga.test.ts` — run all 5 existing test files, verify pass sin modificacion

## Phase 7: PR7 — Matchmaking (idempotency + queue reconciliation)

- [ ] 7.1 RED: `idempotency.test.ts` — first join SADD, duplicate SISMEMBER skip, tier separate key
- [ ] 7.2 GREEN: `matchmaking/idempotency.ts` — tryJoinWithIdempotency(redis, address, gameType, tierUsdc)
- [ ] 7.3 RED: `queue-reconcile.test.ts` — no-mismatch, mismatch ZREM, RPC failure graceful
- [ ] 7.4 GREEN: `matchmaking/queue-reconcile.ts` — compare Redis queue vs on-chain inDuel, ZREM mismatches
- [ ] 7.5 GREEN: `matchmaking/queue.ts` — integrate idempotency check (SISMEMBER before SADD)
- [ ] 7.6 GREEN: `index.ts` — call reconcileQueues on startup (integration with PR4 startup)

---

## Skill Resolution

| PR | Primary Skills |
|----|---------------|
| PR 1 | clean-code, ponytail |
| PR 2 | operator-wallet-management, money-decimal-handling |
| PR 3 | on-chain-event-listener, concurrency-patterns, saga-orchestration |
| PR 4 | resilience-patterns, redis-patterns |
| PR 5 | saga-orchestration, concurrency-patterns |
| PR 6 | saga-orchestration |
| PR 7 | matchmaking-engine, redis-patterns, concurrency-patterns |
