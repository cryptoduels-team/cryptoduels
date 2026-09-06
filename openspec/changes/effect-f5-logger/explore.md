# Exploration: Effect-TS F5 — Structured Logging Adapter

**Change**: `effect-f5-logger`
**Phase**: F5 (last phase of ADR 0009 roadmap)
**Date**: 2026-09-06
**Classification**: MODERATE
**ADR**: 0009 (Effect roadmap), D6 (grill F4)
**TDD RED**: commit d667cd4a — 12 tests, 7 failing with stub Effect.void

---

## 1. Context

F5 is the final phase of the Effect-TS integration roadmap. It creates an adapter between Effect pipelines and the existing `logger.ts` singleton, then migrates the two call sites in Effect code that currently use raw `logger.*` calls with `Effect.sync(() => logger.X(...))` boilerplate.

D6 (grill decision): integrate over existing `logger.ts`, no new dependency, no Layer/Service. ADR 0009 permanent constraint: plain functions only.

---

## 2. Current State

### 2a. Call Sites (confirmed — exactly 2)

| # | File | Line | Current code | Migration target |
|---|------|------|-------------|-----------------|
| 1 | `effect-retry.ts` | 84-91 | `Effect.tapError((error) => Effect.sync(() => { /* Stryker ×3 */ logger.warn('effect_retry:attempt_failed', {...}) }))` | Replace with `Effect.tapError((err) => effectLogWarn('retry:attempt_failed', {...}))` — eliminates `Effect.sync` wrapper, eliminates 3 Stryker disables |
| 2 | `effect-rpc-layer.ts` | 356-364 | `function logResilenceEnabled(opts) { logger.info('rpc:resilience_enabled', {...}) }` (plain function, not in Effect pipeline) | Replace with `effectLogger.info('rpc:resilience_enabled', {...})` (still run via `Effect.runSync` or direct call) — eliminates standalone log-only function |

### 2b. Consumers (who imports logger from Effect-adjacent code)

Files that mock `../logger.js` in tests related to Effect modules:

| Test file | Mock style | Impact from migration? |
|-----------|-----------|----------------------|
| `effect-rpc-layer.test.ts` | `vi.mock('../logger.js', ...)` — full mock | No breakage — Effect modules still import `logger`, adapter wraps it |
| `effect-rpc-layer.mutation-hardening.test.ts` | `vi.mock('../logger.js', ...)` — full mock | No breakage — same reason |
| `resilient-rpc.test.ts` | `vi.mock('../logger.js', ...)` — full mock | No breakage — re-pointed to effect-rpc-layer |
| `effect-logger.test.ts` | `vi.spyOn(logger, ...)` — spy (not mock) | This IS the adapter test — no breakage |

### 2c. Existing effect-logger.ts (TDD RED stub)

Already created (commit d667cd4a). 46 lines. Returns `Effect.void` without calling logger — 7 of 12 tests intentionally FAIL. Implementation target: replace `Effect.void` with `Effect.sync(() => logger.X(action, details))`.

### 2d. Other Effect code with logger

**No additional Effect-adjacent logging found.** The grep of `apps/worker/src/infra/*.ts` (excluding tests) shows logger usage in:

- `event-bus.ts` (logger.debug, logger.error) — plain TypeScript, not Effect pipelines
- `checkpoint-store.ts` (logger.debug) — plain TypeScript
- `player-mutex.ts` (logger.debug, logger.error) — plain TypeScript
- `redis-pubsub.ts` (logger.error, logger.info, logger.warn, logger.debug) — plain TypeScript
- `redis.ts` (logger.error, logger.warn, logger.info) — plain TypeScript
- `wide-logger.ts` (logger.info) — plain TypeScript, already a logger abstraction

None of these are in Effect pipelines. The scope (2 call sites) is correct and complete.

---

## 3. Constraints (from D6 + ADR 0009)

| Constraint | Source | Implication |
|-----------|--------|------------|
| Plain functions only — no Layer/Service | ADR 0009 permanent | `effectLogInfo` etc. are standalone exported functions, not a Layer |
| Integrate over existing `logger.ts` | D6 (grill F4) | Adapter imports from `../logger.js`, no new logging dependency |
| No new dependencies | D6 | No Pino, no Effect Logger service |
| `Effect.sync` is sufficient | Logger is synchronous (emit() calls console.* + appendFileSync) | No async Effect needed |
| `effect@4.0.0-rc.112` pinned | Project lockfile | Use `Effect.sync` (not `Effect.promise`) |
| GGA: structured JSON logging mandatory | apps/worker/AGENTS.md | Adapter preserves `{action, details}` signature |
| GGA: ≤400 lines per file | GGA-rules.md | effect-logger.ts is 46 lines — safe |
| C zero tech-debt, zero LSP/TS errors | Director mandate | No `@ts-ignore`, no `as any`, no TODOs |

---

## 4. Risks and Edge Cases

### 4a. Effect.sync is sufficient — CONFIRMED

Logger's `emit()` function is synchronous: `JSON.stringify` → `console.error/warn/info` → `appendFileSync`. No async code paths. `Effect.sync(() => logger.X(...))` is the correct adapter pattern.

### 4b. Interruption safety — NOT A CONCERN

The adapter calls `Effect.sync` which is an uninterruptible atomic side-effect in Effect. No fiber interruption can leave a log call half-executed. The caller in `effect-retry.ts` uses `Effect.tapError` which runs synchronously in the error channel — interruption is not a factor.

### 4c. Type parity — NO NEED for typeof logger

`logger.ts` exports `logger` as `{ info, warn, error, debug } as const`. The adapter's `effectLogger` object has the same shape. The functions are the adapter's own type — they accept `(action: string, details?: Record<string, unknown>)` matching logger's signature. No `typeof logger` needed.

### 4d. Test mock pattern — COMPATIBLE

All Effect-related tests mock `../logger.js` with `vi.mock`. The adapter imports from `../logger.js` — tests that mock this path will intercept the adapter's internal call. Tests that spy (like `effect-logger.test.ts`) will see the call. No mock breakage.

### 4e. Stryker mutation hardening — IMPROVEMENT

Call site 1 has 3 Stryker disables (lines 85, 87, 88 of effect-retry.ts). After migration, the `Effect.sync` wrapper + conditional/logger call are replaced by a single `effectLogWarn(...)` call. The Stryker disables become unnecessary because:
- The Effect.tapError callback body is now a single expression (no BlockStatement to kill)
- The adapter's internal delegation is tested by effect-logger.test.ts (separate file)

### 4f. logResilienceEnabled function — can be inlined

In `effect-rpc-layer.ts`, `logResilenceEnabled` is a standalone function that only calls `logger.info`. After migration, it can either:
- Be inlined at the call site (line 385): `Effect.runSync(effectLogger.info('rpc:resilience_enabled', {...}))` — but this introduces `Effect.runSync` in non-Effect code
- Remain as a plain function calling `effectLogger.info(...)` — same as today but via adapter

**Recommendation**: Keep as plain function for now. The function exists for readability (it logs on construction, not inside the Effect pipeline). Using the adapter still centralizes the import.

---

## 5. Approach Comparison

| Approach | Description | Pros | Cons | Effort |
|----------|-------------|------|------|--------|
| **A. Direct Effect.sync wrapper** | Replace `Effect.void` stubs with `Effect.sync(() => logger.X(...))` | Simplest, matches D6 decision, zero new patterns | Minimal — already proven in F1/F2/F3 | Low |
| **B. Effect Logger service** | Create an Effect Layer/Service for logger | Proper Effect-native logging | Violates ADR 0009 (plain functions only), adds complexity | High |

**Approach A is the only viable option** given D6 and ADR 0009 constraints.

---

## 6. Scope for Proposal

### In scope

1. **effect-logger.ts** — replace 4 `Effect.void` stubs with `Effect.sync(() => logger.X(...))` implementations
2. **effect-retry.ts:84-91** — replace `Effect.sync(() => { logger.warn(...) })` with `effectLogWarn(...)`, remove 3 Stryker disables
3. **effect-rpc-layer.ts:356-364** — replace `logResilenceEnabled` body to use `effectLogger.info(...)` (keep function for readability)
4. **Tests** — 7 currently-failing tests in `effect-logger.test.ts` should pass after implementation

### Out of scope

- Migrating non-Effect code (event-bus, redis, player-mutex, etc.) to Effect logger — these are plain TypeScript, not Effect pipelines
- Adding new logging call sites — F5 is adapter only
- Pino or any new logging dependency
- Layer/Service patterns — ADR 0009 prohibits this

---

## 7. File Impact Summary

| File | Lines today | Change type | Risk |
|------|-------------|-------------|------|
| `effect-logger.ts` | 46 | Replace stub implementations | None — TDD RED tests define behavior |
| `effect-retry.ts` | 116 | Remove Effect.sync wrapper + 3 Stryker disables | Low — same logger call, different invocation |
| `effect-rpc-layer.ts` | 395 | Update logResilenceEnabled to use adapter | None — same logger call |
| `effect-logger.test.ts` | 141 | No change needed | None — tests already written |

---

## 8. Measured Facts

- **effect-logger.ts**: 46 lines (TDD RED stub), 12 tests (5 pass with Effect.void, 7 fail correctly)
- **effect-retry.ts**: 116 lines, 1 call site (line 88, `logger.warn`), 3 Stryker disables
- **effect-rpc-layer.ts**: 395 lines, 1 call site (line 358, `logger.info`), 1 Stryker disable
- **logger.ts**: 175 lines, singleton `{info, warn, error, debug}`, fully synchronous
- **Test mock pattern**: `vi.mock('../logger.js', ...)` — all 4 Effect test files use this
- **No other Effect-adjacent logger usage**: grep confirms only 2 call sites

---

## 9. Ready for Proposal

**Yes** — all constraints resolved:

- Call sites identified and confirmed (2 sites, no hidden third)
- D6 decision closes all direction questions (plain functions, existing logger, no new deps)
- TDD RED tests define the complete behavioral spec (12 tests, 7 failing by design)
- No test mock breakage from migration
- Stryker disables become unnecessary (improvement, not risk)
- Zero open questions — D6 resolved everything in the grill

**Next phase**: `sdd-propose` — create the change proposal with intent, scope, and approach.
