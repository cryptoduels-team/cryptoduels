# SDD verify-backend-notimpl — Spec Appendix

> Continuation of `sdd-verify-backend-notimpl-spec.md`, starting at its "PR 5 — feat(worker) saga: vrf-timeout + saga-timeout + dryrun-replay + readonly-payloads" section.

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