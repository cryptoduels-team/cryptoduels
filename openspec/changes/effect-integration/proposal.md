# Proposal: Effect-TS Integration — F1 Infra Resilience Slice

## Intent

The worker backend has hand-rolled resilience primitives (retry, circuit breaker, resilient-rpc) that duplicate what Effect-TS provides as typed, composable, well-tested primitives. F1 replaces the RPC resilience internals with Effect while preserving the exact behavioral contract — verified by 9 RED tests that become the implementation spec. This proves Effect works on a narrow, isolated surface before the director-chosen multi-phase adoption (F2-F5).

## Scope

### In Scope
- Replace `resilient-rpc.ts` internals with Effect-based pipeline (Effect.retry, Schedule, Ref-based CB)
- KEEP `retry.ts` (saga bridge — materialize-duel-from-receipt.ts:23, receipt-check.ts:13 import withRetry/isTransientError; F4 migrates). Only `resilient-rpc.ts` is deleted.
- Implement `effect-rpc-layer.ts` from existing stub (~150 lines)
- Preserve byte-compatible public API: `wrapWithResilience` + `getCircuitState`
- Update `operator/clients.ts` import path (resilient-rpc → effect-rpc-layer)
- ADR: `docs/adr/0009-effect-adoption.md` + `docs/dependencies.md` row

### Out of Scope
- F2 (matchmaking queue), F3 (typed error hierarchy), F4 (saga refactor), F5 (state recovery)
- `circuit-breaker.ts` — saga bridge, untouched (F4 migrates)
- `error-classification.ts` — preserved, consumed as retry predicate
- `backoff.ts`, `jitter.ts` — used by WS/Redis, not F1
- Bulkhead, WS, operator wallet, web app

## Capabilities

### New Capabilities
None — this is an infrastructure refactor, not a feature.

### Modified Capabilities
None — behavioral contract unchanged (9 contract tests prove equivalence).

## Approach

1. **Typed errors** — keep stub errors as-is (`RpcTimeoutError`, `RpcCircuitOpenError`, `RpcTransientError`, `RpcRevertNotRetriedError`)
2. **EffectRpcService** — `Effect.gen` + `Effect.retry` + `Schedule.recurs` + exponential backoff via `Schedule.addDelay`
3. **Internal CB** — `Ref`-based state machine inside effect-rpc-layer.ts (not exported)
4. **wrapWithResilience** — Effect pipeline → `Effect.runPromise` → intercept `client.request`
5. **getCircuitState** — WeakMap lookup, same as current

### Deletion / Bridge Table

| Action | File | Lines | Notes |
|--------|------|-------|-------|
| DELETE | `resilient-rpc.ts` | 104 | effect-rpc-layer replaces |
| KEEP | `retry.ts` | 140 | Saga bridge (materialize-duel-from-receipt, receipt-check); F4 migrates |
| KEEP | `retry.test.ts`, `retry.bdd.test.ts`, `retry.property.test.ts` | ~300 | Tests the kept file |
| KEEP | `__tests__/infra.test.ts` | 235 | retry imports stay valid |
| RE-POINT | `resilient-rpc.test.ts` | 1 line change | Import from effect-rpc-layer.js; 9 tests + FAST_OPTIONS unchanged |
| SLIM | `effect-rpc-layer.test.ts` | ~80 | Only NEW-behavior tests (timeout, typed errors); legacy suite covers 1-9 |
| UPDATE | `operator/clients.ts` | 1 line | Import path change only |
| KEEP | `circuit-breaker.ts` | 144 | Saga bridge, F4 scope |
| KEEP | `error-classification.ts` | 123 | Consumed by Effect retry policy |
| IMPLEMENT | `effect-rpc-layer.ts` | ~150 | From stub, PublicClient-compatible API |
| NEW | `docs/adr/0009-effect-adoption.md` | ~60 | ADR record |
| NEW | `docs/dependencies.md` | ~20 | Effect pin + constraints |

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `apps/worker/src/infra/effect-rpc-layer.ts` | Implemented | Core module — Effect resilience pipeline (PublicClient shape) |
| `apps/worker/src/infra/effect-rpc-layer.test.ts` | Slimmed | ~4 NEW-behavior tests (timeout, typed errors); casing → UPPERCASE |
| `apps/worker/src/infra/resilient-rpc.ts` | Removed | Replaced by effect-rpc-layer |
| `apps/worker/src/infra/resilient-rpc.test.ts` | Re-pointed | 1-line import change; 9 tests unchanged (equivalence net) |
| `apps/worker/src/operator/clients.ts` | Modified | Import path update (line 20) |
| `docs/adr/0009-effect-adoption.md` | New | ADR record |
| `docs/dependencies.md` | New | Effect pin + constraints row |

## Impact / Forecast

**Net LOC**: ~+26 lines (add ~312, delete ~286). Gross churn: ~598 lines.
**Single PR**: director chose SINGLE PR. Review budget: 800 lines. Forecast 598 < 800 — no chaining needed.
**Deletions**: resilient-rpc.ts (104) + resilient-rpc.test.ts 1-line change. Retry.ts and all retry tests STAY.
**Additions**: effect-rpc-layer.ts (~150) + effect-rpc-layer.test.ts (~80) + ADR + deps doc (~80) + 1-line import changes.

## ADR Plan

- `docs/adr/0009-effect-adoption.md`: write-adr with evaluate-dependency verdict `accept-with-constraints`
- Constraints: exact pin `effect@4.0.0-rc.112`, isolation boundary (F1 only, no fund-adjacent), review date when 4.0 stable ships (Q3/Q4 2026)
- `docs/dependencies.md`: row for `effect` with pin, scope, constraints

## Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Contract drift — new impl diverges from 9 contract tests | HIGH | Tests are the spec; GREEN = correct |
| Fund-adjacent proximity — saga imports circuit-breaker.ts | HIGH | Option A: circuit-breaker.ts untouched |
| RC stability — effect@4.0.0-rc.112 may have bugs | MEDIUM | Exact pin, isolated module, tsc gate, contract tests |
| Learning curve — Effect.gen, Schedule, Ref patterns | LOW | Stub + RED tests define target |
| Performance — Effect.runPromise overhead | LOW | RPC is I/O-bound (10ms+); overhead negligible |
| pnpm install — Windows "Acceso denegado" | LOW | Already reconciled, documented |

## Rollback Plan

1. `git revert` the single commit — restores resilient-rpc.ts + retry.ts + all tests
2. `operator/clients.ts` import reverts to `resilient-rpc.js`
3. Zero behavioral change on revert — all existing tests pass immediately
4. No database migration, no env change, no deploy sequencing required

## Dependencies

- `effect@4.0.0-rc.112` (exact pin, installed, lockfile reconciled)
- `error-classification.ts` preserved (retry predicate consumed by Effect schedule)

## Success Criteria

- [ ] 9 RED tests in `resilient-rpc.test.ts` → GREEN (re-pointed to effect-rpc-layer.js, zero edits)
- [ ] ~4 NEW tests in `effect-rpc-layer.test.ts` → GREEN (timeout, typed-error assertions)
- [ ] Full worker infra test suite green (234+ tests)
- [ ] `tsc --noEmit` exit 0
- [ ] Zero `@ts-ignore` / `@ts-expect-error`
- [ ] All functions ≤20 lines
- [ ] All files ≤400 lines
- [ ] `operator/clients.ts` unchanged except import path
- [ ] `circuit-breaker.ts`, `retry.ts`, saga, `__tests__/infra.test.ts` untouched

## Non-Goals

- F2: Matchmaking queue Effect pipeline
- F3: Worker-wide typed error hierarchy
- F4: Saga refactor (create-duel-saga migration from hand-rolled CB)
- F5: State recovery + event sourcing with Effect Fibers
- Bulkhead pattern implementation
- Error-classification rewrite
- WebSocket or web app changes
