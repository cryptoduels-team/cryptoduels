# Effect-TS Integration — F1 Infra Resilience Slice

## Purpose

Replace hand-rolled RPC resilience primitives (retry + circuit breaker) in `apps/worker/src/infra/` with Effect-TS internals while preserving byte-compatible public API and passing 9 existing RED tests as the behavioral contract.

## Requirements

### Requirement: RPC Resilience Behavior

The system SHALL execute RPC requests through an Effect-based pipeline providing per-call timeout, transient-failure retry, revert pass-through, and success propagation.

#### Scenario: Successful RPC call passes through

- GIVEN a wrapped RPC request function
- WHEN a request succeeds on the first attempt
- THEN the result is returned unchanged
- AND the underlying request function is called exactly once

#### Scenario: Transient errors retried with observable attempt count

- GIVEN a wrapped RPC request function that fails twice with transient errors then succeeds
- WHEN a request is executed
- THEN the request function is called 3 times (1 initial + 2 retries)
- AND the final result is the successful value

#### Scenario: Contract revert errors not retried

- GIVEN a wrapped RPC request function that fails with a contract revert error (name = `ContractFunctionRevertedError`)
- WHEN a request is executed
- THEN the original error is thrown immediately without retry
- AND the request function is called exactly once

#### Scenario: Timeout per-call

- GIVEN a wrapped RPC request function with `timeoutMs` configured
- WHEN a request exceeds the timeout
- THEN an `RpcTimeoutError` is thrown with `method` and `attempts` fields

> **NEW in F1**: This timeout behavior does not exist in the legacy `resilient-rpc.ts`.
> The legacy module had no per-call timeout; the only bound was the viem transport
> `timeout` option (default 10_000ms in `operator/clients.ts:104`). The new module
> adds explicit per-call timeout via `Effect.timeout(timeoutMs)` with default 10_000ms.

### Requirement: Circuit Breaker State Machine

The system SHALL maintain an internal circuit breaker with states: `closed`, `open`, `half_open`. The breaker SHALL open after 5 consecutive transient failures (counting retried attempts as a single failure unit).

#### Scenario: Circuit opens after 5 consecutive transient failures

- GIVEN a wrapped RPC service with default circuit breaker options
- WHEN 5 consecutive requests each fail with transient errors
- THEN the 6th request fails immediately with `RpcCircuitOpenError` without calling the underlying request
- AND `getCircuitState` returns `'open'`

#### Scenario: OPEN rejects immediately without calling request

- GIVEN a circuit breaker in `open` state
- WHEN a request is executed
- THEN `RpcCircuitOpenError` is thrown
- AND the underlying request function is NOT called

#### Scenario: OPEN to HALF_OPEN after cooldown

- GIVEN a circuit breaker in `open` state with `resetTimeoutMs` elapsed
- WHEN the cooldown period passes
- THEN `getCircuitState` returns `'half_open'`

#### Scenario: HALF_OPEN to CLOSED on probe success

- GIVEN a circuit breaker in `half_open` state
- WHEN a probe request succeeds
- THEN the circuit transitions to `closed`
- AND `getCircuitState` returns `'closed'`

#### Scenario: HALF_OPEN to OPEN on probe failure

- GIVEN a circuit breaker in `half_open` state
- WHEN a probe request fails with a transient error
- THEN the circuit transitions back to `open`
- AND `getCircuitState` returns `'open'`

### Requirement: Public API Compatibility

The module SHALL export `wrapWithResilience(requestFn, options?)` and `getCircuitState(service)` with signatures and semantics compatible with the replaced `resilient-rpc.ts`.

#### Scenario: wrapWithResilience returns service with request method

- GIVEN a raw RPC request function
- WHEN `wrapWithResilience(fn, { timeoutMs, maxRetries })` is called
- THEN an `EffectRpcService` is returned with a `request` method
- AND the service can be passed to `getCircuitState`

#### Scenario: getCircuitState returns unknown for unwrapped service

- GIVEN an `EffectRpcService` not created by `wrapWithResilience`
- WHEN `getCircuitState` is called with that service
- THEN the return value is `'unknown'`

#### Scenario: operator/clients.ts import path change

- GIVEN the old import `from './resilient-rpc.js'` in `operator/clients.ts`
- WHEN F1 is implemented
- THEN the import changes to `from './effect-rpc-layer.js'`
- AND no other line in `operator/clients.ts` is modified

### Requirement: Dependency Admission

The system SHALL pin `effect@4.0.0-rc.112` (exact, no caret) in `apps/worker/package.json` with pnpm-lock.yaml reconciled.

#### Scenario: ADR records accept-with-constraints verdict

- GIVEN Effect 4.0 is an RC dependency
- WHEN `docs/adr/0009-effect-adoption.md` is created
- THEN it records: exact pin, isolation boundary (effect-rpc-layer.ts only), review date when 4.0 stable ships (Q3/Q4 2026), fund-adjacent proximity note

#### Scenario: dependencies.md row added

- GIVEN the effect dependency is admitted
- WHEN `docs/dependencies.md` is updated
- THEN a row exists for `effect` with pin version, scope, and constraints

### Requirement: Code Quality Gates

The implementation SHALL pass all quality gates without exceptions.

#### Scenario: TypeScript compilation clean

- GIVEN the implemented effect-rpc-layer.ts
- WHEN `tsc --noEmit` is executed
- THEN exit code is 0

#### Scenario: No type suppression directives

- GIVEN the implemented effect-rpc-layer.ts
- WHEN source is inspected
- THEN zero `@ts-ignore` or `@ts-expect-error` directives exist

#### Scenario: Function and file size limits

- GIVEN all functions in effect-rpc-layer.ts
- WHEN measured
- THEN every function is ≤20 lines
- AND the file is ≤400 lines

#### Scenario: Deleted code fully removed

- GIVEN F1 is implemented
- WHEN `retry.ts`, `resilient-rpc.ts`, and their dedicated test files are inspected
- THEN none of these files exist in the source tree

### Requirement: Tech-Debt Bridge Documentation

The coexistence of two circuit breaker implementations (Effect-based in effect-rpc-layer.ts, hand-rolled in circuit-breaker.ts) SHALL be documented as a deliberate temporary bridge.

#### Scenario: ADR documents dual-implementation bridge

- GIVEN `circuit-breaker.ts` is preserved for the saga
- WHEN `docs/adr/0009-effect-adoption.md` is written
- THEN it documents the dual-implementation as intentional, assigns F4 as the migration phase, and notes the saga as the sole consumer of the hand-rolled breaker

#### Scenario: Engram tech-debt entry exists

- GIVEN the dual-implementation is known
- WHEN Engram is queried for `tech-debt/infra/circuit-breaker-dual-impl`
- THEN observation #4816 exists with the bridge description and F4 assignment
