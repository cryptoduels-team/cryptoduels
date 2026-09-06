# Proposal: Effect-TS F5 — Structured Logging Adapter

**Change**: `effect-f5-logger`
**Phase**: F5 (last phase of ADR 0009 roadmap)
**Date**: 2026-09-06
**Status**: Proposed
**ADR**: 0009 — adopted with constraints
**Grill Decision**: D6 (F4 grill session)

---

## Why

F5 completes the Effect-TS integration roadmap. The worker has two Effect-adjacent logging sites that use raw `logger.*` calls with `Effect.sync(() => logger.X(...))` boilerplate. This creates an adapter (`effectLogger`) that wraps the existing `logger.ts` singleton into Effect values, then migrates those two sites to use it.

**D6 decision** (confirmed): integrate over existing `logger.ts`, no new dependency, no Layer/Service. **ADR 0009 permanent constraint**: plain functions only.

**TDD RED already committed** (d667cd4a): `effect-logger.ts` stub + `effect-logger.test.ts` with 12 tests (7 failing with `Effect.void` stubs). The RED phase is complete; this proposal moves to GREEN.

---

## What Changes

### 1. effect-logger.ts — Implement adapter (4 stubs → Effect.sync)

Replace the 4 `Effect.void` stubs with `Effect.sync(() => logger.X(action, details))`. Each function wraps the corresponding `logger.*` method in an Effect. Types are manual parity with `logger.ts` (`(action: string, details?: Record<string, unknown>) => Effect.Effect<void>`).

**File**: `apps/worker/src/infra/effect-logger.ts` (46 lines today → ~46 lines after, no growth)

### 2. effect-retry.ts:84-91 — Replace inline logger with adapter

Replace `Effect.tapError((error) => Effect.sync(() => { logger.warn(...) }))` with `Effect.tapError((err) => effectLogWarn('retry:attempt_failed', {...}))`. Remove 3 Stryker `disable next-line` comments (lines 85, 87) — the single-expression callback eliminates the `BlockStatement` and `CallExpression` kill targets; the adapter's delegation is tested by `effect-logger.test.ts` (separate file).

Add import: `import { effectLogWarn } from './effect-logger.js';`
Remove import: `import { logger } from '../logger.js';` (no longer used in this file).

**File**: `apps/worker/src/infra/effect-retry.ts` (116 lines → ~112 lines)

### 3. effect-rpc-layer.ts:356-364 — Replace logResilienceEnabled with adapter

Replace the body of `logResilenceEnabled` to call `effectLogger.info(...)` instead of `logger.info(...)`. Keep the function for readability (it logs on construction, not inside the Effect pipeline). Remove 1 Stryker `disable next-line` (line 356).

Add import: `import { effectLogger } from './effect-logger.js';`
Remove import: `import { logger } from '../logger.js';` (no longer used in this file).

**File**: `apps/worker/src/infra/effect-rpc-layer.ts` (395 lines → ~395 lines, net neutral)

### 4. Tests — 7 failing → 0 failing

`effect-logger.test.ts` (12 tests): the 5 currently passing (structure checks) remain passing; the 7 currently failing (`Effect.void` never calls logger) pass once the stubs delegate to `logger.*`.

**File**: `apps/worker/src/infra/effect-logger.test.ts` — NO changes needed (tests already written)

---

## Impact

| File | Change | Risk | Blast Radius |
|------|--------|------|-------------|
| `effect-logger.ts` | 4 stubs → `Effect.sync` implementations | None — TDD tests define behavior | Low (adapter only) |
| `effect-retry.ts` | Remove `Effect.sync` wrapper + 3 Stryker disables | Low — same logger call, cleaner invocation | Low (1 call site) |
| `effect-rpc-layer.ts` | `logResilienceEnabled` uses adapter | None — same logger call | Low (1 call site) |
| `effect-logger.test.ts` | No change | None — tests already written | None |

**Total files touched**: 3 (effect-logger.ts, effect-retry.ts, effect-rpc-layer.ts)
**Total files unchanged**: 1 (effect-logger.test.ts)
**Open questions**: 0
**New dependencies**: 0

### Test mock compatibility

All 4 Effect-related test files mock `../logger.js` via `vi.mock`. The adapter imports from `../logger.js` — mocks will intercept the adapter's internal call. No mock breakage. `effect-logger.test.ts` uses `vi.spyOn(logger, ...)` (spy, not mock) — it IS the adapter test.

---

## Out of Scope

- **error-classification.ts**: not touched in F5, no Effect integration planned
- **logger.ts implementation**: adapter wraps it, does not modify it
- **Non-Effect logger sites**: event-bus.ts, redis.ts, player-mutex.ts, checkpoint-store.ts, redis-pubsub.ts, wide-logger.ts — all plain TypeScript, not Effect pipelines
- **New logging call sites**: F5 is adapter only, no new log calls
- **Layer/Service patterns**: ADR 0009 prohibits
- **New dependencies**: D6 prohibits (no Pino, no Effect Logger service)

---

## Acceptance Criteria

1. `tsc` compiles with 0 errors
2. `effect-logger.test.ts`: 12/12 tests pass (GREEN)
3. No Stryker `disable next-line` comments in effect-retry.ts (3 removed) or effect-rpc-layer.ts (1 removed)
4. No `@ts-ignore` or `as any` in modified files
5. No import of `logger` from `effect-retry.ts` or `effect-rpc-layer.ts` (migrated to adapter)
6. `vi.mock('../logger.js')` patterns in test files remain unbroken (no test file changes)
7. Each modified file ≤400 lines (GGA)

---

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Type parity approach | Manual signature `(action: string, details?: Record<string, unknown>)` | `logger.ts` exports `as const` — `typeof logger` would work but adds indirection for 4 identical signatures; manual is simpler and D6 said "plain functions" |
| logResilienceEnabled | Keep as plain function, use adapter inside | Function exists for readability (logs on construction); `Effect.runSync` at call site would add complexity for no benefit |
| Stryker disables | Remove all 4 | After migration, effect-retry.ts has a single-expression callback (no BlockStatement kill target); effect-rpc-layer.ts's `logResilienceEnabled` delegation is tested by effect-logger.test.ts |
| Lazy evaluation | `Effect.sync` (not eager call) | Preserves Effect semantics — constructing `effectLogWarn(...)` does not log; only `Effect.run*` triggers it. Matches the existing adapter docstring. |

---

## Risks

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Effect.sync interruption leaves log half-executed | None | `Effect.sync` is uninterruptible atomic side-effect; logger's `emit()` is synchronous (JSON.stringify → console → appendFileSync) |
| Stryker mutation score regression after removing disables | Low | The 4 removed disables are for log-only code; mutation testing of adapter behavior is covered by `effect-logger.test.ts` |
| Test mock breakage from import re-routing | None | All 4 Effect test files mock `../logger.js` — adapter imports from same path, mocks intercept |

---

## Next Phase

**sdd-spec** — write delta specs with requirements and scenarios for `effect-f5-logger`.
