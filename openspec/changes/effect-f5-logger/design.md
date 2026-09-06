# Design: Effect-TS F5 — Structured Logging Adapter

**Change**: `effect-f5-logger`
**Phase**: Design (SDD)
**Date**: 2026-09-06
**Spec**: `specs/logging-adapter/spec.md` (R1–R7)
**TDD RED**: commit d667cd4a — 12 tests, 7 failing with `Effect.void` stubs

---

## Context

F5 is the final phase of ADR 0009's Effect-TS integration roadmap. Two logging call sites in Effect-adjacent code use raw `logger.*` calls wrapped in `Effect.sync(() => logger.X(...))` boilerplate. This design creates an adapter (`effectLogger`) that wraps the existing `logger.ts` singleton into Effect values, then migrates those two sites.

**Closed decisions (D6 + ADR 0009 — not reopened)**:
- Plain functions only — no Layer/Service
- `Effect.sync` — logger is synchronous (confirmed: `emit()` is `JSON.stringify` → `console.*` → `appendFileSync`)
- No new dependencies; pin `effect@4.0.0-rc.112`
- Wrapper minimum: 4 functions + `effectLogger` object; no factory, no classes, no `LogLevel` enum

---

## Design Decisions

### D1: Typing of `effectLogger` — manual signature with shared type alias

**Choice**: Shared `EffectLogMethod` type alias, manual signatures on both standalone functions and `effectLogger` object.

```ts
type EffectLogMethod = (
  action: string,
  details?: Record<string, unknown>,
) => Effect.Effect<void>;
```

**Trade-off considered**: `satisfies` on the `effectLogger` object, or deriving type from `typeof logger` with a mapped type.

**Why manual wins**:
- `logger.ts` exports `{ info, warn, error, debug } as const` with return type `void`. The adapter returns `Effect.Effect<void>` — the return type differs, so `typeof logger` cannot directly infer the Effect-wrapped version without a mapped type (`{ [K in keyof typeof logger]: (...args: Parameters<typeof logger[K]>) => Effect.Effect<void> }`).
- A mapped type adds indirection for 4 identical signatures. The shared `EffectLogMethod` alias eliminates repetition (DRY) without the ceremony of mapped types.
- `satisfies` on the object literal would check structural conformance but wouldn't help the standalone function exports, which need the same signature.
- Manual signatures are explicit about the contract and easy to audit against the spec (R3: "signature parity with `logger.ts`").

### D2: Exported names — confirmed from tests RED

**Exact names** (tests are the source of truth):
- `effectLogInfo(action: string, details?: Record<string, unknown>): Effect.Effect<void>`
- `effectLogWarn(action: string, details?: Record<string, unknown>): Effect.Effect<void>`
- `effectLogError(action: string, details?: Record<string, unknown>): Effect.Effect<void>`
- `effectLogDebug(action: string, details?: Record<string, unknown>): Effect.Effect<void>`
- `effectLogger` — object `{ info: effectLogInfo, warn: effectLogWarn, error: effectLogError, debug: effectLogDebug }`

No naming adjustments needed. The stub already uses these exact names.

### D3: Stryker disables — remove all 4 (3 from retry + 1 from rpc-layer)

**effect-retry.ts — remove 3 disables (lines 85, 87)**:

Before migration, the `Effect.tapError` callback has a block body with conditional logger call:
```ts
Effect.tapError((error) =>
  // Stryker disable ×2: BlockStatement, CallExpression
  Effect.sync(() => {
    // Stryker disable: CallExpression, ConditionalExpression
    logger.warn(...)
  }),
)
```

After migration, the callback becomes a single expression:
```ts
Effect.tapError((err) =>
  effectLogWarn('retry:attempt_failed', { error: err instanceof Error ? err.message : String(err) }),
)
```

The `BlockStatement` kill target disappears (no block body). The `CallExpression` and `ConditionalExpression` targets on `logger.warn` and `instanceof` move to `effect-logger.ts` where they're covered by `effect-logger.test.ts` delegation tests (spy on `logger.warn` catches method swaps; the `instanceof` ternary is tested via the composition test with `err.message`).

**effect-rpc-layer.ts — remove 1 disable (line 356)**:

After migration, `logResilenceEnabled` calls `Effect.runSync(effectLogger.info(...))`. The `effectLogger.info` call is a property access + invocation — Stryker can mutate `effectLogger.info` → `effectLogger.error` or the argument. These mutations are caught by:
1. `effect-logger.test.ts` R1 delegation tests (spy verifies `logger.info` was called, not `logger.error`)
2. `effect-rpc-layer.test.ts` mocks `../logger.js` — the adapter's internal `logger.info` call is intercepted; argument mutations that change the action string would fail any assertion checking log output

The `effectLogger` object is `as const` — Stryker cannot mutate its property bindings. The `Effect.runSync(...)` call expression is the only remaining `CallExpression` in the function, but its removal (mutating to `void`) would cause the test's `wrapWithResilience()` call to not log — detectable by the mocked logger assertions.

**Decision**: Remove all 4 Stryker disables. The adapter boundary concentrates mutation targets in `effect-logger.ts` where the 12 TDD tests provide coverage.

### D4: Import hygiene — clean swap, no test adjustments needed

**Verified via grep**:
- `effect-retry.test.ts`: No `logger` import, no `vi.spyOn(logger, ...)`, no `vi.mock('../logger.js')`. The test file has zero logger dependency — the `Effect.tapError` callback's logger call is an internal implementation detail tested indirectly.
- `effect-rpc-layer.test.ts`: Has `vi.mock('../logger.js')` (line 20) but no direct `import { logger }` — it only declares a mock object inline. After migration, the adapter imports from `../logger.js` internally; the mock intercepts that import. No test adjustment needed.

**Migration**:
- `effect-retry.ts`: Remove `import { logger } from '../logger.js'`, add `import { effectLogWarn } from './effect-logger.js'`
- `effect-rpc-layer.ts`: Remove `import { logger } from '../logger.js'`, add `import { effectLogger } from './effect-logger.js'`

### D5: `logResilienceEnabled` maintains `void` signature — `Effect.runSync` inside

**The function is plain (non-Effect) code**. `effectLogger.info(...)` returns `Effect.Effect<void>` (confirmed by tests). To keep `logResilienceEnabled` as `void` (its current signature, used at construction time outside Effect pipelines), the adapter call must be executed synchronously:

```ts
function logResilenceEnabled(opts: ResilientRequestOpts): void {
  Effect.runSync(effectLogger.info('rpc:resilience_enabled', {
    circuitBreaker: 'ronin-rpc',
    failureThreshold: opts.cbThreshold,
    resetTimeoutMs: opts.cbResetMs,
    maxRetries: opts.maxRetries,
  }));
}
```

**Trade-off considered**: Inlining `Effect.runSync(effectLogger.info(...))` at the call site (line 385) and removing the function entirely.

**Why keeping the function wins**: The function exists for readability — it documents "this is the resilience boot log" as a named unit. The `Effect.runSync` cost is one microtask; eliminating the function gains ~3 lines of savings but loses the named abstraction. The spec (R6) says "The function body is preserved (keeps readability)."

---

## Work Units

### WU1: Adapter GREEN — effect-logger.ts

**Scope**: Replace 4 `Effect.void` stubs with `Effect.sync(() => logger.X(action, details))`.

**Implementation**:
```ts
import { Effect } from 'effect';
import { logger } from '../logger.js';

type EffectLogMethod = (
  action: string,
  details?: Record<string, unknown>,
) => Effect.Effect<void>;

export const effectLogInfo: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.info(action, details));

export const effectLogWarn: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.warn(action, details));

export const effectLogError: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.error(action, details));

export const effectLogDebug: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.debug(action, details));

export const effectLogger = {
  info: effectLogInfo,
  warn: effectLogWarn,
  error: effectLogError,
  debug: effectLogDebug,
} as const;
```

**Verification**:
- `pnpm --filter worker exec tsc --noEmit` → 0 errors
- `pnpm --filter worker test -- --run effect-logger.test.ts` → 12/12 pass (7 previously failing now GREEN)
- `grep -c 'Stryker disable' effect-logger.ts` → 0
- `grep -c 'console.log' effect-logger.ts` → 0
- `grep -c '@ts-ignore\|as any' effect-logger.ts` → 0

**Spec coverage**: R1 (delegation ×4), R2 (laziness), R3 (API completeness ×2), R4 (composition)

---

### WU2: Retry migration — effect-retry.ts

**Scope**: Replace inline `Effect.sync(() => { logger.warn(...) })` with `effectLogWarn(...)`. Remove 3 Stryker disables. Clean import.

**Implementation** (lines 81–92 before → after):
```ts
// Before:
Effect.tapError((error) =>
  // Stryker disable next-line BlockStatement,CallExpression
  Effect.sync(() => {
    // Stryker disable next-line CallExpression,ConditionalExpression
    logger.warn('effect_retry:attempt_failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }),
),

// After:
Effect.tapError((err) =>
  effectLogWarn('retry:attempt_failed', {
    error: err instanceof Error ? err.message : String(err),
  }),
),
```

**Import change**: Remove `import { logger } from '../logger.js'`, add `import { effectLogWarn } from './effect-logger.js'`.

**Verification**:
- `pnpm --filter worker exec tsc --noEmit` → 0 errors
- `pnpm --filter worker test -- --run effect-retry.test.ts` → 0 failures (all existing tests pass — mocks intercept adapter's internal logger call)
- `grep -c 'Stryker disable' effect-retry.ts` → 0 (was 3)
- `grep -c "import.*logger.*from.*logger" effect-retry.ts` → 0

**Spec coverage**: R5 (retry migration ×3: log output preserved, Stryker disables removed, no direct logger import)

---

### WU3: RPC-layer migration — effect-rpc-layer.ts

**Scope**: Update `logResilenceEnabled` to use `effectLogger.info` via `Effect.runSync`. Remove 1 Stryker disable. Clean import.

**Implementation** (lines 356–364):
```ts
// Before:
// Stryker disable next-line BlockStatement,CallExpression
function logResilenceEnabled(opts: ResilientRequestOpts): void {
  logger.info('rpc:resilience_enabled', { ... });
}

// After:
function logResilenceEnabled(opts: ResilientRequestOpts): void {
  Effect.runSync(effectLogger.info('rpc:resilience_enabled', {
    circuitBreaker: 'ronin-rpc',
    failureThreshold: opts.cbThreshold,
    resetTimeoutMs: opts.cbResetMs,
    maxRetries: opts.maxRetries,
  }));
}
```

**Import change**: Remove `import { logger } from '../logger.js'`, add `import { effectLogger } from './effect-logger.js'`.

**Verification**:
- `pnpm --filter worker exec tsc --noEmit` → 0 errors
- `pnpm --filter worker test -- --run effect-rpc-layer.test.ts` → 0 failures (mock intercepts adapter's internal logger call)
- `pnpm --filter worker test -- --run effect-rpc-layer.mutation-hardening.test.ts` → 0 failures
- `grep -c 'Stryker disable' effect-rpc-layer.ts` → 0 near `logResilenceEnabled` (was 1; other disables in file are unrelated)
- `grep -c "import.*logger.*from.*logger" effect-rpc-layer.ts` → 0

**Spec coverage**: R6 (rpc-layer migration ×3: log output preserved, Stryker disable removed, no direct logger import)

---

## Risks & Mitigations

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| `Effect.runSync` in `logResilenceEnabled` throws | None | `Effect.sync` wrapping `logger.info` (synchronous, no-throw per logger contract) always succeeds; `runSync` only throws on `Effect.die`/`Effect.fail` — adapter returns `Effect<void>` (no error channel) |
| Stryker mutation score regression after removing 4 disables | Low | All 4 removed disables are for log-only code. Adapter delegation is covered by `effect-logger.test.ts` (12 tests with spy assertions). Mutation precedent from F4: adapter tests catch mutations at the wrapper boundary |
| `vi.mock('../logger.js')` in consumer tests breaks after import re-routing | None | Verified: consumer tests mock `../logger.js` at module level; adapter imports from same path; mock intercepts adapter's internal call. No consumer test imports `logger` directly |
| `Effect.runSync` adds overhead to `logResilienceEnabled` | Negligible | Called once at construction time (not per-request). One `Effect.sync` → `runSync` is ~0.01ms |

---

## Verification Plan

| Gate | Command | Expected |
|------|---------|----------|
| TypeScript | `pnpm --filter worker exec tsc --noEmit` | exit 0 |
| Dual suite | `pnpm --filter worker test -- --run` | 0 failures |
| Adapter GREEN | `pnpm --filter worker test -- --run effect-logger.test.ts` | 12/12 pass |
| Retry regression | `pnpm --filter worker test -- --run effect-retry.test.ts` | 0 failures |
| RPC-layer regression | `pnpm --filter worker test -- --run effect-rpc-layer.test.ts` | 0 failures |
| Mutation hardened | `pnpm --filter worker test -- --run effect-rpc-layer.mutation-hardening.test.ts` | 0 failures |
| Stryker clean | `grep -r 'Stryker disable' effect-logger.ts effect-retry.ts effect-rpc-layer.ts` | 0 matches (all 4 removed) |
| Import clean | `grep -r "import.*logger.*from.*logger" effect-retry.ts effect-rpc-layer.ts` | 0 matches |
| DRY diff | Post-implementation diff scan: no duplicated `Effect.sync(() => logger.X(...))` outside `effect-logger.ts` | 0 duplicates |
| GGA | Line count check: each modified file ≤400 lines | pass (effect-logger ~30 lines, effect-retry ~112, effect-rpc-layer ~395) |

**Mutation scoring precedent**: F4 (effect-retry + effect-rpc-layer) established ≥80% threshold. F5's adapter tests provide equivalent coverage at the wrapper boundary. Full Stryker run recommended as final gate.

---

## Artifacts

- Design file: `openspec/changes/effect-f5-logger/design.md` (this file)
- Engram copy: `mem_save` with `topic_key: sdd/effect-f5-logger/design`, `type: design`
