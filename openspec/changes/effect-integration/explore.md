# Exploration: Effect-TS Integration — First Slice F1

**Change**: `effect-integration`
**Date**: 2026-09-03
**Scope**: F1 ONLY — `apps/worker/src/infra/` resilience (resilient-rpc + retry replacement)
**Lens**: Binance engineer (incremental, risk-isolated, reversible)

---

## 1. Problem Definition

The worker backend has hand-rolled resilience primitives: `CircuitBreaker` (~144 lines), `withRetry` (~140 lines), and `resilient-rpc.ts` (~104 lines) wrapping them around viem `PublicClient`. These work correctly (234 infra tests pass) but are bespoke code that duplicates what Effect-TS provides as typed, composable, well-tested primitives.

The director's directive is: "use Effect, not just TypeScript" — adopt Effect-TS for the worker's infrastructure layer, starting with the RPC resilience slice. The goal is to replace hand-rolled internals with Effect primitives while preserving the exact same behavioral contract (verified by 1:1 contract tests).

**Why Effect instead of another dep?** Prior session #4491 rejected cockatiel under the ponytail ladder ("already-installed dep solves it"). The difference: cockatiel would be a single-purpose library adding a dependency for one feature. Effect is a foundational FP runtime the director explicitly chose for the entire worker backend (typed errors, structured concurrency, DI via Layers). F1 is the incremental first slice of that adoption — it's not adding a dep for one feature, it's installing the runtime and proving it works on a narrow, well-tested surface. What must be true for this to pay off: Effect adoption continues through F2-F5 (matchmaking, typed errors, saga, state recovery). If F1 ships and nothing follows, we've added ~27MB for a retry wrapper — net negative.

---

## 2. Current-State Map

### File Inventory (F1 scope)

| File | Lines | Role | Fate |
|------|-------|------|------|
| `resilient-rpc.ts` | 104 | Wraps PublicClient.request with CB + retry | **DELETE** — replaced by effect-rpc-layer.ts |
| `retry.ts` | 140 | `withRetry()` + `isTransientError()` (deprecated) | **DELETE** — Effect.Schedule replaces withRetry |
| `circuit-breaker.ts` | 144 | `CircuitBreaker` class + `CircuitOpenError` | **KEEP** — saga imports it directly (fund-adjacent) |
| `error-classification.ts` | 123 | `isRetryableError()` allowlist+denylist | **KEEP** — domain logic, Effect retry policy consumes it |
| `effect-rpc-layer.ts` | 73 (stub) | Typed errors + stub API | **IMPLEMENT** — becomes the real module |
| `effect-rpc-layer.test.ts` | 261 | 9 RED tests (all failing) | **GO GREEN** — tests already express desired contract |
| `backoff.ts` | 55 | Decorrelated jitter (standalone) | **OUT OF SCOPE** — used by WS reconnect, not by F1 |
| `jitter.ts` | 21 | TTL jitter (standalone) | **OUT OF SCOPE** — used by Redis keys |

### Import Graph (F1-relevant)

```
resilient-rpc.ts
├── circuit-breaker.ts (CircuitBreaker, CircuitBreakerOptions, CircuitState)
├── retry.ts (isTransientError, RetryOptions, withRetry)
│   └── error-classification.ts (isRetryableError) ← PRESERVED
└── logger.ts

circuit-breaker.ts (DIRECT importers — NOT via resilient-rpc)
├── ws/saga/create-duel-saga.ts ← FUND-ADJACENT, MUST KEEP WORKING
│   └── new CircuitBreaker({...}), .execute(), .reset()
├── __tests__/infra.test.ts (CircuitBreaker, CircuitOpenError)
├── circuit-breaker.test.ts, .property.test.ts, .bdd.test.ts
└── resilient-rpc.test.ts (CircuitOpenError only)
```

### Composition Root

`operator/clients.ts` line 109: `const publicClient = wrapWithResilience(rawPublicClient)` — single call site. The `publicClient` is then used by the entire worker (event listener, saga deps, operator tx).

### Contract Tests (1:1 Safety Net)

| Test file | Tests | What it verifies |
|-----------|-------|------------------|
| `resilient-rpc.test.ts` | 9 | wrapWithResilience: pass-through, transient retry, revert no-retry, CB open after 5, OPEN reject, OPEN→HALF_OPEN→CLOSED, HALF_OPEN→OPEN, getCircuitState wrapped, getCircuitState unknown |
| `effect-rpc-layer.test.ts` | 9 (RED) | Identical behavioral contract, adapted for EffectRpcService API shape |

---

## 3. Integration Approach

### 3a. Effect Primitives Mapping

| Hand-rolled | Effect 4.0 RC equivalent | Notes |
|-------------|--------------------------|-------|
| `withRetry(fn, opts)` | `Effect.retry(fn, { while, schedule })` | `Schedule.recurs(n)` + `Schedule.addDelay` for exponential backoff |
| `CircuitBreaker` class | Custom Effect State machine OR `Effect.circuitBreaker` (if available) | Effect doesn't have a built-in CB — we build a small one using `Ref` + `Effect.gen` |
| `isTransientError()` predicate | Consumed as `while: (error) => isTransientError(error)` in retry policy | Domain logic preserved, Effect just consumes it |
| `CircuitOpenError` | `Data.TaggedError('RpcCircuitOpenError')` — already in stub | Typed error, pattern-matchable |
| `WeakMap<PublicClient, CB>` | `WeakMap<PublicClient, EffectRpcService>` or internal to Layer | Public API preserved |

### 3b. Public API Preservation

The existing public API must remain byte-compatible:

```typescript
// KEEP — same signature, same behavior
export function wrapWithResilience(client: PublicClient, options?: ResilientRpcOptions): PublicClient;
export function getCircuitState(client: PublicClient): CircuitState | 'unknown';
```

**Implementation strategy**: The new `effect-rpc-layer.ts` internally creates an Effect-based resilience pipeline but presents the same function signatures. `wrapWithResilience` still takes a `PublicClient`, still returns the same `PublicClient` with `.request` intercepted. `getCircuitState` still reads from a `WeakMap<PublicClient, ...>`. The only internal change: the intercepting function runs through `Effect.runPromise` instead of raw `cb.execute(withRetry(...))`.

This means `operator/clients.ts` needs **zero changes** — the import and call site stay identical.

### 3c. The Saga-Bridge Question (ANALYZED)

**The problem**: `create-duel-saga.ts` (fund-adjacent, 397 lines) imports `CircuitBreaker` directly from `circuit-breaker.ts`. It creates its own instance (`new CircuitBreaker({name: 'createDuel', ...})`), calls `.execute()`, and exposes `.reset()` via `resetDuelCircuitBreaker()`. The saga is NOT in F1 scope.

**Option A: Thin Facade (RECOMMENDED)**
- Keep `circuit-breaker.ts` as-is with its current implementation.
- The saga continues importing `CircuitBreaker` from `../../infra/circuit-breaker.js`.
- `resilient-rpc.ts` is deleted; `effect-rpc-layer.ts` replaces it for the PublicClient wrapping use case.
- `circuit-breaker.ts` remains a standalone module that happens to also serve the saga.
- **Pros**: Zero saga changes, zero fund-adjacent risk, clean separation, F1 stays narrow.
- **Cons**: Two circuit breaker implementations exist (Effect-based in effect-rpc-layer, hand-rolled in circuit-breaker.ts). This is temporary — F4 (saga refactor) will migrate the saga.
- **Effort**: Low — no saga touch at all.

**Option B: Shared Effect CB Core**
- Rewrite `circuit-breaker.ts` to use Effect internally (Ref + State machine).
- Export the same `CircuitBreaker` class API but backed by Effect.
- Saga imports stay identical.
- **Pros**: Single CB implementation, no duplication.
- **Cons**: Touches fund-adjacent code (saga depends on it), Effect runtime required even for non-Effect callers, forces Effect on the saga before F4 scope, higher blast radius for F1.
- **Effort**: Medium — requires Effect runtime in saga tests, potential test breakage.

**Recommendation**: **Option A (Thin Facade)**. The duplication is intentional and temporary. F1's job is to prove Effect works on a narrow surface (RPC resilience) with zero blast radius on fund-adjacent code. The saga migration is explicitly F4 scope. Keeping the hand-rolled CB for the saga is not tech debt — it's a deliberate bridge documented in the F2-F5 roadmap.

### 3d. Implementation Outline (for design phase)

1. **Typed errors** — already in stub, keep as-is (`RpcTimeoutError`, `RpcCircuitOpenError`, `RpcTransientError`, `RpcRevertNotRetriedError`)
2. **EffectRpcService** — implement using `Effect.gen` + `Effect.retry` + `Schedule`
3. **Circuit breaker** — implement as a small Effect `Ref`-based state machine inside effect-rpc-layer.ts (not exported — internal to the module)
4. **wrapWithResilience** — create the Effect pipeline, wrap with `Effect.runPromise`, intercept `client.request`
5. **getCircuitState** — read from internal WeakMap, same as current
6. **Error classification** — `isRetryableError` used as `while` predicate in the retry schedule

---

## 4. Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Contract drift** — new impl diverges from 9 contract tests | HIGH | Tests are the spec; 1:1 mirror already written. GREEN = correct. |
| **Fund-adjacent proximity** — saga imports circuit-breaker.ts | HIGH | Option A: do NOT touch circuit-breaker.ts. Saga untouched. |
| **RC stability** — effect@4.0.0-rc.112 may have bugs | MEDIUM | Exact pin, isolated to one module, tsc --noEmit gate, contract tests as safety net. Review date when 4.0 stable ships (Q3/Q4 2026). |
| **Learning curve** — Effect.gen, Schedule, Ref patterns | LOW | Stub + RED tests already define the target. Implementation is mechanical once patterns are clear. |
| **Performance** — Effect.runPromise overhead vs raw async | LOW | RPC calls are I/O-bound (10ms+ latency); Effect overhead is negligible. Measure if concerned. |
| **Bundle size** — effect@27MB unpacked | LOW | Worker is server-side; bundle size irrelevant. Tree-shaking reduces runtime footprint. |
| **pnpm install issues** — Windows "Acceso denegado" on node_modules | LOW | Already reconciled (effect accessible via hoisted root). Documented in #4814. |

---

## 5. Alternatives Considered

### 5a. Cockatiel (rejected — prior decision, session #4491)

Ponytail ladder rung 4: "already-installed dependency solves it?" — at the time, there was no installed dep. Cockatiel would add a single-purpose CB+retry library. Rejected because: (a) <100 lines of hand-rolled code, (b) zero deps, (c) fully typed, (d) testable. **Why Effect is different**: Effect is not a single-purpose lib — it's a foundational runtime the director chose for the entire backend. F1 is the first slice of a multi-phase adoption, not a one-off feature addition. The ponytail ladder still applies: if this were just about replacing a CB, cockatiel or keeping hand-rolled would win. But the directive is "adopt Effect-TS" — the ladder's rung 4 ("already-installed") now applies because `effect@4.0.0-rc.112` IS installed.

### 5b. Keep hand-rolled (status quo)

Pros: zero risk, zero new deps, proven code.
Cons: doesn't fulfill the director's directive. Two separate resilience implementations if Effect is adopted elsewhere later. No typed errors in the retry/CB layer.

### 5c. Full Effect adoption (all infra at once)

Pros: single runtime, consistent patterns.
Cons: violates F1 scope constraint. Touches bulkhead, pubsub, player-mutex, redis, event-bus — massive blast radius. Not reversible.

---

## 6. Ponytail Audit: What Gets Deleted vs Bridged

### DELETED (net negative LOC)
| What | Lines | Replacement |
|------|-------|-------------|
| `retry.ts` (entire file) | 140 | Effect.Schedule + Effect.retry in effect-rpc-layer.ts |
| `resilient-rpc.ts` (entire file) | 104 | effect-rpc-layer.ts (same public API, Effect internals) |
| Hand-rolled CB internals in resilient-rpc.ts | ~30 | Effect Ref-based CB in effect-rpc-layer.ts |

**Net deletion**: ~244 lines of hand-rolled resilience code.

### BRIDGED (kept as-is, documented as temporary)
| What | Lines | Why |
|------|-------|-----|
| `circuit-breaker.ts` | 144 | Saga imports it directly. F4 scope migrates it. |
| `error-classification.ts` | 123 | Domain logic. Effect retry policy consumes `isRetryableError` as predicate. |

### IMPLEMENTED (new code in effect-rpc-layer.ts)
| What | Est. lines | Notes |
|------|-----------|-------|
| Effect CB state machine (Ref-based) | ~40 | Internal to module, not exported |
| Effect retry schedule | ~15 | `Schedule.recurs` + `Schedule.addDelay` + `isRetryableError` |
| wrapWithResilience body | ~30 | Effect.gen → Effect.runPromise, intercept client.request |
| getCircuitState body | ~5 | WeakMap lookup, same as current |
| Typed errors | ~25 | Already in stub, unchanged |

**Estimated net**: effect-rpc-layer.ts goes from 73 (stub) to ~150 lines. Total F1 delta: -244 (deleted) + 150 (new) = **-94 lines net**.

---

## 7. Open Questions for Spec/Design

1. **Effect CB implementation**: Should the internal CB use `Effect.Ref` (functional) or a class-backed-by-Ref (more familiar to OOP readers)? The stub tests don't care about internals — they test behavior.

2. **TestClock vs vi.useFakeTimers**: The stub already chose `vi.useFakeTimers()` for consistency. Confirm this stays — Effect's TestClock adds ceremony without benefit for these unit tests.

3. **Error wrapping**: When Effect catches a non-transient error (e.g., contract revert), should it re-throw as-is (current behavior) or wrap in `RpcRevertNotRetriedError`? The contract tests expect the original error message to survive — re-throw as-is is correct.

4. **Logging**: Current resilient-rpc.ts logs `'rpc:resilience_enabled'` on wrap. Should the new module preserve this log line? The tests mock logger, so it's untested — but it's useful for production debugging.

5. **`isTransientError` deprecation**: retry.ts exports deprecated `isTransientError`. After retry.ts is deleted, this export disappears. Any callers? Grep shows only retry.ts and its tests use it. Safe to delete.

---

## 8. F2-F5 Roadmap Summary

| Phase | Scope | Effect Primitives | Risk Level | Depends On |
|-------|-------|-------------------|------------|------------|
| **F1** (NOW) | `infra/resilient-rpc` + `retry` replacement | Schedule, Retry, Ref (CB), Data.TaggedError | LOW — isolated, contract-tested | — |
| **F2** | Matchmaking queue resilience | Effect Pipeline for queue operations, typed errors | MEDIUM — touches Redis, queue pairing | F1 proven |
| **F3** | Typed error hierarchy (worker-wide) | Effect Data.TaggedError across all modules, Cause pattern | MEDIUM — widespread type changes | F1 + F2 |
| **F4** | Saga refactor (create-duel-saga) | Effect.gen for saga steps, Layer DI, migrate from hand-rolled CB | HIGH — fund-adjacent, multi-step flows | F1 + F3 |
| **F5** | State recovery + event sourcing | Effect Fibers for concurrent event processing, Ref for state | HIGH — startup, crash recovery | F1-F4 |

**Review date**: When Effect 4.0 stable ships (Q3/Q4 2026), review RC pin and update to stable.

---

## 9. Measured Facts Summary

- Baseline: **234 infra tests PASS** (23 files) — zero failures
- Effect 4.0 RC.112: installed, lockfile reconciled, tsc --noEmit exits 0
- Stub: 74 lines, 9 RED tests (all compile clean, all fail with "not implemented")
- `circuit-breaker.ts` importers: resilient-rpc.ts + saga + 4 test files
- `retry.ts` importers: resilient-rpc.ts + tests ONLY (deletable)
- `wrapWithResilience` call sites: `operator/clients.ts` line 109 (single)
- Saga CB API surface: `new CircuitBreaker({...})`, `.execute(fn)`, `.reset()`
- Prior session constraints: tsc --noEmit exit 0, functions ≤20 lines, no @ts-ignore, detectAsyncLeaks: true

---

## 10. Ready for Proposal

**Yes** — all constraints are resolved:
- Scope is bounded (F1 only, F2-F5 documented as roadmap)
- API surface is defined (wrapWithResilience + getCircuitState preserved)
- Saga-bridge decision is made (Option A: thin facade, circuit-breaker.ts untouched)
- Contract tests are written (9 RED tests = the behavioral spec)
- Effect 4.0 RC API is verified (Context.Service two-stage, Data.TaggedError, Schedule)
- No open blockers remain

**Next phase**: `sdd-propose` — create the change proposal with intent, scope, and approach.

---

## Erratum (2026-09-03)

**Section 9, "retry.ts importers" line**: The original claim that `retry.ts` importers are "resilient-rpc.ts + tests ONLY (deletable)" was **falsified** by grep. The code-review graph was stale (built on a different SHA). Direct grep is ground truth.

**Actual retry.ts importers** (grep-confirmed):

| File | Import |
|------|--------|
| `resilient-rpc.ts:22` | `isTransientError, type RetryOptions, withRetry` (deleted in F1) |
| `ws/saga/materialize-duel-from-receipt.ts:23` | `withRetry, isTransientError` — saga, fund-adjacent |
| `ws/saga/receipt-check.ts:13` | `isTransientError` — saga, fund-adjacent |
| `__tests__/infra.test.ts:11` | `isTransientError, withRetry` — infra tests |
| `retry.test.ts`, `retry.bdd.test.ts`, `retry.property.test.ts` | own module tests |

**Correction**: `retry.ts` STAYS UNTOUCHED in F1. The saga consumers (`materialize-duel-from-receipt.ts`, `receipt-check.ts`) are fund-adjacent and OUT of F1 scope. Two bridge files are now documented: `circuit-breaker.ts` (saga CB, F4 migrates) + `retry.ts` (saga retry, F4 migrates). This erratum supersedes the corresponding claim in Section 9 and in the proposal.md scope table.
