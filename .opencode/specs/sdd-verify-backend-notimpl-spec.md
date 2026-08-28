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

---

<!-- Split for repo convention (<=400 LoC per source/doc file).
     Continuation lives in sdd-verify-backend-notimpl-spec-appendix.md -->
