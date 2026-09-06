# Logging Adapter Specification

## Purpose

F5 completes the Effect-TS integration roadmap (ADR 0009). Create an adapter (`effectLogger`) that wraps the existing `logger.ts` singleton into Effect values, then migrate the two Effect-adjacent logging call sites to use it. Plain functions only (ADR 0009 permanent constraint). No new dependencies (D6 grill decision). TDD RED already committed (d667cd4a) â€” 12 tests define the behavioral contract.

## Scope

- **Modified**: `effect-logger.ts` (4 stubs â†’ `Effect.sync` implementations)
- **Modified**: `effect-retry.ts` (migrate `tapError` to `effectLogWarn`, remove 3 Stryker disables)
- **Modified**: `effect-rpc-layer.ts` (`logResilenceEnabled` â†’ `effectLogger.info`, remove 1 Stryker disable)
- **Unchanged**: `effect-logger.test.ts` (12 tests, already written, not modified)
- **Unchanged**: `logger.ts` (adapter wraps it, does not modify it)
- **Excluded**: Non-Effect logger sites (event-bus, redis, player-mutex, checkpoint-store, redis-pubsub, wide-logger), error-classification.ts, new logging call sites, Layer/Service patterns, new dependencies

## Requirements

### R1: Delegation

Each `effectLog{Info,Warn,Error,Debug}` function SHALL execute the corresponding `logger.{info,warn,error,debug}` method with `(action, details)` when the returned Effect is run via `Effect.runSync`. The delegation is direct: no transformation, no filtering, no additional side effects.

**Tests**: effect-logger.test.ts â€” lines 47-51 (info), 61-65 (warn), 76-79 (error), 89-93 (debug)

#### Scenario: effectLogInfo delegates to logger.info

- GIVEN `effectLogInfo('test:action', { key: 'value' })`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.info` is called once with `('test:action', { key: 'value' })`

#### Scenario: effectLogWarn delegates to logger.warn

- GIVEN `effectLogWarn('test:warn', { severity: 'medium' })`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.warn` is called once with `('test:warn', { severity: 'medium' })`

#### Scenario: effectLogError delegates to logger.error

- GIVEN `effectLogError('test:error', { code: 500 })`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.error` is called once with `('test:error', { code: 500 })`

#### Scenario: effectLogDebug delegates to logger.debug

- GIVEN `effectLogDebug('test:debug', { trace: true })`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.debug` is called once with `('test:debug', { trace: true })`

### R2: Laziness

Constructing an Effect via `effectLog{Info,Warn,Error,Debug}(...)` SHALL NOT produce any side effect. The underlying `logger.*` method SHALL only be called when the Effect is explicitly run (`Effect.runSync`, `Effect.runPromise`, etc.).

**Tests**: effect-logger.test.ts â€” lines 114-119

#### Scenario: constructing Effect does not call logger

- GIVEN `effectLogInfo('lazy:test')`
- WHEN the Effect is constructed but NOT run
- THEN `logger.info` has NOT been called

#### Scenario: running Effect triggers logger call

- GIVEN `effectLogInfo('lazy:test')`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.info` is called once

### R3: API Completeness

The `effectLogger` convenience object SHALL expose `{ info, warn, error, debug }` as functions. Each method SHALL have signature parity with `logger.ts`: `(action: string, details?: Record<string, unknown>) => Effect.Effect<void>`. Calling `effectLogger.info(...)` delegates identically to `effectLogInfo(...)`.

**Tests**: effect-logger.test.ts â€” lines 98-110

#### Scenario: effectLogger exposes all four methods

- GIVEN the `effectLogger` object
- WHEN inspected
- THEN it has `info`, `warn`, `error`, `debug` properties that are all functions

#### Scenario: effectLogger.info delegates correctly

- GIVEN `effectLogger.info('convenience:test')`
- WHEN the Effect is run via `Effect.runSync`
- THEN `logger.info` is called once with `('convenience:test', undefined)`

### R4: Composition

The adapter wrappers SHALL compose in standard Effect pipelines. `effectLogWarn` must work inside `Effect.tapError` (the real pattern from `effect-retry.ts`). `effectLog{Info,Error,Debug}` must work inside `Effect.pipe`. The wrappers return `Effect.Effect<void>` which is composable with any Effect pipeline.

**Tests**: effect-logger.test.ts â€” lines 122-139

#### Scenario: effectLogWarn composes with Effect.tapError

- GIVEN `Effect.fail(new Error('rpc timeout'))`
- WHEN piped through `Effect.tapError((err) => effectLogWarn('retry:attempt_failed', { error: err.message }))`
- THEN the Effect exits as `Failure` (original error preserved) AND `logger.warn` is called with `('retry:attempt_failed', { error: 'rpc timeout' })`

### R5: Migration â€” retry call site

The `effect-retry.ts` `tapError` block (lines 84-91) SHALL be replaced with a single `effectLogWarn('effect_retry:attempt_failed', {...})` call. The log action string `effect_retry:attempt_failed` and the `{ error: message }` details shape SHALL be preserved exactly â€” zero regression in log output. Three Stryker `disable next-line` comments (BlockStatement, CallExpression, ConditionalExpression) SHALL be removed.

**Tests**: Covered by existing `effect-retry.test.ts` (mock `../logger.js` â€” adapter's internal call is intercepted). The `effect-logger.test.ts` composition test validates the tapError pattern.

#### Scenario: retry log output preserved after migration

- GIVEN `withEffectRetry` with a failing RPC effect
- WHEN retry attempts fail
- THEN `logger.warn` is called with action `'effect_retry:attempt_failed'` and `{ error: <message> }` â€” identical to pre-migration output

#### Scenario: Stryker disables removed

- GIVEN `effect-retry.ts` after migration
- WHEN grep for `Stryker disable` in the file
- THEN 0 occurrences (3 removed)

#### Scenario: no direct logger import in effect-retry.ts

- GIVEN `effect-retry.ts` after migration
- WHEN checking imports
- THEN no `import { logger }` from `'../logger.js'` exists; only `import { effectLogWarn }` from `'./effect-logger.js'`

### R6: Migration â€” rpc-layer call site

The `logResilenceEnabled` function in `effect-rpc-layer.ts` (lines 356-364) SHALL be updated to call `effectLogger.info(...)` instead of `logger.info(...)`. The function body is preserved (keeps readability). The log action string `rpc:resilience_enabled` and details shape SHALL be preserved exactly. One Stryker `disable next-line` comment SHALL be removed.

**Tests**: Covered by existing `effect-rpc-layer.test.ts` and `effect-rpc-layer.mutation-hardening.test.ts` (mock `../logger.js` â€” adapter's internal call is intercepted).

#### Scenario: rpc resilience boot log preserved after migration

- GIVEN `logResilenceEnabled(opts)` after migration
- WHEN called at construction time
- THEN `logger.info` is called with action `'rpc:resilience_enabled'` and `{ circuitBreaker, failureThreshold, resetTimeoutMs, maxRetries }` â€” identical to pre-migration output

#### Scenario: Stryker disable removed from rpc-layer

- GIVEN `effect-rpc-layer.ts` after migration
- WHEN grep for `Stryker disable` near `logResilenceEnabled`
- THEN 0 occurrences (1 removed)

#### Scenario: no direct logger import in effect-rpc-layer.ts

- GIVEN `effect-rpc-layer.ts` after migration
- WHEN checking imports
- THEN no `import { logger }` from `'../logger.js'` exists in the file; only `import { effectLogger }` from `'./effect-logger.js'`

### R8: RpcTimeoutError carries message

`RpcTimeoutError` in `effect-rpc-layer.ts` SHALL include a `readonly message: string` field. This aligns with the precedent set by `RpcCircuitOpenError` (F4), `CircuitOpenFailure`, and `RetryExhaustedError` â€” all of which carry `message`. Without it, `RpcTimeoutError` instances produce empty log output when `err.message` is accessed.

**Tests**: Covered by existing `effect-rpc-layer.test.ts` and `effect-rpc-layer.decoupled.test.ts` (construction tests verify `_tag` and field presence). Additional grep gate in R7.

#### Scenario: RpcTimeoutError construction includes message

- GIVEN `new RpcTimeoutError({ method: 'eth_call', attempts: 3 })`
- WHEN the error is constructed
- THEN `err.message` is a non-empty string (e.g., `'rpc request timed out for eth_call after 3 attempts'`)

#### Scenario: RpcTimeoutError construction site uses message

- GIVEN `wrapWithTimeout` in `effect-rpc-layer.ts` (line 304)
- WHEN the timeout fires and constructs `new RpcTimeoutError(...)`
- THEN the construction includes a `message` field with descriptive content referencing `method` and `attempts`

#### Scenario: no Data.TaggedError classes without message in effect-rpc-layer.ts

- GIVEN all `Data.TaggedError` classes in `effect-rpc-layer.ts`
- WHEN each class definition is inspected
- THEN every class includes `readonly message: string` in its fields

### R7: Cleanup and quality gates

All modified files SHALL pass: `tsc --noEmit` with 0 errors, `pnpm --filter worker test` with 0 failures (dual suite â€” vitest + any other runner), 0 `console.log` residual in modified files, 0 `@ts-ignore` or `as any`, each modified file â‰¤400 lines (GGA). The 12 tests in `effect-logger.test.ts` SHALL all pass (GREEN). No test files are modified.

**Tests**: CI pipeline + grep gate (no dedicated test).

#### Scenario: TypeScript compilation clean

- GIVEN the implemented adapter and migrations
- WHEN `tsc --noEmit` is executed
- THEN exit code is 0

#### Scenario: test suite green

- GIVEN the implemented adapter and migrations
- WHEN `pnpm --filter worker test` is executed
- THEN 0 failures, 12/12 effect-logger tests pass

#### Scenario: no console.log residual

- GIVEN files: `effect-logger.ts`, `effect-retry.ts`, `effect-rpc-layer.ts`
- WHEN grep for `console.log` in these files
- THEN 0 occurrences

#### Scenario: no type escapes

- GIVEN files: `effect-logger.ts`, `effect-retry.ts`, `effect-rpc-layer.ts`
- WHEN grep for `@ts-ignore` or `as any` in these files
- THEN 0 occurrences

#### Scenario: file size within GGA limit

- GIVEN files: `effect-logger.ts`, `effect-retry.ts`, `effect-rpc-layer.ts`
- WHEN line count is checked
- THEN each file is â‰¤400 lines

## Traceability Matrix

| Req | Scenarios | Tests | Source |
|-----|-----------|-------|--------|
| R1 Delegation | 4 | effect-logger.test.ts:47-93 (4 delegation tests) | TDD RED d667cd4a |
| R2 Laziness | 2 | effect-logger.test.ts:114-119 | TDD RED d667cd4a |
| R3 API Completeness | 2 | effect-logger.test.ts:98-110 | TDD RED d667cd4a |
| R4 Composition | 1 | effect-logger.test.ts:122-139 | TDD RED d667cd4a |
| R5 Migration retry | 3 | effect-retry.test.ts (mock interception) + effect-logger.test.ts:122-139 | Proposal scope |
| R6 Migration rpc-layer | 3 | effect-rpc-layer.test.ts + mutation-hardening.test.ts (mock interception) | Proposal scope |
| R7 Cleanup/quality | 5 | CI pipeline + grep gate | GGA-rules.md |
| R8 RpcTimeoutError message | 3 | effect-rpc-layer.decoupled.test.ts + grep gate | Scope change (F4 precedent) |

**Total**: 8 requirements, 23 scenarios, 12 unit tests + CI gates

## Acceptance Criteria (from proposal)

1. `tsc` compiles with 0 errors
2. `effect-logger.test.ts`: 12/12 tests pass (GREEN)
3. No Stryker `disable next-line` comments in `effect-retry.ts` (3 removed) or `effect-rpc-layer.ts` (1 removed)
4. No `@ts-ignore` or `as any` in modified files
5. No import of `logger` from `effect-retry.ts` or `effect-rpc-layer.ts` (migrated to adapter)
6. `vi.mock('../logger.js')` patterns in test files remain unbroken (no test file changes)
7. Each modified file â‰¤400 lines (GGA)
