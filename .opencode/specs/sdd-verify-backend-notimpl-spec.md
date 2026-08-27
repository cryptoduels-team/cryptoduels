# SDD Delta Specs — verify-backend-notimpl (7 PRs)

| Change | verify-backend-notimpl |
|--------|------------------------|
| Fase | Spec (Requirements + Scenarios) |
| Fecha | 2026-08-26 |
| Estado | Draft |
| Base | Explore #4482, Proposal #4483 |
| Tipo de PR | Stacked-to-main (chained PRs) |
| topic_key | sdd/verify-backend-notimpl/spec |

---

## PR 1 — chore(skills): corregir rules.yaml

### 1.1 Requirements

**R1 — DRIFT-NAME (14 items):** Mapear nombres antiguos de reglas YAML a los nombres reales de las features en el código. Cada regla que usa un nombre de feature que no existe en la codebase se renombra al símbolo real (ej. `acquirePlayerLock` → `PlayerMutex.acquire`).

**R2 — RULE-BUG (8 items):** Corregir reglas cuya clasificación de severidad no coincide con el riesgo real (ej. `BLOCKER` que son `WARNING` por no impactar fondos).

**R3 — NO-GO (2 items):** Marcar `key-rotation` y `stream-trim` como `NO-GO / DEFERRED`:
- `key-rotation`: requiere `Vault.setOperator(owner-only)` + despliegue + secret rotation. Fuera de scope.
- `stream-trim`: no hay streams en uso. Sin streams, no hay trim que aplicar.

**R4 — Invariante transversal:** After this PR, every rule in `rules.yaml` must reference a grep-able symbol in codebase. Every feature flagged `IMPLEMENTED` must have `where` → file:line.

### 1.2 Scenarios

```gherkin
Scenario: DRIFT-NAME rule renamed to existing symbol
  Given a rule references "acquirePlayerLock"
  When the code defines "PlayerMutex.acquire" at infra/player-mutex.ts:12
  Then the rule is renamed to "PlayerMutex.acquire"
  And grep returns 0 matches for old name

Scenario: NO-GO key-rotation flagged
  Given a rule references "key-rotation"
  When setOperator requires owner-only on-chain call
  Then status is "NO-GO" with justification

Scenario: NO-GO stream-trim flagged
  Given a rule references "stream-trim"
  When grep returns 0 matches for XADD/XREADGROUP/Streams in source
  Then status is "NO-GO" with "no streams in use"

Scenario: RULE-BUG severity corrected
  Given a rule has severity "BLOCKER" for observational feature
  When feature does not move funds
  Then severity changed to "WARNING"

Scenario: All rules reference existing symbols
  Given all DRIFT-NAME corrections applied
  When grep searched for every rule feature name in source
  Then every grep returns >= 1 match
```

---

## PR 2 — feat(worker) wallet: gas-floor + RBF + nonce-persist

### 2.1 Requirements

**R1 — gas-floor-20gwei (operator/clients.ts):**
Chain `ronin` must set `fees: { defaultPriorityFee: parseGwei('20') }`. Defensive invariant: gas estimator must never return `maxPriorityFeePerGas < 20 gwei`.

**R2 — rbf-10pct-bump (operator/rbf.ts):**
RBF calculation: `newMaxPriorityFeePerGas = ceil(oldMaxPriorityFeePerGas * 1.1)`. EIP-1559 minimum. Same for `maxFeePerGas`.

**R3 — rbf-hard-cap (operator/rbf.ts):**
RBF bumps capped: `maxPriorityFeePerGas <= 100 gwei` and `maxFeePerGas <= 200 gwei`.

**R4 — nonce-in-flight-persist (operator/nonce-queue.ts):**
On every submit, persist `operator:inflight:{nonce}` → `{ hash, to, data, maxFeePerGas, maxPriorityFeePerGas, submittedAt }` with TTL 1h. On startup, read `operator:inflight:*` to recover.

**R5 — Invariante RBF:** For any gas value `v` and bump factor `f`, `min(ceil(v * f), cap) <= cap`.

**R6 — Invariante nonce-persist:** Every submitted tx has matching `operator:inflight:{nonce}` entry at submission. On crash, recovery finds all nonces >= chainNonce and resolves them.

### 2.2 Scenarios

```gherkin
Scenario: gas floor enforces 20 gwei minimum
  Given gas estimator returns maxPriorityFeePerGas = parseGwei('15')
  Then enforced gas params clamp to parseGwei('20')

Scenario: gas floor does not cap above API
  Given gas API returns maxPriorityFeePerGas = parseGwei('35')
  Then enforced gas params use parseGwei('35') (no clamping)

Scenario: RBF 10% bump basic
  Given in-flight tx with maxPriorityFeePerGas = parseGwei('30')
  When RBF bump factor 1.1 applied
  Then new maxPriorityFeePerGas = parseGwei('33')

Scenario: RBF bump at cap boundary
  Given in-flight tx with maxPriorityFeePerGas = parseGwei('95')
  When RBF bump factor 1.1 applied (95 * 1.1 = 104.5)
  Then new maxPriorityFeePerGas = parseGwei('100') (capped)

Scenario: RBF hard cap re-enforced
  Given in-flight tx with maxPriorityFeePerGas = parseGwei('120')
  When RBF hard cap enforced
  Then maxPriorityFeePerGas = parseGwei('100') (already above cap)

Scenario: RBF maxFeePerGas cap at 200 gwei
  Given in-flight tx with maxFeePerGas = parseGwei('250')
  When RBF hard cap enforced
  Then maxFeePerGas = parseGwei('200')

Scenario: In-flight persistence on send
  Given operator tx about to submit (nonce=42, hash=0xabc)
  When sendTransaction resolves
  Then Redis "operator:inflight:42" exists with full hash data
  And TTL on key is <= 3600s

Scenario: In-flight recovery on startup
  Given crash while tx nonce=42 was in-flight
  And Redis has "operator:inflight:42" data
  When worker restarts and runs recovery
  Then if confirmed: removes "operator:inflight:42"
  And if not confirmed and too low gas: attempts speed-up
  And if stuck > 60s: attempts cancel

Scenario: Viem tx simulation for RBF params
  Given a tx with old gas params
  When simulating RBF bump with viem estimateFeesPerGas
  Then simulation succeeds within hard caps
  And simulation would confirm (not revert)
```

---

## PR 3 — feat(worker) events: removal-flag + ws-api-key + usdc-proxy + vrf-double-check

### 3.1 Requirements

**R1 — removal-flag (events/listener.ts):**
On every log, check `log.removed === true`. When removed:
- Revert state changes (Redis writes, saga state updates).
- Emit structured log: `{ action: 'log_removed', txHash, logIndex, blockNumber, eventName }`.
- Skip log, trigger reconciliation pass from reorg parent block.

**R2 — ws-api-key (operator/clients.ts):**
Custom WebSocket transport for viem passing `X-API-Key` header. Viem's native `webSocket()` does not support custom headers. Use ws library as proxy or URL-embedded API key. Wire into `wsClient`.

**R3 — usdc-proxy-monitoring (events/usdc-proxy-monitor.ts):**
New module, low-frequency polling (every 100 blocks via getLogs, NOT real-time WS):
- `Upgraded(address)`: Sentry fatal, note new implementation.
- `Paused()`: enter degraded mode (block new deposits, allow withdrawals).
- `Unpaused()`: exit degraded mode.
- `Blacklisted(address)`: flag player, prevent new duels.
- Separate from main Vault event loop; independent circuit breaker.

**R4 — vrf-double-check (events/vrf-callback.ts):**
CRITICAL fund-safety. VRF callback handler:
1. Fast-path: fetch duel status from Redis. If not `awaiting_vrf`, return.
2. Authoritative: acquire player mutex for BOTH players (sorted addresses), re-fetch status. If still `awaiting_vrf`, proceed. Otherwise log and return.
3. Ensures: two concurrent VRF callbacks → only first resolves. Second discarded inside mutex.

**R5 — Invariante VRF:** For any `RandomnessFulfilled`, exactly one `resolveDuel` per duelId. No concurrent path bypasses mutex.

**R6 — Invariante removal-flag:** After processing removed log, Redis state is identical to before the log was first processed.

### 3.2 Scenarios

```gherkin
Scenario: removal-flag reverts state
  Given DuelResolved log was processed (balance updated in Redis)
  When same log received with log.removed = true (reorg)
  Then balance update reverted (Redis SET to previous value)
  And structured log emitted
  And reconciliation pass starts from parent block

Scenario: removal-flag non-fund event
  Given Deposited log was processed
  When log received with log.removed = true
  Then deposit balance reverted
  And eventKey NOT re-added to processed set

Scenario: VRF double-check fast-path skip
  Given duel status "RESOLVED" in Redis
  When VRF callback arrives for that duelId
  Then fast-path returns without acquiring locks

Scenario: VRF double-check concurrent callbacks
  Given duel status "awaiting_vrf" in Redis
  When two VRF callbacks arrive concurrently for same duelId
  Then first callback acquires locks, re-checks, resolves
  And second callback acquires locks, finds != awaiting_vrf, returns
  And exactly one resolveDuel call executed

Scenario: VRF double-check deadlock prevention
  Given duel A players [addr1, addr2]
  Given duel B players [addr2, addr3]
  When VRF callbacks arrive for both concurrently
  Then locks acquired in sorted order for both duels
  And no deadlock occurs

Scenario: USDC proxy Upgraded alert
  Given USDC proxy at 0xAAA...
  When Upgraded(0xBBB...) log received via poll
  Then Sentry fatal captured with old/new impl addresses
  And worker continues operating

Scenario: USDC proxy Paused enters degraded mode
  Given USDC active
  When Paused() log received
  Then new deposits blocked (operator error for deposits)
  And withdrawals continue (never-pause invariant)
  And structured log emitted

Scenario: USDC proxy Blacklisted player
  Given player addr1 active
  When Blacklisted(addr1) log received
  Then addr1 flagged blacklisted in Redis
  And addr1 cannot join new queues
  And existing duels not disrupted
```

---

## PR 4 — feat(worker) resilience: bulkhead + close-idle + error-classification + async-leaks + cleanup

### 4.1 Requirements

**R1 — bulkhead-per-subsystem (infra/bulkhead.ts):**
Cockatiel-based bulkheads:
- RPC reads: `bulkhead(20, 50)` — 20 concurrent, 50 queued.
- RPC writes (operator txs): `bulkhead(5, 10)` — 5 concurrent, 10 queued.
- Redis: `bulkhead(30, 100)`.
- WS broadcasts: `bulkhead(50, 200)`.

Wrap each operation group via `cockatiel.wrap()`. `BulkheadRejectedError` must NOT be retried.

**R2 — http-close-idle (index.ts shutdown):**
After `httpServer.close()`, call `httpServer.closeIdleConnections()` (Node 18.2+). Kill keep-alive idle sockets that block `close()`. No-op on older Node — version check.

**R3 — error-classification-retry (infra/retry.ts):**
`isRetryableError(error): boolean`:
- **Retryable:** Network timeout, RPC 429, DNS failure, HTTP 500/503, RPC connection reset.
- **Non-retryable:** Contract revert, nonce too low, insufficient balance, HTTP 401/403, CALL_EXCEPTION, BulkheadRejectedError, BrokenCircuitError, `insufficient funds`.

Only retry allowlisted errors. Denylist errors logged + propagated without retry.

**R4 — detect-async-leaks (vitest.config.ts):**
Add `detectAsyncLeaks: true` to Vitest config. Detects tests where async ops leak beyond test boundary.

**R5 — afterall-cleanup (test infra):**
Global `afterAll` in test setup: kill fake timers, clear timeouts/intervals, close mock WS connections, restore vi.fn() spies.

**R6 — Invariante error classification:** Denylist error → NO retry. Logged with `{ retryable: false }`. Nonce handled per error type.

### 4.2 Scenarios

```gherkin
Scenario: bulkhead limits RPC reads concurrency
  Given RPC read bulkhead concurrency 20
  When 25 concurrent RPC read ops submitted
  Then 20 execute, 5 queued (not rejected)
  And when one completes, next queued starts

Scenario: bulkhead rejects when queue full
  Given RPC read bulkhead capacity 50 (20 + 50 = 70)
  When 71 concurrent ops submitted
  Then 70 admitted, 71st gets BulkheadRejectedError
  And rejected error NOT retried

Scenario: RPC writes bulkhead tighter than reads
  Given RPC write bulkhead concurrency 5, capacity 10
  And RPC read bulkhead concurrency 20, capacity 50
  When 15 writes and 15 reads submitted concurrently
  Then 5 writes and 15 reads execute, 10 writes queued

Scenario: Network timeout is retryable
  Given network timeout error (NETWORK_ERROR or TIMEOUT)
  When isRetryableError called
  Then returns true

Scenario: Contract revert is not retryable
  Given contract revert error (0x revert data)
  When isRetryableError called
  Then returns false
  And error logged with retryable: false

Scenario: Nonce too low is not retryable
  Given error "nonce too low"
  When isRetryableError called
  Then returns false
  And nonce reset from chain state

Scenario: RPC 429 is retryable
  Given HTTP 429 error (rate limited)
  When isRetryableError called
  Then returns true
  And retry uses increased backoff

Scenario: BrokenCircuitError is not retryable
  Given BrokenCircuitError from circuit breaker
  When isRetryableError called
  Then returns false
  And no retry (circuit must close first)

Scenario: http-close-idle on Node 18.2+
  Given Node.js >= 18.2
  When shutdown calls httpServer.close()
  Then closeIdleConnections called after
  And idle sockets terminated

Scenario: detect-async-leaks flags leaking promise
  Given test starts async op but does not await
  When Vitest runs with detectAsyncLeaks: true
  Then test fails about leaked async operations
```

---

## PR 5 — feat(worker) saga: vrf-timeout + saga-timeout + dryrun-replay + readonly-payloads

### 5.1 Requirements

**R1 — vrf-timeout-120s (ws/saga/create-duel-saga.ts):**
Change `SAGA_TIMEOUT_MS` default from 45s to 120s. Ronin VRF typically <30s, 120s for congestion margin. Enforced via Promise.race between VRF callback and 120s sleep.

**R2 — saga-timeout-24h (config validation):**
Max saga timeout 24h (86,400,000ms). Validate `SAGA_TIMEOUT_MS` never exceeds. Default 120s is within limit. Sanity check only.

**R3 — dryrun-replay (events/listener.ts):**
Add `dryRun` flag. When `DRY_RUN_REPLAY=true`:
- Read events from checkpoint without writing to Redis.
- Log each event: `{ action: 'dry-run-replay', eventName, txHash, logIndex, wouldProcess: true }`.
- End with summary: `{ action: 'replay-summary', totalEvents, processedEvents, dryRun: true }`.
- Observability/testing only.

**R4 — readonly-payloads (types):**
Saga context params use TypeScript `Readonly<T>`. Prevents mutation by individual steps, ensuring compensation has correct original values.

**R5 — Invariante timeout:** `120s >= typical VRF 30s`. 99th percentile VRF callback < 60s in normal operation. 120s = 2x headroom.

**R6 — Invariante dry-run:** Dry-run replay → zero Redis writes. State identical before/after.

### 5.2 Scenarios

```gherkin
Scenario: VRF timeout set to 120s
  Given saga configuration loaded
  When SAGA_TIMEOUT_MS read from config (default or env)
  Then value is 120_000 ms

Scenario: VRF timeout enforced on waitVRF
  Given duel waiting for VRF callback
  When VRF callback does not arrive within 120s
  Then waitVRF.step throws VrfTimeoutError
  And saga moves to compensation (cancelDuel)

Scenario: VRF arrives within timeout
  Given duel waiting for VRF callback
  When VRF callback arrives at 25s
  Then waitVRF.step resolves
  And saga proceeds to resolveDuel

Scenario: Saga timeout cap at 24h
  Given timeout validation logic
  When SAGA_TIMEOUT_MS set to 100_000_000 (~27h)
  Then clamped to 86_400_000 (24h)
  And warning logged with requested/capped values

Scenario: Dry-run replay does not write Redis
  Given DRY_RUN_REPLAY env var is "true"
  When replay loop processes 50 events
  Then no Redis SET/HSET/LPUSH operations occur
  And each event logged as dry-run
  And summary emitted with dryRun: true

Scenario: Normal replay writes Redis
  Given DRY_RUN_REPLAY not set
  When replay loop processes 50 events
  Then Redis state updated for each event
  And checkpoint advanced to last processed block

Scenario: Saga context is readonly
  Given saga step receives Readonly<DuelSagaContext>
  When step attempts context.duelId = "newId"
  Then TypeScript compilation fails (readonly property)
```

---

## PR 6 — feat(worker) saga refactor: step-interface + irreversible + DLQ

### 6.1 Requirements

**R1 — saga-step-interface (ws/saga/saga-step.ts):**
Extract 333-line imperative `createDuelSaga` into formal step interface:

```typescript
interface SagaStep<TContext> {
  name: string;
  execute(ctx: Readonly<TContext>): Promise<void>;
  compensate(ctx: Readonly<TContext>): Promise<void>;
}
```

Orchestrator: accept array of steps, execute 0→N, compensate N-1→0 on failure, persist saga state after each step, support dry-run.

Extracted steps (at minimum):
- `lockPlayersStep`, `createDuelStep`, `waitVrfStep`, `resolveDuelStep`, `adjustBalancesStep`, `notifyPlayersStep`, `unlockPlayersStep`.

**R2 — Retrocompatibilidad total:**
Every existing saga test must pass. Top-level API (`startSaga`, `compensateSaga`) works identically. New step array at composition root; existing test fixtures using mock orchestrator unchanged.

**R3 — irreversible-action-manual:**
After `resolveDuelStep` (USDC paid), if subsequent step fails: saga CANNOT compensate (payout already on-chain). Set `failed-needs-manual`:
- DLQ entry: `dlq:sagas` LPUSH with sagaId, failedStep, error, context.
- Sentry fatal.
- Structured log: `{ action: 'saga_failed_needs_manual', sagaId, step, reason }`.
- Worker continues. Manual resolution by ops.

**R4 — DLQ monitoring:**
Background check every 60s on `LLEN dlq:sagas`:
- depth > 0: warning log.
- depth > 3: Sentry error.
- depth > 10: Sentry fatal.

### 6.2 Scenarios

```gherkin
Scenario: Saga steps execute in order
  Given saga with 7 steps configured
  When startSaga called
  Then steps execute: lockPlayers → createDuel → waitVrf → resolveDuel → adjustBalances → notifyPlayers → unlockPlayers

Scenario: Saga steps compensate in reverse
  Given 7 steps, failure at step 3 (waitVrf)
  When compensation runs
  Then only step 2 compensates (createDuel's cancelDuel)

Scenario: Saga state persisted after each step
  Given a step completes
  Then Redis "saga:duel:{duelId}" updated with currentStep=N, status="running"

Scenario: Retrocompatibilidad - existing tests pass
  Given all existing saga tests (5 test files)
  When step interface refactor applied
  Then all tests pass without modification
  And coverage maintained (>=90% saga module)

Scenario: Retrocompatibilidad - mock orchestrator works
  Given test mocks saga orchestrator (startSaga, compensateSaga)
  When refactor changes internal to steps
  Then mocked API works same way, test passes

Scenario: Irreversible after resolveDuel
  Given saga at step 5 (adjustBalances), after resolveDuel succeeded
  When adjustBalances fails (Redis error)
  Then saga state = "failed-needs-manual"
  And DLQ entry created in "dlq:sagas"
  And Sentry fatal fired
  And saga NOT auto-compensated

Scenario: DLQ monitoring depth > 0 warning
  Given DLQ monitor runs, depth 2
  Then warning logged with depth: 2

Scenario: DLQ monitoring depth > 3 Sentry error
  Given DLQ monitor runs, depth 5
  Then Sentry error with action: 'dlq_high_depth'

Scenario: DLQ monitoring depth > 10 Sentry fatal
  Given DLQ monitor runs, depth 15
  Then Sentry fatal with action: 'dlq_critical_depth'

Scenario: Dry-run validates steps
  Given 7 steps in dry-run mode
  When startSaga(dryRun: true) called
  Then each step's execute called but no side effects
  And summary logged: stepsExecuted: 7, dryRun: true
```

---

## PR 7 — feat(worker) matchmaking: idempotency-key + queue-reconciliation

### 7.1 Requirements

**R1 — idempotency-key (matchmaking layer):**
Idempotency at queue join layer (separate from saga idempotency):
- Generate key: `join:${address}:${gameType}:${tierUsdc}:${timestamp}`.
- `SISMEMBER cryptoduels:mm:idempotency:{gameType}:{tierUsdc} ${key}` to check processed.
- Present: skip join (return success, idempotent).
- Absent: `SADD` key with TTL 600s, then proceed with queue join.
- Prevents duplicate joins from WS retries, network glitches, double-clicks.

**R2 — queue-reconciliation (matchmaking/queue-reconcile.ts):**
Compare Redis matchmaking queue vs on-chain `inDuel`:
1. Read all addresses in Redis queues.
2. Read all addresses `inDuel = true` on-chain via `vault.inDuel(address)`.
3. If address in Redis queue but already `inDuel` on-chain: mismatch (crash during transition).
4. For each: ZREM from Redis queue, log cleanup.
5. Graceful degradation: RPC fail → skip address (don't crash).

**R3 — Invariante idempotency:** For any `(address, gameType, tierUsdc)` within 600s, exactly one join succeeds.

**R4 — Invariante reconciliation:** RPC failure → skip, don't crash. Next cycle retries skipped addresses.

**R5 — RPC degradation:** If RPC completely unavailable (circuit breaker open), skip reconciliation entirely with warning log.

### 7.2 Scenarios

```gherkin
Scenario: Idempotency - first join succeeds
  Given addr1 not in any queue
  When addr1 sends JOIN_QUEUE gameType=0, tierUsdc=1000000
  Then idempotency key added via SADD
  And addr1 added to queue via ZADD
  And response is SUCCESS

Scenario: Idempotency - duplicate within TTL skipped
  Given addr1 in queue and idempotency key exists
  When addr1 sends JOIN_QUEUE again (same gameType, tierUsdc) within 600s
  Then SISMEMBER returns true
  And addr1 NOT added again (no duplicate ZADD)
  And response is SUCCESS (idempotent, not error)

Scenario: Idempotency - after TTL expires
  Given idempotency key expired (> 600s)
  When addr1 sends JOIN_QUEUE
  Then SISMEMBER returns false
  And addr1 added normally

Scenario: Idempotency - different tier separate key
  Given addr1 in queue for tierUsdc=1000000
  When addr1 sends JOIN_QUEUE for tierUsdc=5000000
  Then different idempotency key created (tierUsdc differs)
  And join proceeds (different tier allowed)

Scenario: Queue reconciliation - no mismatches
  Given all queue addresses not inDuel on-chain
  When reconciliation runs
  Then no cleanup actions taken
  And log: matches=N, mismatches=0

Scenario: Queue reconciliation - mismatch detected
  Given addr1 in Redis queue but vault.inDuel(addr1) returns true
  When reconciliation runs
  Then addr1 removed from queue via ZREM
  And cleanup log emitted

Scenario: Queue reconciliation - RPC failure graceful
  Given RPC read fails for some addresses
  When reconciliation runs
  Then processed addresses cleaned up
  And failed addresses skipped with log
  And worker continues operating normally
```

---

## Cross-PR Dependencies

| PR | Depends On | Blocks |
|----|-----------|--------|
| PR 1 | (none) | PR 2-7 (clean rules) |
| PR 2 | PR 1 | PR 6 (nonce persist needed by recovery) |
| PR 3 | PR 2 (ws-api-key for reliable events) | PR 5 (vrf-double-check feeds saga) |
| PR 4 | (none) | (complements all resilience) |
| PR 5 | PR 2 (gas-floor for saga tx gas), PR 3 (vrf-double-check) | PR 6 (step interface uses 120s timeout) |
| PR 6 | PR 5 (step interface extracted), PR 4 (bulkhead for resilience) | (standalone refactor) |
| PR 7 | PR 4 (bulkhead for RPC reads), PR 2 (nonce persist for queue ops) | (standalone matchmaking) |

## Skill Mapping

| PR | Primary Skills |
|----|---------------|
| PR 1 | clean-code |
| PR 2 | operator-wallet-management, resilience-patterns |
| PR 3 | on-chain-event-listener, concurrency-patterns |
| PR 4 | resilience-patterns, redis-patterns |
| PR 5 | saga-orchestration, concurrency-patterns |
| PR 6 | saga-orchestration (step interface major refactor) |
| PR 7 | matchmaking-engine, redis-patterns, concurrency-patterns |