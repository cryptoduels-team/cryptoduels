# Exploration: Effect-TS F3 — Operator Wallet Resilience

**Change**: `effect-f3-operator`
**Phase**: F3 (operator wallet hardening per ADR 0009)
**Date**: 2026-09-04
**Lens**: Binance engineer — risk-first, defense-in-depth, recovery paths without ambiguity
**ADR**: 0009 (F2-F5 roadmap)
**Red Handoff**: 23 RED tests across 5 files + seam stubs (effect-operator-resilience.ts, clients.ts)
**Source observations**: #4853 (grill decisions), #4830 (grill D1-D6), #4852 (F2 review gotchas), #4563 (NonceManager fail-closed), #597 (nonce desync bug), #4193 (Redis fallback), #4689 (async-leaks vitest)

---

## 1. Scope Confirmation

### What Migrates to Effect (F3 — in-place hardening)

The **operator wallet write path** — sequential transaction lifecycle where fund-adjacent mistakes cost real money. This is the "Binance engineer" slice: every failure mode is typed, every retry is bounded, every timeout is explicit.

| Behavior | Current implementation | F3 Effect replacement |
|----------|----------------------|----------------------|
| Transaction send (retry) | No retry on transient RPC failure — single attempt, raw error | `sendOperatorTransaction` — Effect.retry + isTransientOperatorError guard + deterministic fail-fast |
| Transaction simulation (pre-send) | None — raw `sendTransaction` burns gas on revert | `simulatePreSend` — `eth_call` dry-run before real send, revert → OperatorSimulationError (0 gas) |
| Per-attempt timeout | None — RPC hangs block the sequential queue | `withOperatorTimeout` — `Effect.timeout` wrapper, typed OperatorTimeoutError |
| Gas floor enforcement (priority) | `rbf.enforceGasCaps` caps but does NOT floor priority | `enforceOperatorGasCaps` — floor 20 gwei priority + cap 200 gwei fee (Ronin L2 post-migration) |
| Balance monitor RPC | Raw `getBalance()` — no retry, no timeout, hangs forever | Effect retry + timeout on getBalance call within the class |
| Nonce queue sync | Raw `getTransactionCount` — no retry, `.catch(() => {})` swallows errors | Effect retry on sync() RPC call, structured logging replaces swallows |
| Volume cap atomicity | Separate `INCR` + `EXPIRE` — crash window (key without TTL) | Single `eval` Lua script — atomic INCR+EXPIRE |
| Error classification | All errors are `Error` — no distinction between deterministic and transient | 4 typed errors: OperatorSimulationError, OperatorTransientRpcError, OperatorTimeoutError, OperatorDeterministicRevertError |

### What Stays Intact (NOT F3 scope)

| Concern | Why intact | Future phase |
|---------|-----------|-------------|
| NonceQueue class interface | Saga consumes enqueue/drain/sync — signatures unchanged | F4 (saga refactor) |
| VolumeCap class interface | Consumed by bootstrap — signature unchanged | F4 |
| OperatorBalanceMonitor class | Consumed by bootstrap — signature unchanged | F4 |
| `circuit-breaker.ts` / `retry.ts` | Saga bridges — untouched until F4 | F4 |
| `events/effect-listener-resilience.ts` | F2 scope — already merged | N/A |
| Key rotation / health-check | F5 scope (with observability) | F5 |
| ws/saga/*, infra/effect-rpc-layer.ts | F1/F4 scope — PROHIBITED | F4 |

---

## 2. Blast Radius: Who Calls What (Verified)

### `createClients(cfg)` — 1 production caller

| Caller | File | Line | How it uses Clients |
|--------|------|------|---------------------|
| `main()` | `bootstrap.ts` | 66 | Passes `publicClient` to: DuelCreator, EventListener, EventProcessor, DuelReaper, HealthServer, BalanceMonitor; passes `walletClient` to DuelCreator |

**Impact**: `createClients` signature unchanged. The stub `sendOperatorTransaction` in clients.ts (line 153) is the GREEN seam — it delegates to the effect-operator-resilience seam. **No other caller touches it.**

### `NonceQueue` — 2 production callers

| Caller | File | Line | How it uses NonceQueue |
|--------|------|------|----------------------|
| `main()` | `bootstrap.ts` | 79 | `new NonceQueue(publicClient, operatorAddress)` → `sync()`, `drain()` |
| `DuelCreator` | `duels/creator.ts` | (constructor) | `enqueue(id, execute)` — sequential tx lifecycle |

**Impact**: Class interface unchanged. The wiring inserts Effect around `getTransactionCount` inside `sync()` (retry + timeout) and around the silent `.catch(() => {})` calls (structured logging). **Saga sees the same public API.**

### `OperatorBalanceMonitor` — 1 production caller

| Caller | File | Line | How it uses Monitor |
|--------|------|------|---------------------|
| `main()` | `bootstrap.ts` | 297 | `new Monitor(publicClient, operatorAddress, onTierChange)` → `start()`, `stop()` |

**Impact**: Class stays. `getBalance()` call inside `check()` gets wrapped with Effect retry + timeout. **onTierChange callback signature unchanged.**

### `VolumeCap` — 0 direct production callers in bootstrap

| Caller | File | Line | How it uses VolumeCap |
|--------|------|------|----------------------|
| (none in bootstrap) | — | — | VolumeCap is instantiated in the saga layer (not visible in bootstrap.ts) |

**Impact**: `checkAndIncrement()` switches from `INCR` + `EXPIRE` to atomic `eval(LuaScript)`. The `MockRedisStore` `eval` is a no-op by default — tests must override it. **The fallback path (in-memory) needs graceful eval-failure handling.**

---

## 3. Design Tension: Wiring Without Breaking APIs

### Tension 1: NonceQueue.sync() retry — how to insert Effect without changing the class

**Current**: `sync()` calls `this.publicClient.getTransactionCount(...)` directly (line 50-53).

**RED test D1 expects**: 3 retries before success, structured error after exhaustion.

**Solution**: Wrap the single RPC call with `Effect.retry` + `buildOperatorRetrySchedule`. The class method signature stays `async sync(): Promise<void>`. The retry is internal:

```typescript
// Inside NonceQueue.sync() — GREEN wiring
async sync(): Promise<void> {
  const program = pipe(
    Effect.tryPromise({
      try: () => this.publicClient.getTransactionCount({
        address: this.operatorAddress,
        blockTag: 'pending',
      }),
      catch: (e) => e,
    }),
    Effect.retry(buildOperatorRetrySchedule(3, 500, 10_000)),
    Effect.timeout(Duration.millis(15_000)),
  );
  const count = await Effect.runPromise(program);
  this.currentNonce = count;
  logger.info('nonce:synced', { nonce: count, operator: this.operatorAddress });
}
```

**Key constraint**: The class keeps its constructor and public methods unchanged. Effect is an internal wiring detail.

### Tension 2: VolumeCap atomicity — mock-redis-store eval limitation

**Current**: `VolumeCap.checkAndIncrement()` calls `this.redis.incr()` then `this.redis.expire()` separately (lines 48-53).

**RED test E1 expects**: `eval` called once, `incr`/`expire` never called directly.

**Problem**: `MockRedisStore.eval` is a no-op stub (line 425-428 of mock-redis-store.ts). Tests E2 and E3 override it via `mockImplementation`. But the E3 regression test for in-memory fallback uses a mock that throws on `eval` — verifying the code handles eval failure gracefully.

**Solution**: The GREEN VolumeCap must:
1. Use `redis.eval(LUA_SCRIPT, 1, COUNTER_KEY, TTL_SECONDS)` for atomic INCR+EXPIRE
2. On `eval` failure → fall back to in-memory counter (E3 regression)
3. The mock-redis-store eval stub works for E1/E2 because tests override it with `mockImplementation` that simulates INCR+EXPIRE atomically
4. The E3 test verifies graceful degradation when eval is unavailable

**Mock-redis-store gap**: The eval default stub returns `null` — VolumeCap's GREEN code must handle this (e.g., if eval returns null/undefined, fall back to in-memory). The `LuaScript` constant must contain `INCR` and `EXPIRE` for E2 to pass.

### Tension 3: simulatePreSend — how the Vault address flows in

**Current**: No simulation exists. The `createDuel` function in the Vault contract takes `(p1, p2, gameType, tierId)` (abi.ts line 28-38).

**RED test A1**: expects `simulatePreSend(simulationEffect, sendEffect, 'createDuel', VAULT_ADDRESS)` to run simulation first, and on revert return `OperatorSimulationError` with `contractAddress` and `method` fields.

**Solution**: The caller (saga or creator) constructs an `eth_call` simulation effect that encodes `createDuel(p1, p2, gameType, tierId)` with `value: entryAmount`. The Vault address comes from `config.vaultAddress` (already available). The simulation effect is a `Effect.tryPromise` wrapping `publicClient.call(...)`. On revert, `simulatePreSend` maps to `OperatorSimulationError`. On success, it passes the gas estimate to the send effect.

**ABI data**: `vaultAbi` (abi.ts) already has the minimal `createDuel` selector. The encoding is: `encodeFunctionData({ abi: vaultAbi, name: 'createDuel', args: [p1, p2, gameType, tierId] })`.

---

## 4. Pre-Existing Issues (from Brief #4853)

| # | Issue | Status | Verified | Action in GREEN |
|---|-------|--------|----------|-----------------|
| P1 | `4 as any` in tests | RESOLVED (RED batch) | No `as any` found in operator/*.ts grep — already cleaned | None |
| P2 | `redis.disconnect()` → `quit()` in volume-cap.test | RESOLVED (RED batch) | `volume-cap.test.ts:27` uses `redis.quit()` — correct | None |
| P3 | 2 swallows `nonce-queue.ts:141,149` — `.catch(() => {})` | PENDING | Confirmed: lines 141, 149 in nonce-queue.ts | Replace with structured logger.error |
| P4 | Stryker-disabled branch nonce-persist | VERIFY | nonce-persist.ts has no Stryker disable comments — the branch is in nonce-queue.ts (line 107 block statement) | Verify in P10/P11 mutation runs |
| P5 | Property test fast-check delays (A8) | STUB | A8 tests exist but schedule is `Schedule.forever` — will fail | Implement `buildOperatorRetrySchedule` |
| P6 | Fake timers + Effect Schedule | RESOLVED (F2) | F2 enterprise-review verified: `vi.useFakeTimers()` + `advanceTimersByTimeAsync` works with Effect. Pattern reusable from `effect-listener-resilience.test.ts` | Apply same pattern |

---

## 5. Risk Analysis

### R1: Mock-redis-store eval atomicity gap (MEDIUM)

**Risk**: The mock `eval` is a no-op stub. GREEN VolumeCap code must handle `eval` returning `null` gracefully (fall back to in-memory). If the fallback logic is wrong, production Redis atomicity works but test in-memory fallback breaks.

**Mitigation**: E3 regression test explicitly tests eval failure path. E2 test overrides eval with a `mockImplementation` that simulates atomic INCR+EXPIRE. The production Lua script is validated against real Redis (integration test in `volume-cap.test.ts` which already exists).

### R2: Fake timers + Effect retry schedule interaction (LOW)

**Risk**: Effect's `Schedule.recurs` + `addDelay` relies on internal timers. `vi.useFakeTimers()` may interfere with delay measurement.

**Mitigation**: F2 enterprise-review already resolved this for `effect-listener-resilience.test.ts`. The same pattern applies: `vi.useFakeTimers()` in `beforeEach`, `vi.advanceTimersByTimeAsync()` to advance past delays, `vi.useRealTimers()` in `afterEach`. F2's review (observation #4852) confirmed: `Schedule.recurs` (NOT `Schedule.recurrence`), `addDelay(Metadata.attempt)` (NOT `addDelay(n)`), `map` does NOT affect delays.

### R3: NonceQueue.sync() retry changes startup failure semantics (LOW)

**Current**: `sync()` throws immediately on first failure → bootstrap exits (line 82-87 of bootstrap.ts).

**GREEN**: `sync()` retries 3 times before throwing → bootstrap still exits, but startup takes ~3-5s longer on RPC failure.

**Mitigation**: Acceptable. The retry is bounded (3 attempts × 500ms base = max 3.5s added). Bootstrap already has a watchdog timer for shutdown. The retry prevents transient RPC glitches from crashing the worker.

### R4: simulatePreSend eth_call cost (LOW)

**Risk**: Each `createDuel` incurs an extra `eth_call` before the real `sendTransaction`. This doubles the RPC read calls per transaction.

**Mitigation**: `eth_call` is free (no gas charged). The RPC limit is 100 req/s — one extra read per tx is negligible. The benefit is zero gas burned on preventable reverts (G1 grill decision).

### R5: Stryker mutation score on new Effect code (MEDIUM)

**Risk**: Effect combinators (`Effect.retry`, `Effect.timeout`, `Schedule.recurs`) produce complex control flow that Stryker may struggle to kill. The D4 bar requires mutation ≥80%.

**Mitigation**: The RED tests are designed to kill mutations (every stub returns wrong values → every test fails). The property test A8 covers parameter space. The seam pattern (pure functions, no classes) makes each function independently testable.

---

## 6. Key Gotchas for GREEN Phase

1. **Effect 4.0.0-rc.112 APIs** (from F2 review #4852):
   - `Schedule.recurs(n)` NOT `Schedule.recurrence` or `Schedule.forever`
   - `addDelay(Metadata.attempt)` returns `Effect<Duration>`, NOT `addDelay(n)` directly
   - `map` on a schedule does NOT affect delay calculation
   - Import from `effect` directly: `Schedule`, `Duration`, `Effect`, `Cause`, `Data`

2. **Error classification rules**:
   - Deterministic: `execution reverted`, `call revert exception`, `insufficient funds` → fail-fast, 0 retries
   - Transient: `ECONNRESET`, `ETIMEDOUT`, `rate limit`, `nonce too low`, `replacement underpriced` → retry
   - Unknown: NOT transient (conservative — don't retry unknown errors)

3. **Gas floor**: Ronin L2 post-migration drops txs with `maxPriorityFeePerGas < 20 gwei`. The floor MUST be enforced independently of `rbf.enforceGasCaps` which only caps.

4. **Lua script format for VolumeCap**: Must contain `INCR` and `EXPIRE`/`PEXPIRE`. The eval call signature is `redis.eval(script, numkeys, key, ...args)`. Mock-redis-store eval receives `(script, keys, ...args)`.

5. **async-leaks** (from #4689): All new tests must use `Effect.runPromiseExit` or `Effect.runPromise` and ensure Effect fibers are properly scoped. Use `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync()` to settle Effect schedules.

---

## 7. Tension Resolution Summary

| Tension | Resolution | Risk |
|---------|-----------|------|
| NonceQueue API unchanged | Effect retry wraps getTransactionCount inside sync() — external signature stays `async sync(): Promise<void>` | Low |
| VolumeCap atomicity in mock | Tests override eval mockImplementation; production uses real Lua; E3 regression covers fallback | Medium |
| simulatePreSend Vault address | Caller constructs eth_call with vaultAbi + config.vaultAddress; simulatePreSend receives contractAddress as param | Low |
| BalanceMonitor class stays | getBalance() call inside check() gets Effect retry+timeout — class API unchanged | Low |
| Fake timers + Effect Schedule | Pattern proven in F2 — reuse same beforeEach/afterEach + advanceTimersByTimeAsync | Low |

---

## 8. File Inventory (23 source lines + 5 RED files)

| File | Lines | Status | GREEN action |
|------|-------|--------|-------------|
| `effect-operator-resilience.ts` | 152 | STUBS | Implement all 7 functions |
| `effect-operator-resilience.test.ts` | 347 | RED (23 tests) | All must pass after GREEN |
| `clients.ts` | 158 | STUB wrapper | Wire sendOperatorTransaction to effect seam |
| `clients.resilience.test.ts` | 72 | RED (3 tests) | B1 must pass after GREEN |
| `balance-monitor.ts` | 150 | No retry/timeout | Wrap getBalance with Effect retry+timeout |
| `balance-monitor.resilience.test.ts` | 125 | RED (4 tests) | C1/C2 must pass after GREEN |
| `nonce-queue.ts` | 203 | 2 swallows + no sync retry | Add Effect retry to sync(), fix swallows |
| `nonce-queue.resilience.test.ts` | 146 | RED (5 tests) | D1/D2/D3 must pass after GREEN |
| `volume-cap.ts` | 85 | Separate INCR+EXPIRE | Switch to atomic eval Lua script |
| `volume-cap.resilience.test.ts` | 157 | RED (5 tests) | E1/E2/E3 must pass after GREEN |
| `rbf.ts` | 55 | Clean | No changes (enforceGasCaps already correct) |
| `tx-limiter.ts` | 20 | Clean | No changes |
| `nonce-persist.ts` | 104 | Clean | No changes |
| `abi.ts` | 199 | Clean | No changes (createDuel ABI already minimal) |

---

## 9. Ready for Proposal

**Status**: READY

The exploration resolves all design tensions. The GREEN phase has a clear path:
1. Implement `effect-operator-resilience.ts` stubs (7 functions, pure Effect combinators)
2. Wire `clients.ts` sendOperatorTransaction wrapper
3. Hardening passes on balance-monitor.ts (retry+timeout on getBalance)
4. Hardening passes on nonce-queue.ts (retry on sync, fix swallows)
5. Hardening pass on volume-cap.ts (atomic Lua eval)

All 23 RED tests + 3 B1/B2 tests + 4 C tests + 5 D tests + 5 E tests = **40 tests** define the exact desired behavior. No API signatures change. The saga layer sees the same classes and methods.

**next_recommended**: `propose`
