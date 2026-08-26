# SDD Technical Design — verify-backend-notimpl (7 PRs)

| Change | verify-backend-notimpl |
|--------|------------------------|
| Fase | Design (Technical) |
| Fecha | 2026-08-26 |
| Base | Spec `.opencode/specs/sdd-verify-backend-notimpl-spec.md` |
| Tipo de PR | Stacked-to-main (chained PRs) |
| topic_key | sdd/verify-backend-notimpl/design |
| Status | TASKS -> APPLY |

---

## PR 1 — chore(skills): corregir rules.yaml

**Archivos**: Modificado `rules/rules.yaml` (solo cambios de texto, cero logica).

**Decisiones tecnicas**: DRIFT-NAME: mapeo de nombres antiguos a nombres reales en codebase (ej. `acquirePlayerLock` → `PlayerMutex.acquire` en `infra/player-mutex.ts:12`). RULE-BUG: severidad BLOCKER → WARNING para reglas observacionales que no mueven fondos. NO-GO: `key-rotation` y `stream-trim` marcados como `DEFERRED` con justificacion en `notes`. Invariant: every rule in `rules.yaml` must reference a grep-able symbol.

**Seams de test**: `rg "feature:.*acquirePlayerLock|key-rotation|stream-trim" rules/rules.yaml` debe retornar 0 matches para old names.

---

## PR 2 — feat(worker) wallet: gas-floor + RBF + nonce-persist

**Archivos nuevos**:
- `apps/worker/src/operator/rbf.ts` — exports: `bumpGas(old, factor?)`, `enforceGasCaps(params)`. RBF calculation: 10% bump con hard-cap.
- `apps/worker/src/operator/nonce-persist.ts` — exports: `persistInflight(nonce, hash, to, data, maxFee, maxPriorityFee)`, `recoverInflight(redis)`, `clearInflight(nonce)`. Redis persistence layer.

**Archivos modificados**:
- `operator/clients.ts` — Ronin chain: anadir `fees: { defaultPriorityFee: parseGwei('20') }`. WS transport: `webSocket(url, { headers: { 'X-API-Key': apiKey } })` si `RONIN_API_KEY` existe.
- `operator/nonce-queue.ts` — Integrar RBF bump en speed-up; integrate nonce-persist on submit (SET con TTL 3600s) y recovery on startup.
- `operator/tx-limiter.ts` — Extender: agregar `enforceGasCaps(params)` wrapper.

**Decision tecnica: RBF bump** — BigInt math, factor 1100/1000 para evitar floating-point, ceilMultiply + clamp(100 gwei maxPriority, 200 gwei maxFee). Funcion <=20 lineas. NO se instala cockatiel — `p-limit` ya instalado.

**Decision tecnica: nonce-persist** — `SCAN` con `MATCH` para iterar keys `operator:inflight:*`. TTL 1h. BigInt → string en JSON (regla AGENTS.md).

**Seams de test**:
| Test | Ubicacion | Mock |
|------|-----------|------|
| rbf-bump-basic.test.ts | rbf.test.ts | Cero — BigInt math |
| rbf-bump-at-cap.test.ts | rbf.test.ts | Cero — verifica clamp |
| rbf-maxfee-cap.test.ts | rbf.test.ts | Cero — clamp maxFeePerGas |
| nonce-persist-save.test.ts | nonce-persist.test.ts | vi.mock('ioredis') — mock redis.set |
| nonce-persist-recover.test.ts | nonce-persist.test.ts | vi.mock('ioredis') — mock redis.scan |
| gas-floor-integration.test.ts | clients.test.ts | vi.mock('viem') |
| ws-api-key-transport.test.ts | clients.test.ts | vi.mock('viem') |

---

## PR 3 — feat(worker) events: removal-flag + ws-api-key + usdc-proxy + vrf-double-check

**Archivos nuevos**:
- `events/removal-flag.ts` — `handleRevertedLog(log, context)`. Revert state on `log.removed === true`.
- `events/vrf-double-check.ts` — `processVrfCallback(duelId, randomness, redis, duelService, resolveDuel)`. Two-phase: fast-path + mutex re-check.
- `events/usdc-proxy-monitor.ts` — `startUsdcProxyMonitor(client, address, handlers)`. Polling cada 100 blocks.
- `events/queue-reconcile.ts` — `reconcileQueues(redis, publicClient, logger)`. Compare Redis queue vs on-chain inDuel.

**Archivos modificados**:
- `events/listener.ts` — En `processLog`: si `log.removed === true` llamar `handleRevertedLog`, luego reconciliation pass desde parent block.
- `events/processor.ts` — `onRandomnessFulfilled` reemplazar con `processVrfCallback`.
- `operator/clients.ts` — WS API key transport.

**Decision tecnica: Removal flag** — log structured JSON on revert, revert balance updates on Deposited/DuelResolved events.

**Decision tecnica: VRF double-check** — Reutiliza `infra/player-mutex.ts` (SETNX + Lua release). Fase 1: fast-path skip. Fase 2: sorted addresses for lock order (deadlock prevention), re-fetch status inside mutex.

**Seams de test**:
| Test | Ubicacion | Mock |
|------|-----------|------|
| removal-flag-reverts-balance.test.ts | removal-flag.test.ts | Mock revertBalance callback |
| removal-flag-structured-log.test.ts | removal-flag.test.ts | vi.mock('../logger') |
| vrf-double-check-fast-path.test.ts | vrf-double-check.test.ts | vi.mock('../infra/player-mutex') |
| vrf-double-check-concurrent.test.ts | vrf-double-check.test.ts | Fake timers |
| vrf-double-check-deadlock.test.ts | vrf-double-check.test.ts | Verify sorted lock order |
| usdc-proxy-monitor-basic.test.ts | usdc-proxy-monitor.test.ts | vi.mock('viem') |
| usdc-proxy-paused.test.ts | usdc-proxy-monitor.test.ts | Mock handlers |
| queue-reconcile-mismatch.test.ts | queue-reconcile.test.ts | vi.mock('viem') |

---

## PR 4 — feat(worker) resilience: bulkhead + close-idle + error-classification + async-leaks + cleanup

**Archivos nuevos**:
- `infra/bulkhead.ts` — p-limit instances per subsystem: `rpcReadBulkhead` (20), `rpcWriteBulkhead` (5), `redisBulkhead` (30), `wsBroadcastBulkhead` (50). Function: `limitWithBulkhead(subsystem, fn)`.
- `infra/error-classification.ts` — `isRetryableError(error)`, `classifyError(error)`.

**Archivos modificados**:
- `infra/retry.ts` — Anadir `isRetryableError()` function, exportar; integrar como default `shouldRetry` en `withRetry`.
- `vitest.config.ts` — Anadir `detectAsyncLeaks: true`.
- `test/setup.ts` — Anadir `afterEach`: `vi.useRealTimers()`, `vi.clearTimers()`, `vi.clearAllMocks()`.
- `index.ts` (shutdown) — Si Node >= 18.2: `httpServer.closeIdleConnections()` despues de `close()`.

**Decision tecnica: Bulkhead con p-limit (NO cockatiel)** — `p-limit` ya instalado, controla scheduling. Rationale: Ponytail rule #4 (already-installed dependency solves it). Cockatiel NO se instala.

**Decision tecnica: Error classification** — Fail-closed: default false. Retryable: network/RPC transient. Non-retryable: revert, nonce, auth, BulkheadRejectedError, BrokenCircuitError.

**Seams de test**:
| Test | Ubicacion | Mock |
|------|-----------|------|
| bulkhead-rpc-read-limit.test.ts | bulkhead.test.ts | Cero — p-limit puro |
| bulkhead-rejects-when-full.test.ts | bulkhead.test.ts | Cero — test rejections |
| error-classification-retryable.test.ts | error-classification.test.ts | Cero — string matching |
| error-classification-non-retryable.test.ts | error-classification.test.ts | Cero — revert, nonce, auth |
| async-leak-detection.test.ts | vitest.config.ts | Cero — verificar config |
| close-idle-connections.test.ts | index.test.ts (shutdown) | vi.mock('http') |

---

## PR 5 — feat(worker) saga: vrf-timeout + saga-timeout + dryrun-replay + readonly-payloads

**Archivos nuevos**:
- `config/saga.ts` — `SAGA_TIMEOUT_MS` (120_000), `SAGA_MAX_TIMEOUT_MS` (86_400_000), `validateSagaTimeout(ms)`.

**Archivos modificados**:
- `ws/saga/create-duel-saga.ts` — SAGA_TIMEOUT_MS de 45_000 a 120_000 (from config).
- `events/listener.ts` — Anadir `dryRun` flag (DRY_RUN_REPLAY env var).

**Decision tecnica: Saga timeout** — 120s default (VRF Ronin typically <30s, 120s for congestion margin = 2x headroom). 24h max cap.

**Decision tecnica: Dry-run replay** — `process.env.DRY_RUN_REPLAY === 'true'`: no Redis writes, only log each event. End with summary. Zero Redis writes invariant.

**Decision tecnica: Readonly payloads** — `Readonly<T>` en saga context params.

**Seams de test**:
| Test | Ubicacion | Mock |
|------|-----------|------|
| saga-timeout-120s.test.ts | config/saga.test.ts | Cero — constante exportada |
| saga-timeout-clamp.test.ts | saga.test.ts | Cero — validation logic |
| vrf-timeout-enforced.test.ts | create-duel-saga.test.ts | vi.mock(abort-signal-timeout) |
| dry-run-no-write.test.ts | listener.test.ts | vi.mock('ioredis') |
| dry-run-summary.test.ts | listener.test.ts | vi.mock('../logger') |
| readonly-payloads-compile.test.ts | listener.test.ts | Cero — TS type check |

---

## PR 6 — feat(worker) saga refactor: step-interface + irreversible + DLQ

**Archivos nuevos**:
- `ws/saga/saga-step.ts` — `SagaStep<T>`, `SagaEngine<T>`, `createSagaEngine(steps)`. Step interface + orchestrator.
- `ws/saga/step-implementations.ts` — `lockPlayersStep`, `createDuelStep`, `waitVrfStep`, `resolveDuelStep`, `adjustBalancesStep`, `notifyPlayersStep`, `unlockPlayersStep`.
- `ws/saga/dlq.ts` — `enqueueDLQ(entry)`, `checkDlqDepth(redis)`, `startDlqMonitor(redis, intervalMs?)`.

**Archivos modificados**:
- `ws/saga/create-duel-saga.ts` — **Refactor 333-line → composition of steps**. Top-level API same for retrocompatibilidad.
- `ws/saga/create-duel-compensate.ts` — Extract compensation logic.

**Decision tecnica: Step Interface** — `SagaStep<TContext>` con `execute(ctx: Readonly<TContext>)`, `compensate(ctx: Readonly<TContext>)`. `createSagaEngine` accepts array, execute 0-N, compensate N-1-0, persist state after each step, support dry-run.

**Decision tecnica: Irreversible + DLQ** — Post-`resolveDuelStep` (USDC pagado), compensacion imposible. Marcar `failed-needs-manual`. DLQ: Redis `LPUSH` + `LLLEN` monitoring (depth > 0 warning, > 3 Sentry error, > 10 Sentry fatal).

**Seams de test** (CRITICO: retrocompatibilidad):
| Test | Ubicacion | Mock |
|------|-----------|------|
| step-execute-order.test.ts | saga-step.test.ts | Cero — mock steps |
| step-compensate-reverse.test.ts | saga-step.test.ts | Cero — mock steps |
| saga-irreversible-after-resolve.test.ts | saga-step.test.ts | Mock resolveDuelStep completed |
| **saga-step-retrocompatibilidad.test.ts** | saga-step.test.ts | **Verificar que tests existentes DE create-duel-saga pasan (5 test files)** |
| dlq-enqueue.test.ts | dlq.test.ts | vi.mock('ioredis') |
| dlq-monitor-warnings.test.ts | dlq.test.ts | Fake timers + vi.mock('../logger') |
| dlq-monitor-sentry-error.test.ts | dlq.test.ts | Mock depth > 3 |
| dlq-monitor-sentry-fatal.test.ts | dlq.test.ts | Mock depth > 10 |

---

## PR 7 — feat(worker) matchmaking: idempotency-key + queue-reconciliation

**Archivos nuevos**:
- `matchmaking/idempotency.ts` — `tryJoinWithIdempotency(redis, address, gameType, tierUsdc)`. SISMEMBER/SADD dedup at join layer.
- `matchmaking/queue-reconcile.ts` — `reconcileQueues(redis, publicClient, logger)`. Compare Redis queue vs on-chain inDuel.

**Archivos modificados**:
- `matchmaking/queue.ts` — Integrar idempotency check en `joinQueue` — SISMEMBER antes de SADD.
- `index.ts` (startup) — Llamar `reconcileQueues` on startup.

**Decision tecnica: Idempotency key** — Key format: `cryptoduels:mm:idempotency:{gameType}:{tierUsdc}`. SISMEMBER to check, SADD to register with TTL 600s. Return { idempotent: true } if skip.

**Decision tecnica: Queue reconciliation** — Read all addresses from Redis queues. For each: `readContract(vault, 'inDuel', [address])`. If inDuel=true but in queue: ZREM. RPC fail → skip address (graceful degradation).

**Seams de test**:
| Test | Ubicacion | Mock |
|------|-----------|------|
| idempotency-first-join.test.ts | idempotency.test.ts | vi.mock('ioredis') — sismember=0 |
| idempotency-duplicate-skip.test.ts | idempotency.test.ts | sismember=1 → idempotent:true |
| idempotency-tier-separate.test.ts | idempotency.test.ts | Different tierUsdc → different key |
| queue-reconcile-no-mismatch.test.ts | queue-reconcile.test.ts | vi.mock('viem') — readContract=false |
| queue-reconcile-mismatch.test.ts | queue-reconcile.test.ts | readContract=true → ZREM |
| queue-reconcile-rpc-failure.test.ts | queue-reconcile.test.ts | readContract throws → skipped |

---

## Order de implementacion por PR

### PR 1 (skills): 1 archivo
1. `rules/rules.yaml`

### PR 2 (wallet): 5 archivos
1. `operator/rbf.ts` (pura BigInt math, sin deps)
2. `operator/nonce-persist.ts` (Redis persistence, nuevo modulo)
3. `operator/clients.ts` (gas floor + WS API key)
4. `operator/nonce-queue.ts` (RBF + persist integration)
5. `operator/tx-limiter.ts` (gas caps wrapper)

### PR 3 (events): 7 archivos
1. `events/removal-flag.ts` (nuevo, reorg handler)
2. `events/vrf-double-check.ts` (nuevo, VRF double-check)
3. `events/usdc-proxy-monitor.ts` (nuevo, proxy monitor)
4. `events/queue-reconcile.ts` (nuevo, queue reconciliation)
5. `events/listener.ts` (removal flag integration)
6. `events/processor.ts` (VRF double-check integration)
7. `operator/clients.ts` (WS API key — ya lista en PR2)

### PR 4 (resilience): 5 archivos
1. `infra/error-classification.ts` (nuevo, string matching)
2. `infra/bulkhead.ts` (nuevo, p-limit instances)
3. `infra/retry.ts` (isRetryableError integration)
4. `vitest.config.ts` (detectAsyncLeaks: true)
5. `test/setup.ts` (afterEach cleanup)
6. `index.ts` (closeIdleConnections)

### PR 5 (saga timeout): 2 archivos nuevos, 2 modificados
1. `config/saga.ts` (nuevo, constants + validation)
2. `ws/saga/create-duel-saga.ts` (timeout de 45s a 120s)
3. `events/listener.ts` (dryRun flag — ya modificada en PR3)
4. `config/saga.ts` (ya creada en PR5 — same file, readonly type annotations)

### PR 6 (saga refactor): 3 archivos nuevos, 2 modificados
1. `ws/saga/saga-step.ts` (nuevo, step interface + orchestrator)
2. `ws/saga/dlq.ts` (nuevo, dead-letter queue)
3. `ws/saga/step-implementations.ts` (nuevo, concrete steps)
4. `ws/saga/create-duel-saga.ts` (refactor 333-line)
5. `ws/saga/create-duel-compensate.ts` (extract compensation)

### PR 7 (matchmaking): 2 archivos nuevos, 2 modificados
1. `matchmaking/idempotency.ts` (nuevo, SISMEMBER/SADD)
2. `matchmaking/queue-reconcile.ts` (nuevo, Redis vs on-chain)
3. `matchmaking/queue.ts` (idempotency integration)
4. `index.ts` (startup reconciliation call — ya modificada en PR4)

---

## Decisiones tecnicas transversales

1. **NO cockatiel**: `p-limit` ya instalado y suficiente para scheduling layer. Cockatiel = concurrency control, no scheduling. Ponytail rule #4: already-installed dependency solves it.
2. **BigInt para dinero**: USDC 6 decimales → BigInt → string en JSON (regla AGENTS.md). RON 18 decimales → BigInt.
3. **Colocacion por dominio**: operator/, events/, infra/, matchmaking/, config/ — NO carpetas tecnicas genericas (utils/, services/).
4. **Tests en Vitest 4.1.11 pool forks**: `vi.mock('ioredis')`, `vi.mock('viem')`, fake timers, WS test harness.
5. **Funciones <=20 lineas**: nombres reveal intent, sin abstracciones no solicitadas (ponytail).
6. **Retrocompatibilidad PR6**: Los 5 test files existentes de create-duel-saga deben pasar sin modificacion.
7. **Player mutex reusage PR3**: Reutilizar `infra/player-mutex.ts` existente (SETNX + Lua release), NO crear nuevo.

---

## Result Contract

- **Status**: Design complete, READY for tasks phase
- **Executive summary**: 7 chained PRs stacked-to-main, ~30 archivos nuevos y modificados. RBF (BigInt math), nonce-persist (SCAN+TTL), removal-flag (reorg revert), VRF double-check (mutex reuse), bulkhead (p-limit, NO cockatiel), saga refactor (step interface + DLQ), matchmaking idempotency (SISMEMBER/SADD).
- **Artifacts**: topic_key `sdd/verify-backend-notimpl/design` + archivo `.opencode/specs/sdd-verify-backend-notimpl-design.md`
- **Next recommended**: tasks phase — break each PR into implementation tasks with test-first RED/GREEN workflow
- **Risks**: PR6 retrocompatibilidad (5 test files deben pasar), PR3 VRF double-check necesita saga state lookup para obtener player addresses, PR7 queue-reconcile necesita readContract por cada address en queue (potencialmente muchas llamadas RPC).
- **Skill resolution**: clean-code, ponytail (mandatory), operator-wallet-management (PR2), resilience-patterns (PR4), saga-orchestration (PR5-6), on-chain-event-listener (PR3), concurrency-patterns (PR3), matchmaking-engine (PR7), redis-patterns (PR2-3-6-7), vitest-worker-testing (all).
