# Proposal: Effect-TS F3 — Operator Wallet Resilience

**Change**: `effect-f3-operator`
**Phase**: F3 (operator wallet hardening per ADR 0009)
**Date**: 2026-09-04
**Status**: PROPOSED
**Engram**: #4856 (topic: `sdd/effect-f3-operator/proposal`)

---

## 1. Intention

Harden the operator wallet **write path** — the sequential transaction lifecycle where fund-adjacent mistakes cost real money. Every failure mode becomes typed, every retry bounded, every timeout explicit. This is the "Binance engineer" slice: defense-in-depth on the only code path that moves escrow and prize funds.

The approach is **in-place wiring**: classes keep their public APIs; Effect-TS combinators are inserted internally around RPC calls. The single new seam (`effect-operator-resilience.ts`) provides pure Effect primitives — no I/O, no classes — that callers wire into existing classes. Blast radius is 1 caller per class.

**Deferred to F5**: key rotation / health-check (grill decision G5).

---

## 2. Scope — Exact File List

### GREEN will touch these 6 files:

| File | Action | Lines est. |
|------|--------|-----------|
| `apps/worker/src/operator/effect-operator-resilience.ts` | Implement 7 functions from stubs | ~120 net |
| `apps/worker/src/operator/clients.ts` | Wire `sendOperatorTransaction` to seam (B1) | ~15 net |
| `apps/worker/src/operator/balance-monitor.ts` | Wrap `getBalance` with Effect retry+timeout in `check()` | ~30 net |
| `apps/worker/src/operator/nonce-queue.ts` | Add Effect retry to `sync()`, fix 2 silent `.catch(() => {})` (P3) | ~35 net |
| `apps/worker/src/operator/volume-cap.ts` | Replace `incr()+expire()` with atomic `eval(LuaScript)` | ~25 net |
| `apps/worker/src/operator/rbf.ts` | No changes — `enforceGasCaps` already correct | 0 |

### GREEN will NOT touch (scope boundary):

| Path | Why excluded |
|------|-------------|
| `ws/saga/*` | F4 scope — PROHIBITED |
| `infra/circuit-breaker.ts` | F4 scope — saga bridges |
| `infra/retry.ts` | F4 scope — saga bridges |
| `infra/effect-rpc-layer.ts` | F1 scope — already merged |
| `events/effect-listener-resilience.ts` | F2 scope — already merged |
| `apps/web/*` | Frontend — no operator wallet UI changes |

---

## 3. Approach: Seam + Wiring + Pre-Existing Fixes

### 3.1 The Seam: `effect-operator-resilience.ts` (7 functions)

Pure Effect combinators, zero I/O. Implements:

| Function | Purpose | Tests |
|----------|---------|-------|
| `buildOperatorRetrySchedule(max, base, maxMs)` | Exponential backoff with jitter via `Schedule.recurs` + `addDelay(Metadata.attempt)` | A8 (property) |
| `withOperatorTimeout(effect, ms, method)` | `Effect.timeout` → `OperatorTimeoutError` on expiry | A5 |
| `enforceOperatorGasCaps(params)` | Floor 20 gwei priority + cap 200 gwei fee (Ronin L2) | A6 |
| `isDeterministicRevert(error)` | Classify `execution reverted` / `call exception` → true | A7 |
| `isTransientOperatorError(error)` | Classify `ECONNRESET` / `ETIMEDOUT` / `rate limit` → true | A7 |
| `simulatePreSend(sim, send, method, addr)` | Run `eth_call` dry-run → `OperatorSimulationError` on revert, passthrough on success | A1, A2 |
| `sendOperatorTransaction(sendEffect, method)` | `Effect.retry` + `isTransientOperatorError` guard + timeout | A3, A4 |

**Effect 4.0.0-rc.112 gotchas** (from F2 review #4852):
- `Schedule.recurs(n)` — NOT `Schedule.forever` or `Schedule.recurrence`
- `addDelay(Metadata.attempt)` returns `Effect<Duration>` — NOT `addDelay(n)` directly
- `map` on schedule does NOT affect delay calculation
- Import from `effect` directly: `Schedule`, `Duration`, `Effect`, `Cause`, `Data`

### 3.2 Wiring: Class-by-Class

**NonceQueue.sync()** (G4):
- Wrap `publicClient.getTransactionCount(...)` with `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(15_000))`
- Class signature stays `async sync(): Promise<void>` — internal detail only
- Fix P3: replace `.catch(() => {})` at L141 and L149 with structured `logger.error`

**OperatorBalanceMonitor.check()** (G2):
- Wrap `publicClient.getBalance(...)` with `Effect.tryPromise` + `buildOperatorRetrySchedule` + `Effect.timeout`
- On failure: return status with `operatorRon: 0n` (current behavior preserved)
- Class API unchanged — `check()` returns `Promise<BalanceStatus>`

**VolumeCap.checkAndIncrement()** (G3):
- Replace `redis.incr(key)` + `redis.expire(key, ttl)` with `redis.eval(LUA_SCRIPT, 1, key, ttl)`
- Lua script: `local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return c`
- On `eval` failure → fall back to in-memory counter (E3 regression)
- Mock-redis-store: tests override `eval` with `mockImplementation` simulating atomic INCR+EXPIRE

**clients.ts sendOperatorTransaction** (B1):
- Delegate to `sendOperatorTransaction` from `effect-operator-resilience.ts`
- Type the wrapper: `(sendEffect: Effect.Effect<\`0x\${string}\`, unknown>, method: string) => Effect.Effect<...>`
- Remove the `throw new Error('NotYetImplemented')` stub

### 3.3 Pre-Existing Fixes (P3)

| Issue | Location | Fix |
|-------|----------|-----|
| Silent `.catch(() => {})` on sync failure | `nonce-queue.ts:141` | Replace with `logger.error('nonce:sync_retry_failed', { id, error: String(err) })` |
| Silent `.catch(() => {})` on sync failure | `nonce-queue.ts:149` | Replace with `logger.error('nonce:sync_after_nonce_error_failed', { id, error: String(err) })` |

---

## 4. Acceptance Criteria

The change is GREEN when **all** of these pass:

### 4.1 RED Tests → GREEN (34 tests)

| File | Tests | Group |
|------|-------|-------|
| `effect-operator-resilience.test.ts` | 18 tests | A1–A8 (simulación, retry, determinístico, timeout, gas, errores, property) |
| `clients.resilience.test.ts` | 2 tests | B1 (sendOperatorTransaction routes through seam) |
| `balance-monitor.resilience.test.ts` | 4 tests | C1–C2 (getBalance retry, timeout survival) |
| `nonce-queue.resilience.test.ts` | 5 tests | D1–D3 (sync retry, timeout, structured logging) |
| `volume-cap.resilience.test.ts` | 5 tests | E1–E3 (atomic eval, Lua script, in-memory fallback) |

**Total: 34 RED tests → 34 GREEN**

### 4.2 Existing Suites Remain Green

All pre-existing tests in `apps/worker/src/operator/*.test.ts` (non-resilience) must continue passing. No regressions.

### 4.3 Bar D4 (Grill #4830)

| Gate | Threshold | Blocking |
|------|-----------|----------|
| Mutation score (Stryker) | ≥ 80% | YES — blocks merge |
| Property tests (fast-check) | ≥ 1 per new Effect pipeline | YES — A8 provides 2 |
| Anti-pattern grep (TODO/FIXME/console.log/as any) | 0 | YES — blocks merge |
| Pre-existing bugs unfixed | 0 | YES — P3 fixed in this PR |

### 4.4 Quality Gates

- `tsc --noEmit` 0 errors
- `pnpm --filter worker test` 0 failures
- No new `as any` casts
- No `console.log` — structured logging only
- No API signature changes to NonceQueue, VolumeCap, OperatorBalanceMonitor, or Clients

---

## 5. Forecast (Review Workload Guard)

| Metric | Estimate |
|--------|----------|
| Source files modified | 5 (effect-operator-resilience.ts, clients.ts, balance-monitor.ts, nonce-queue.ts, volume-cap.ts) |
| Test files (RED → GREEN) | 5 |
| **Total files** | **~10** |
| Net lines added (source) | ~225 (seam 120 + wiring 105) |
| Net lines added (tests) | 0 (tests already committed) |
| **Total net lines** | **~225** (comparable to F2 at ~2500 incl. tests) |
| Estimated review time | MODERATE — seam is pure functions, wiring is mechanical |
| SDD task breakdown | 5 tasks (seam impl, clients wiring, balance-monitor, nonce-queue, volume-cap) |

---

## 6. Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Mock-redis-store eval returns null | MEDIUM | E3 regression test covers fallback; E2 overrides eval with mockImplementation |
| Fake timers + Effect Schedule interaction | LOW | Pattern proven in F2 (#4852) — reuse `vi.useFakeTimers()` + `advanceTimersByTimeAsync()` |
| NonceQueue.sync() retry delays startup | LOW | Bounded (3 × 500ms = max 3.5s added); bootstrap has watchdog |
| simulatePreSend doubles RPC reads | LOW | `eth_call` is free; 1 extra read per tx negligible at 100 req/s |
| Stryker mutation on Effect combinators | MEDIUM | RED tests designed to kill mutations; A8 property test covers parameter space |

---

## 7. Result Contract

```
status: PROPOSED
executive_summary: >
  F3 operator wallet resilience — 7 pure Effect functions in a seam +
  4 in-place class hardening passes. 34 RED tests define exact GREEN
  behavior. No API changes. Blast radius: 1 caller per class.
  Estimated ~225 net lines across ~10 files.
artifacts:
  engram: "#4856"
  topic_key: "sdd/effect-f3-operator/proposal"
  file: "openspec/changes/effect-f3-operator/proposal.md"
next_recommended: spec
risks: [mock-redis eval null, fake timers + Effect, startup delay, RPC doubling, Stryker mutation]
skill_resolution: >
  sdd-propose loaded and followed. All inputs consumed:
  exploration.md (257 lines), Engram #4853 (grill), #4852 (F2 gotchas),
  5 RED test files (34 tests). No production code touched.
```
