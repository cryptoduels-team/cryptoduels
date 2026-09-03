# Tasks: Effect-TS Integration — F1 Infra Resilience Slice

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~598 gross (312 add / 286 del) |
| 400-line budget risk | Medium — exceeds default 400 but under 800 review budget |
| Chained PRs recommended | No |
| Suggested split | Single PR (size:exception accepted per director) |
| Delivery strategy | single-pr |
| Chain strategy | size-exception |

Decision needed before apply: Yes
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: Medium

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | Re-point + slim tests to PublicClient shape (RED) | PR 1 | `npx vitest run src/infra/resilient-rpc.test.ts src/infra/effect-rpc-layer.test.ts` — expect RED | N/A (unit tests only) | Revert single commit restores both test files to pre-change state |
| 2 | Implement effect-rpc-layer.ts (GREEN on both suites) | PR 1 | `npx vitest run src/infra/effect-rpc-layer.test.ts src/infra/resilient-rpc.test.ts` — expect 13 GREEN | N/A (unit tests only) | Revert single commit; resilient-rpc.ts still exists until Task 3 |
| 3 | Delete resilient-rpc.ts + switch import + full green | PR 1 | `npx vitest run && npx tsc --noEmit -p apps/worker/tsconfig.json` — full suite GREEN, tsc exit 0 | N/A (build + test gate) | Revert single commit restores resilient-rpc.ts and import |
| 4 | Docs + ADR + Engram update | PR 1 | `cat docs/adr/0009-effect-adoption.md` — verify structure | N/A (documentation only) | Revert single commit removes docs |

## Phase 1: Test Re-write (RED — restore failing state)

- [x] 1.1 Re-point `apps/worker/src/infra/resilient-rpc.test.ts` line 14: change import `'./resilient-rpc.js'` → `'./effect-rpc-layer.js'`. Keep ALL 9 tests + `FAST_OPTIONS` + `createMockClient` + `tripCircuit` UNCHANGED. Assert RED (effect-rpc-layer stub throws).
- [x] 1.2 Rewrite `apps/worker/src/infra/effect-rpc-layer.test.ts` (~80 lines): remove tests 1-9 (duplicated by re-pointed legacy suite), keep only NEW-behavior tests: (10) timeout → `RpcTimeoutError` with `method`+`attempts` fields (mock PublicClient whose `request` never resolves, `timeoutMs: 100`, `maxRetries: 0`), (11) `RpcCircuitOpenError` type assertion, (12) `RpcTransientError` type assertion with metadata, (13) attempts field correctness in `RpcCircuitOpenError`. Fix ALL casing literals to UPPERCASE (`'CLOSED'`, `'OPEN'`, `'HALF_OPEN'`). Import `PublicClient` from viem, use `createMockClient` pattern matching legacy suite.
- [x] 1.3 Verify: `npx vitest run src/infra/resilient-rpc.test.ts src/infra/effect-rpc-layer.test.ts` — ALL tests fail (RED). `npx tsc --noEmit -p apps/worker/tsconfig.json` — exit 0 (stub exports match). `grep -c "@ts-ignore\|@ts-expect-error" apps/worker/src/infra/effect-rpc-layer.test.ts` — 0.

**Acceptance**: Both test files compile. All tests in both suites are RED (fail). Zero `@ts-ignore`/`@ts-expect-error`.

**Files touched**: `apps/worker/src/infra/resilient-rpc.test.ts` (1-line edit), `apps/worker/src/infra/effect-rpc-layer.test.ts` (full rewrite ~80 lines)

**Verification commands**:
```bash
npx vitest run src/infra/resilient-rpc.test.ts --reporter=verbose 2>&1 | tail -5
npx vitest run src/infra/effect-rpc-layer.test.ts --reporter=verbose 2>&1 | tail -5
npx tsc --noEmit -p apps/worker/tsconfig.json
```

**Rollback**: `git checkout apps/worker/src/infra/resilient-rpc.test.ts apps/worker/src/infra/effect-rpc-layer.test.ts`

**Estimated lines**: +80 / -180 (net -100)

## Phase 2: Implement effect-rpc-layer.ts (GREEN)

- [x] 2.1 Implement `apps/worker/src/infra/effect-rpc-layer.ts` (~150 lines). Structure:
  - Typed errors: `RpcTimeoutError`, `RpcCircuitOpenError`, `RpcTransientError`, `RpcRevertNotRetriedError` (from stub, unchanged)
  - `CircuitState` type: `'CLOSED' | 'OPEN' | 'HALF_OPEN'` (UPPERCASE, legacy-compatible)
  - `ResilientRpcOptions`: legacy NESTED shape `{ circuitBreaker?: Partial<CircuitBreakerOptions>; retry?: Partial<RetryOptions>; timeoutMs?: number }`
  - Internal `CircuitBreakerState` interface: `{ state: CircuitState; failureCount: number; nextAttemptAt: number }`
  - `WeakMap<PublicClient, Ref<CircuitBreakerState>>` for CB state
  - `wrapWithResilience(client: PublicClient, options?): PublicClient` — mutates `client.request`, returns SAME client
  - Inner request function: `Effect.gen` → CB check (Ref.get → OPEN throws `RpcCircuitOpenError`) → `Effect.retry({ fn, while: isRetryableError, schedule: Schedule.recurs(maxRetries).pipe(Schedule.addDelay(...)) })` → CB success/failure count (Ref.update, per-CALL) → `Effect.timeout(timeoutMs)` → `Effect.runPromise`
  - `getCircuitState(client: PublicClient): CircuitState | 'unknown'` — WeakMap lookup
  - Preserve `logger.info('rpc:resilience_enabled', { circuitBreaker, failureThreshold, resetTimeoutMs, maxRetries })` at end of `wrapWithResilience`
  - Legacy defaults: failureThreshold 5, resetTimeoutMs 30_000, halfOpenMax 2, maxRetries 3, baseDelayMs 200, maxDelayMs 10_000, timeoutMs 10_000
  - All functions ≤20 lines, file ≤400 lines
- [x] 2.2 Verify GREEN on both suites: `npx vitest run src/infra/effect-rpc-layer.test.ts src/infra/resilient-rpc.test.ts` — 13 tests pass (9 legacy + 4 new). `npx tsc --noEmit -p apps/worker/tsconfig.json` — exit 0.

**Acceptance**: `effect-rpc-layer.test.ts` 4 GREEN. `resilient-rpc.test.ts` 9 GREEN (zero edits to this file). tsc exit 0. Zero `@ts-ignore`. All functions ≤20 lines. File ≤400 lines. `rpc:resilience_enabled` log present in source.

**Files touched**: `apps/worker/src/infra/effect-rpc-layer.ts` (implement ~150 lines)

**Verification commands**:
```bash
npx vitest run src/infra/effect-rpc-layer.test.ts --reporter=verbose
npx vitest run src/infra/resilient-rpc.test.ts --reporter=verbose
npx tsc --noEmit -p apps/worker/tsconfig.json
rg "@ts-ignore|@ts-expect-error" apps/worker/src/infra/effect-rpc-layer.ts --count
rg "rpc:resilience_enabled" apps/worker/src/infra/effect-rpc-layer.ts --count
```

**Rollback**: `git checkout apps/worker/src/infra/effect-rpc-layer.ts` (resilient-rpc.ts still exists, import unchanged)

**Estimated lines**: +150 / -73 (rewrite from stub)

## Phase 3: Wire + Delete (full green + tsc)

- [x] 3.1 Switch `apps/worker/src/operator/clients.ts` line 20: change import `'../infra/resilient-rpc.js'` → `'../infra/effect-rpc-layer.js'`. No other line modified.
- [x] 3.2 Delete `apps/worker/src/infra/resilient-rpc.ts` (104 lines). Verify no remaining imports: `rg "resilient-rpc" apps/worker/src/ --include="*.ts" -g="!*.test.ts" -g="!*.d.ts"` — only resilient-rpc.test.ts re-pointed import and resilient-rpc.ts itself (now deleted) should appear.
- [x] 3.3 Verify full worker suite: `npx vitest run` — ALL tests GREEN (234+ baseline + 13 new). `npx tsc --noEmit -p apps/worker/tsconfig.json` — exit 0. Verify untouched files: `retry.ts`, `circuit-breaker.ts`, `error-classification.ts`, `__tests__/infra.test.ts`, all retry/circuit-breaker test files — zero changes.

**Acceptance**: Full worker test suite GREEN. tsc exit 0. `resilient-rpc.ts` deleted. `operator/clients.ts` changed only on import line. `retry.ts`, `circuit-breaker.ts`, saga files, `__tests__/infra.test.ts` untouched. Zero `@ts-ignore`.

**Files touched**: `apps/worker/src/operator/clients.ts` (1-line edit), `apps/worker/src/infra/resilient-rpc.ts` (delete)

**Verification commands**:
```bash
npx vitest run --reporter=verbose 2>&1 | tail -10
npx tsc --noEmit -p apps/worker/tsconfig.json
rg "from.*resilient-rpc" apps/worker/src/ --include="*.ts" -g="!*.test.ts" -g="!*.d.ts"
```

**Rollback**: `git checkout apps/worker/src/operator/clients.ts && git checkout apps/worker/src/infra/resilient-rpc.ts`

**Estimated lines**: +1 / -105

## Phase 4: Documentation + Engram

- [x] 4.1 Create `docs/adr/0009-effect-adoption.md` (~60 lines): Status "Accepted with constraints". Context (hand-rolled resilience → Effect). Decision (effect-rpc-layer replaces resilient-rpc; retry.ts + circuit-breaker.ts STAY as saga bridges; exact pin; plain functions + WeakMap; Ref-based CB). Consequences (two CB impls coexist; two retry impls coexist; both migrate F4; review date Q3/Q4 2026; NEW timeoutMs; fund-adjacent proximity). Alternatives (Cockatiel rejected; keep hand-rolled rejected; full Effect adoption rejected; delete retry.ts rejected). Constraints (exact pin; isolation; review date). Include TWO bridges note: `circuit-breaker.ts` (saga CB) + `retry.ts` (saga retry with `withRetry`/`isTransientError`). F2-F5 roadmap summary. Accept-with-constraints verdict. Dependency-watch cadence (review when Effect 4.0 stable ships).
- [x] 4.2 Create `docs/dependencies.md` (~20 lines): Row for `effect` — pin `4.0.0-rc.112` (exact, no caret), scope "worker infra (F1: RPC resilience only)", constraints "isolation boundary: effect-rpc-layer.ts only; review Q3/Q4 2026 when 4.0 stable; fund-adjacent proximity: reads only, not operator wallet".
- [x] 4.3 Amend `openspec/changes/effect-integration/spec.md` Req1Sc4: add "NEW in F1" note — timeout behavior does not exist in legacy resilient-rpc.ts; legacy had no per-call timeout; only bound was viem transport `timeout` option (default 10_000ms in `operator/clients.ts:104`); new module adds explicit per-call timeout via `Effect.timeout(timeoutMs)` with default 10_000ms.
- [x] 4.4 Update Engram entry #4816 (tech-debt/infra/circuit-breaker-dual-impl): add retry.ts as second bridge file. Content: "Two bridge files coexist in F1: circuit-breaker.ts (saga CB, create-duel-saga.ts) + retry.ts (saga retry, materialize-duel-from-receipt.ts:23, receipt-check.ts:13). Both migrate in F4 (saga refactor)."

**Acceptance**: ADR exists with all required sections. dependencies.md has effect row. spec.md Req1Sc4 amended. Engram #4816 updated with retry.ts bridge.

**Files touched**: `docs/adr/0009-effect-adoption.md` (create ~60), `docs/dependencies.md` (create ~20), `openspec/changes/effect-integration/spec.md` (amend Req1Sc4)

**Verification commands**:
```bash
cat docs/adr/0009-effect-adoption.md | head -5
rg "retry.ts" docs/adr/0009-effect-adoption.md --count
rg "effect" docs/dependencies.md --count
rg "NEW in F1" openspec/changes/effect-integration/spec.md --count
```

**Rollback**: `git checkout docs/adr/0009-effect-adoption.md docs/dependencies.md openspec/changes/effect-integration/spec.md` (or `git rm` for new files)

**Estimated lines**: +80 / -0

## Explicit Constraints

| Constraint | Value |
|------------|-------|
| `@ts-ignore` / `@ts-expect-error` | ZERO — grep gate |
| Function size | ≤20 lines each |
| File size | ≤400 lines per file |
| Barrel imports | NONE — direct file imports only |
| Language | English identifiers, code, comments |
| BigInt serialization | `string` in logs if any |
| Files UNTOUCHED | `circuit-breaker.ts`, `retry.ts`, `error-classification.ts`, `bulkhead.ts`, saga files, `__tests__/infra.test.ts`, all retry/circuit-breaker test files |
| Dependency pin | `effect@4.0.0-rc.112` (exact, no caret) |
| Gates | `tsc --noEmit` exit 0 + full worker suite GREEN + 13-test equivalence net GREEN (9 legacy + 4 new) |

## Delivery

- **Branch**: `feat/effect-integration` → `main`
- **PR title**: `feat(worker): adopt Effect-TS for RPC resilience (F1)`
- **PR body**: P12 narrative (deferred to apply phase)
- **Commit convention**: Conventional Commits per work unit (Tasks 1-4 above)

## Spec Coverage Matrix (18 scenarios → 4 tasks)

| Spec Scenario | Task | Test File | Test # |
|---------------|------|-----------|--------|
| Req1Sc1: Successful RPC call passes through | 1.1 | resilient-rpc.test.ts | 1 |
| Req1Sc2: Transient errors retried | 1.1 | resilient-rpc.test.ts | 2 |
| Req1Sc3: Contract revert not retried | 1.1 | resilient-rpc.test.ts | 3 |
| Req1Sc4: Timeout per-call (NEW in F1) | 1.2 | effect-rpc-layer.test.ts | 10 |
| Req2Sc1: CB opens after 5 failures | 1.1 | resilient-rpc.test.ts | 4 |
| Req2Sc2: OPEN rejects immediately | 1.1 | resilient-rpc.test.ts | 5 |
| Req2Sc3: OPEN → HALF_OPEN after cooldown | 1.1 | resilient-rpc.test.ts | 6 |
| Req2Sc4: HALF_OPEN → CLOSED on probe success | 1.1 | resilient-rpc.test.ts | 6 |
| Req2Sc5: HALF_OPEN → OPEN on probe failure | 1.1 | resilient-rpc.test.ts | 7 |
| Req3Sc1: PublicClient shape compatibility | 1.1 | resilient-rpc.test.ts | 1-9 |
| Req3Sc2: getCircuitState returns 'unknown' | 1.1 | resilient-rpc.test.ts | 9 |
| Req3Sc3: operator/clients.ts import change | 3.1 | operator/clients.ts | — |
| Req4Sc1: ADR records accept-with-constraints | 4.1 | docs/adr/0009-effect-adoption.md | — |
| Req4Sc2: dependencies.md row added | 4.2 | docs/dependencies.md | — |
| Req5Sc1: TypeScript compilation clean | 2.2, 3.3 | tsc --noEmit | — |
| Req5Sc2: No type suppression directives | 2.2 | grep gate | — |
| Req5Sc3: Function and file size limits | 2.2 | measure | — |
| Req5Sc4: Deleted code fully removed | 3.2 | resilient-rpc.ts deleted | — |
| Req6Sc1: ADR documents dual-implementation bridge | 4.1 | docs/adr/0009-effect-adoption.md | — |
| Req6Sc2: Engram tech-debt entry exists | 4.4 | Engram #4816 | — |

**No gaps**: Every spec scenario maps to exactly one task and test/inspection point.

## Phase 5: Corrective Refactor (P10 — anti-deferral + function size compliance)

- [x] 5.1 Commit dependency: `apps/worker/package.json` + `pnpm-lock.yaml` — `effect@4.0.0-rc.112` exact pin staged and committed.
- [x] 5.2 Extract `retryWithCB` helper from `executeWithRetry` (CB-check + retry logic) — each ≤20 lines after extraction.
- [x] 5.3 Extract `createResilientRequest` factory + `wrapWithTimeout` helper from `wrapWithResilience` — each ≤20 lines after extraction.
- [x] 5.4 Replace `(client as any).request = ...` with typed `MutableClient` writable view — zero `as any`, zero `@ts-ignore`, zero `eslint-disable` in source file.
- [x] 5.5 Fix 3 async leaks in timeout test: mock uses `AbortSignal.timeout()` for self-cleaning promise — leaks dropped from 5 to 2 (only pre-existing p-limit leaks remain).
- [x] 5.6 Delete dead exports `RpcTransientError` and `RpcRevertNotRetriedError` — ponytail deletion over addition.

**Acceptance**: 2209 tests pass / 0 fail. tsc exit 0. 2 leaks (pre-existing p-limit only). All functions ≤20 lines. File 291 lines (≤400). Zero `as any` in touched files.
