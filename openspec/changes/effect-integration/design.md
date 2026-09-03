# Design: Effect-TS Integration — F1 Infra Resilience Slice

## Technical Approach

Replace `resilient-rpc.ts` internals with Effect-TS primitives (`Effect.retry`, `Schedule`, `Ref`-based CB, `Effect.timeout`) while preserving byte-compatible PublicClient API. Plain functions + WeakMap (no Layer/Service — single consumer, ponytail YAGNI). The 9 existing RED tests in `resilient-rpc.test.ts` are re-pointed to the new module (equivalence net); `effect-rpc-layer.test.ts` is slimmed to ONLY new-behavior tests (timeout, typed-error assertions).

## Architecture Decisions

### Decision: Plain Functions vs Effect Layer/Service

**Choice**: Plain functions + WeakMap (same pattern as legacy `resilient-rpc.ts`)
**Alternatives considered**: Effect `Layer.effect(Service, ...)` two-stage pattern
**Rationale**: Single consumer (`operator/clients.ts` line 109 passes a viem `PublicClient`). Layer adds ceremony (Context.Service, Layer.build, Effect.provide) without a second consumer. Ponytail ladder: "no speculative abstraction." The exported API is `wrapWithResilience(client: PublicClient, options?) → PublicClient` — identical shape to legacy. Effect is used INTERNALLY for composition (retry, schedule, timeout), not as a DI boundary.

### Decision: CircuitState Casing

**Choice**: Export UPPERCASE `'CLOSED' | 'OPEN' | 'HALF_OPEN'` matching legacy `circuit-breaker.ts`
**Alternatives considered**: Lowercase (stub default), mixed
**Rationale**: MUST-RESOLVE constraint #2. `getCircuitState` is consumed by health checks and monitoring. Legacy consumers assert UPPERCASE. Both test suites assert UPPERCASE literals. The stub's `CircuitState` type (`'closed' | 'open' | 'half_open'`) is corrected to UPPERCASE.

### Decision: timeoutMs — NEW in F1

**Choice**: `Effect.timeout(ms)` wrapping the inner request Effect, mapped to `RpcTimeoutError`
**Alternatives considered**: `AbortSignal.timeout()` (manual), viem transport `timeout` option
**Rationale**: NEW behavior — legacy had no per-call timeout (viem transport `timeout: 10_000` was the only bound). `timeoutMs` defaults to `10_000` matching the viem transport default in `operator/clients.ts` line 104. `Effect.timeout` integrates cleanly with `Effect.retry` — timeout fires on the entire retry pipeline (per-call semantics). Spec Req1Sc4 must be amended to note "NEW in F1."

### Decision: CB Counting Semantics

**Choice**: Count per-CALL (not per-attempt). One `wrapWithResilience` call that exhausts retries = 1 CB failure.
**Alternatives considered**: Count per-attempt (each retry increments failure count)
**Rationale**: Matches legacy `resilient-rpc.ts` behavior. `cb.execute(() => withRetry(...))` — the CB sees the outer promise. If `withRetry` exhausts and throws, CB counts 1 failure. The Effect pipeline must preserve this: CB check → Effect retry → CB success/failure count.

### Decision: retry.ts Bridge (FIXED from v1)

**Choice**: `retry.ts` STAYS UNTOUCHED in F1 — only `resilient-rpc.ts` is deleted
**Alternatives considered**: Delete retry.ts (v1 claim — FALSE)
**Rationale**: v1 claimed "only resilient-rpc.ts + tests import retry.ts" — grep-verified FALSE. Actual importers: `materialize-duel-from-receipt.ts:23` (imports `withRetry`, `isTransientError`), `receipt-check.ts:13` (imports `isTransientError`), plus `__tests__/infra.test.ts:11` and retry's own test files. These are saga fund-adjacent consumers (OUT of F1 scope). Two bridge files documented: `circuit-breaker.ts` (saga CB, F4 migrates) + `retry.ts` (saga retry, F4 migrates). All retry test files (`retry.test.ts`, `retry.bdd.test.ts`, `retry.property.test.ts`) stay — they test the kept file. `__tests__/infra.test.ts` needs NO changes (its retry import stays valid).

### Decision: Test Suite Layout (FIXED from v1)

**Choice**: KEEP `resilient-rpc.test.ts` re-pointed to `effect-rpc-layer.js` (1-line import change). Slim `effect-rpc-layer.test.ts` to only NEW-behavior tests.
**Alternatives considered**: Delete resilient-rpc.test.ts (v1 — FALSE, different API shape)
**Rationale**: v1 deleted resilient-rpc.test.ts claiming redundancy — FALSE because the new tests used a different API shape (`EffectRpcService` vs `PublicClient`). The re-pointed legacy suite (9 tests + FAST_OPTIONS literals) becomes the strongest equivalence net. New-behavior tests (timeout #10, typed-error assertions) go in `effect-rpc-layer.test.ts`. No duplicated assertions across suites (DRY).

## Data Flow

```
operator/clients.ts:109
  │
  ▼
wrapWithResilience(rawPublicClient, options?)   ← returns SAME client
  │
  ├─ WeakMap.set(client, cbRef)                 // Ref-based CB state
  ├─ logger.info('rpc:resilience_enabled', ...) // F5: preserved log
  │
  └─ client.request = async (args) => {
       │
       ▼
     Effect.gen:
       │
       ├─ CB check (Ref.get cbRef)              // OPEN → RpcCircuitOpenError
       │
       └─ Effect.retry:
           ├─ fn(args)                          // original request
           ├─ while: isRetryableError           // from error-classification.ts
           └─ schedule: Schedule.recurs(maxRetries)
               └─ Schedule.addDelay             // exponential: 200ms, 400ms, 800ms...
       │
       ├─ CB.onSuccess() or CB.onFailure()      // Ref.update (per-CALL)
       │
       └─ Effect.timeout(timeoutMs)             // NEW — wraps entire pipeline
           │
           └─ Effect.runPromise                 // → Promise<unknown>
     }
```

## File Changes

| File | Action | Lines | Description |
|------|--------|-------|-------------|
| `effect-rpc-layer.ts` | Implement | ~150 | Typed errors (from stub), Ref-based CB state, Effect retry+timeout pipeline, `wrapWithResilience(PublicClient)` + `getCircuitState(PublicClient)` |
| `resilient-rpc.ts` | Delete | 104 | Replaced by effect-rpc-layer |
| `resilient-rpc.test.ts` | Re-point | 1 | Import from `./effect-rpc-layer.js` instead of `./resilient-rpc.js` — 9 tests + FAST_OPTIONS unchanged |
| `effect-rpc-layer.test.ts` | Slim | ~80 | Only NEW-behavior tests: timeout (#10), typed-error assertions. Casing literals → UPPERCASE. Remove tests duplicated by re-pointed legacy suite. |
| `operator/clients.ts` | Modify | 1 | Line 20: import path `'../infra/resilient-rpc.js'` → `'../infra/effect-rpc-layer.js'` |
| `docs/adr/0009-effect-adoption.md` | Create | ~60 | ADR record |
| `docs/dependencies.md` | Create | ~20 | Effect pin + constraints row |

### Files UNTOUCHED (F1 scope)

| File | Lines | Why |
|------|-------|-----|
| `retry.ts` | 140 | Saga bridge (materialize-duel-from-receipt.ts:23, receipt-check.ts:13); F4 migrates |
| `retry.test.ts` | ~100 | Tests the kept file |
| `retry.bdd.test.ts` | ~80 | Tests the kept file |
| `retry.property.test.ts` | ~80 | Tests the kept file |
| `circuit-breaker.ts` | 144 | Saga bridge (create-duel-saga.ts); F4 migrates |
| `circuit-breaker.test.ts` | — | Tests the kept file |
| `circuit-breaker.bdd.test.ts` | — | Tests the kept file |
| `circuit-breaker.property.test.ts` | — | Tests the kept file |
| `__tests__/infra.test.ts` | 235 | retry imports stay valid |
| `error-classification.ts` | 123 | Consumed by Effect retry policy |
| `backoff.ts`, `jitter.ts` | — | Used by WS/Redis, not F1 |

## Interfaces / Contracts

### Exported Types (effect-rpc-layer.ts)

```typescript
// Typed errors — same as stub, unchanged
export class RpcTimeoutError extends Data.TaggedError('RpcTimeoutError')<{
  readonly method: string; readonly attempts: number; readonly cause?: string;
}> {}
export class RpcCircuitOpenError extends Data.TaggedError('RpcCircuitOpenError')<{
  readonly method: string; readonly attempts: number;
}> {}
export class RpcTransientError extends Data.TaggedError('RpcTransientError')<{
  readonly method: string; readonly attempts: number; readonly cause: string;
}> {}
export class RpcRevertNotRetriedError extends Data.TaggedError('RpcRevertNotRetriedError')<{
  readonly method: string; readonly attempts: number; readonly cause: string;
}> {}

// Circuit state — UPPERCASE (legacy-compatible, corrects stub lowercase)
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

// Public API — byte-compatible with resilient-rpc.ts
export function wrapWithResilience(
  client: PublicClient,
  options?: ResilientRpcOptions,
): PublicClient;

export function getCircuitState(
  client: PublicClient,
): CircuitState | 'unknown';
```

### Options Shape (legacy NESTED + timeoutMs addition)

```typescript
// Retains legacy nested shape — FAST_OPTIONS in resilient-rpc.test.ts:56-67 unchanged
export interface ResilientRpcOptions {
  /** Circuit breaker configuration */
  readonly circuitBreaker?: Partial<CircuitBreakerOptions>;
  /** Retry configuration for transient errors */
  readonly retry?: Partial<RetryOptions>;
  /** NEW in F1 — per-call timeout in ms. Default: 10_000 (matches viem transport default) */
  readonly timeoutMs?: number;
}
```

**Legacy defaults preserved**: failureThreshold 5, resetTimeoutMs 30_000, halfOpenMax 2, maxRetries 3, baseDelayMs 200, maxDelayMs 10_000.

### Internal CB State (not exported)

```typescript
interface CircuitBreakerState {
  state: CircuitState;          // 'CLOSED' | 'OPEN' | 'HALF_OPEN'
  failureCount: number;
  nextAttemptAt: number;        // Date.now() when OPEN → HALF_OPEN
}
// Stored in WeakMap<PublicClient, Ref<CircuitBreakerState>>
```

## Casing Reconciliation

### Stub corrections in effect-rpc-layer.ts

| Location | Current (stub) | Corrected |
|----------|---------------|-----------|
| `CircuitState` type | `'closed' \| 'open' \| 'half_open'` | `'CLOSED' \| 'OPEN' \| 'HALF_OPEN'` |
| `getCircuitState` return | lowercase literals | UPPERCASE (matches legacy) |

### effect-rpc-layer.test.ts corrections

| Test | Current literal | Corrected |
|------|----------------|-----------|
| All getCircuitState assertions | `'closed'`, `'open'`, `'half_open'` | `'CLOSED'`, `'OPEN'`, `'HALF_OPEN'` |

## Test Suite Layout (post-GREEN)

### resilient-rpc.test.ts (RE-POINTED — 9 tests, UNCHANGED)

Import changed: `./resilient-rpc.js` → `./effect-rpc-layer.js`. All 9 tests + FAST_OPTIONS + createMockClient + tripCircuit remain UNCHANGED. These become the primary equivalence net — must pass with zero edits after implementation.

### effect-rpc-layer.test.ts (SLIMMED — only NEW behavior)

| # | Test | What it covers (NOT in legacy suite) |
|---|------|--------------------------------------|
| 10 | Timeout throws RpcTimeoutError | NEW in F1 — per-call timeout behavior |
| 11 | RpcCircuitOpenError type assertion | Typed error (vs legacy plain CircuitOpenError) |
| 12 | RpcTransientError type assertion | Typed error with metadata |
| 13 | Attempts metadata in RpcCircuitOpenError | `attempts` field correctness |

**DRY**: Tests 1-9 (happy path, retry, revert, CB states, getCircuitState) are NOT duplicated — they live in the re-pointed `resilient-rpc.test.ts`.

### Other test files — UNTOUCHED

| File | Action |
|------|--------|
| `retry.test.ts` | UNTOUCHED (retry.ts kept) |
| `retry.bdd.test.ts` | UNTOUCHED |
| `retry.property.test.ts` | UNTOUCHED |
| `circuit-breaker.test.ts` | UNTOUCHED |
| `circuit-breaker.bdd.test.ts` | UNTOUCHED |
| `circuit-breaker.property.test.ts` | UNTOUCHED |
| `__tests__/infra.test.ts` | UNTOUCHED (retry imports stay valid) |

## Spec Coverage Mapping

| Spec Scenario | Test File | Test # |
|---------------|-----------|--------|
| Req1Sc1: Successful RPC call passes through | resilient-rpc.test.ts | 1 |
| Req1Sc2: Transient errors retried | resilient-rpc.test.ts | 2 |
| Req1Sc3: Contract revert not retried | resilient-rpc.test.ts | 3 |
| Req1Sc4: Timeout per-call (NEW in F1) | effect-rpc-layer.test.ts | 10 |
| Req2Sc1: CB opens after 5 failures | resilient-rpc.test.ts | 4 |
| Req2Sc2: OPEN rejects immediately | resilient-rpc.test.ts | 5 |
| Req2Sc3: OPEN → HALF_OPEN after cooldown | resilient-rpc.test.ts | 6 |
| Req2Sc4: HALF_OPEN → CLOSED on probe success | resilient-rpc.test.ts | 6 |
| Req2Sc5: HALF_OPEN → OPEN on probe failure | resilient-rpc.test.ts | 7 |
| Req3Sc1: PublicClient shape compatibility | resilient-rpc.test.ts | 1-9 (all use createMockClient pattern) |
| Typed error assertions | effect-rpc-layer.test.ts | 11-13 |
| getCircuitState returns 'unknown' for unwrapped | resilient-rpc.test.ts | 9 |

**No gaps**: Every spec scenario maps to exactly one test or inspection point.

## Gross-Churn Budget

| Category | Additions | Deletions | Files |
|----------|-----------|-----------|-------|
| `effect-rpc-layer.ts` (implement) | ~150 | — | 1 |
| `resilient-rpc.ts` (delete) | — | 104 | 1 |
| `resilient-rpc.test.ts` (re-point) | 1 | 1 | 1 |
| `effect-rpc-layer.test.ts` (slim) | ~80 | ~180 | 1 |
| `operator/clients.ts` (import) | 1 | 1 | 1 |
| ADR + deps doc | ~80 | — | 2 |
| **Total** | **~312** | **~286** | **8** |

**Net**: ~+26 lines. **Gross churn**: ~598 lines. **Review budget**: 800 lines → 598 < 800 ✓

## Logging Preservation (F5)

Legacy `resilient-rpc.ts` lines 91-96 log on wrap:

```typescript
logger.info('rpc:resilience_enabled', {
  circuitBreaker: cb.name,
  failureThreshold: DEFAULT_CB_OPTIONS.failureThreshold,
  resetTimeoutMs: DEFAULT_CB_OPTIONS.resetTimeoutMs,
  maxRetries: retryOpts.maxRetries,
});
```

The new `effect-rpc-layer.ts` MUST preserve this exact log event name and fields. Implementation: call `logger.info('rpc:resilience_enabled', { ... })` at the end of `wrapWithResilience` with the resolved option values. This is untested (production-relevant, anti-deferral).

## ADR Outline: docs/adr/0009-effect-adoption.md

```markdown
# ADR 0009: Adopt Effect-TS for Worker Infrastructure

## Status
Accepted with constraints

## Context
The worker backend has hand-rolled resilience primitives (retry, circuit breaker)
that duplicate Effect-TS. The director chose Effect for multi-phase adoption (F2-F5).
F1 is the narrow first slice: RPC resilience only.

## Decision
Replace `resilient-rpc.ts` internals with Effect-based `effect-rpc-layer.ts`.
Keep `resilient-rpc.ts` deleted, but KEEP `retry.ts` and `circuit-breaker.ts`
as saga bridges (F4 migrates them). Pin `effect@4.0.0-rc.112` (exact).
Plain functions + WeakMap (no Layer/Service). Ref-based CB state machine.

## Consequences
- Two CB implementations coexist temporarily (Effect-based in effect-rpc-layer,
  hand-rouged in circuit-breaker.ts for saga)
- Two retry implementations coexist temporarily (Effect retry in effect-rpc-layer,
  withRetry in retry.ts for saga)
- Both bridges migrate in F4 (saga refactor)
- Review date: when Effect 4.0 stable ships (Q3/Q4 2026)
- NEW capability: per-call timeoutMs (10_000 default, matching viem transport)
- Fund-adjacent proximity: effect-rpc-layer wraps PublicClient (reads only),
  not operator wallet (writes). Saga untouched.

## Alternatives
- Cockatiel: rejected (single-purpose lib, not foundational runtime)
- Keep hand-rolled: rejected (doesn't fulfill directive)
- Full Effect adoption: rejected (violates F1 scope)
- Delete retry.ts in F1: rejected (saga imports it — fund-adjacent)

## Constraints
- Exact pin: effect@4.0.0-rc.112 (no caret)
- Isolation: effect-rpc-layer.ts only (no fund-adjacent code)
- Review: Q3/Q4 2026 when 4.0 stable ships
```

## Threat Matrix

N/A — no routing, shell, subprocess, VCS/PR automation, executable-file classification, or process-integration boundary.

## Verification Plan

### Order of Operations (test-first)

1. **Re-point** `resilient-rpc.test.ts` import: `./resilient-rpc.js` → `./effect-rpc-layer.js` (1 line)
2. **Slim** `effect-rpc-layer.test.ts`: remove tests 1-9 (duplicated by re-pointed legacy), keep/add only timeout (#10) + typed-error assertions (#11-13); fix ALL casing literals to UPPERCASE
3. **Implement** `effect-rpc-layer.ts` (~150 lines): typed errors, Ref-based CB, Effect retry+timeout, wrapWithResilience(PublicClient), getCircuitState, preserve `rpc:resilience_enabled` log
4. **Run** `npx vitest run src/infra/effect-rpc-layer.test.ts` — expect ~4 GREEN (new behavior only)
5. **Run** `npx vitest run src/infra/resilient-rpc.test.ts` — expect 9 GREEN (equivalence net, zero edits)
6. **Delete** `resilient-rpc.ts` (104 lines)
7. **Update** `operator/clients.ts` line 20: import path
8. **Run** `npx vitest run` — full suite GREEN (234+ tests)
9. **Run** `npx tsc --noEmit` — exit 0
10. **Verify** zero `@ts-ignore` / `@ts-expect-error`
11. **Verify** all functions ≤20 lines, file ≤400 lines

### Per-File tsc Gates

```bash
npx tsc --noEmit apps/worker/src/infra/effect-rpc-layer.ts
npx tsc --noEmit apps/worker/src/operator/clients.ts
```

## Rollback

Single `git revert` of the F1 commit restores:
- `resilient-rpc.ts` (deleted file restored)
- `operator/clients.ts` import reverts to `resilient-rpc.js`
- `resilient-rpc.test.ts` import reverts to `./resilient-rpc.js`
- `effect-rpc-layer.test.ts` reverts to full 9-test RED suite
- Zero behavioral change — all existing tests pass immediately
- No database migration, no env change, no deploy sequencing

## Open Questions

None — all constraints resolved.

## Errata & Amendments vs v1

| # | v1 Claim | v2 Correction | Resolving Finding |
|---|----------|---------------|-------------------|
| 1 | Public API: `wrapWithResilience(requestFn: RpcRequestFn): EffectRpcService` | `wrapWithResilience(client: PublicClient, options?): PublicClient` — MUTATES `client.request`, returns SAME client | F1 |
| 2 | `EffectRpcService` is the public type | Removed — internal only or eliminated; `PublicClient` is the public type | F1 |
| 3 | `getCircuitState(service: EffectRpcService)` | `getCircuitState(client: PublicClient): CircuitState \| 'unknown'` | F1 |
| 4 | retry.ts deletable ("only resilient-rpc + tests import it") | FALSE — saga imports `withRetry`/`isTransientError`. retry.ts STAYS, retry tests STAY | F2 |
| 5 | Deletion plan: delete resilient-rpc.ts + retry.ts + all test files | Deletion plan: delete ONLY resilient-rpc.ts (104 lines). retry.ts, infra.test.ts retry sections UNTOUCHED | F2 |
| 6 | Options shape: flat `{timeoutMs, maxRetries, failureThreshold, resetTimeoutMs}` | Legacy NESTED shape `{circuitBreaker?: {...}; retry?: {...}}` + new top-level `timeoutMs` | F3 |
| 7 | timeoutMs = existing behavior | timeoutMs is NEW in F1 — legacy had no per-call timeout | F4 |
| 8 | No logging documented | Preserve `rpc:resilience_enabled` log event with same fields | F5 |
| 9 | resilient-rpc.test.ts deleted (redundant) | KEEP, re-pointed (1-line import change). 9 tests + FAST_OPTIONS unchanged = equivalence net | W6 |
| 10 | effect-rpc-layer.test.ts = 10 tests (full mirror) | Slim to ~4 tests (timeout + typed-error assertions only). Legacy suite covers tests 1-9 | W6 |

## Spec Amendment (Req1Sc4)

The following text must be added to `spec.md` Req1Sc4 scenario description:

> **NEW in F1**: This timeout behavior does not exist in the legacy `resilient-rpc.ts`.
> The legacy module had no per-call timeout; the only bound was the viem transport
> `timeout` option (default 10_000ms in `operator/clients.ts:104`). The new module
> adds explicit per-call timeout via `Effect.timeout(timeoutMs)` with default 10_000ms.
