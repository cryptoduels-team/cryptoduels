# Saga Compensation Specification

## Purpose

txHash delivery for the create-duel saga compensation path. The compensation trust-chain (receipt-check → skip-or-compensate) MUST receive the correct on-chain txHash through saga-local error-attached state — never through shared mutable fields.

---

## Requirements

### Requirement: Compensation reads txHash from saga-owned ctx only

The saga catch path SHALL extract `txHash` exclusively from `ctx.txHash` or `err.txHash` (on `DuelTxHashError`). The system MUST NOT fall back to `deps.duelCreator.txHash` or any shared mutable state.

#### Scenario: Happy path — txHash propagated via createDuel return

- GIVEN `deps.duelCreator.createDuel` resolves with `0xhashOK`
- WHEN `createDuelSaga` executes
- THEN `ctx.txHash` equals `0xhashOK`
- AND `deps.onReceiptSuccess` receives `0xhashOK`
- AND `receiptCheck` is never called (no error, no compensation)
- **Test path**: T1 in `create-duel-saga-txhash-attached.test.ts` [RED]

#### Scenario: Throw-after-write — DuelTxHashError carries hash to receiptCheck

- GIVEN `deps.duelCreator.createDuel` throws `DuelTxHashError('0xhashA', { cause: Error })`
- WHEN the saga catch block runs
- THEN `receiptCheck` is called with `0xhashA` (not `undefined`)
- AND compensation proceeds (clearDuel + requeue for both players)
- **Test path**: T2 in `create-duel-saga-txhash-attached.test.ts` [RED]

#### Scenario: Throw-before-send — plain Error, no receipt check

- GIVEN `deps.duelCreator.createDuel` throws `Error('gas estimation failed')`
- WHEN the saga catch block runs
- THEN `receiptCheck` is never called
- AND compensation proceeds directly (clearDuel + requeue + notify)
- **Test path**: T3 in `create-duel-saga-txhash-attached.test.ts` [RED]

#### Scenario: Interleaving — two sequential sagas, no cross-contamination

- GIVEN two sagas share the same `deps.duelCreator` instance
- WHEN Saga1 throws `DuelTxHashError('0xhashA')` then Saga2 throws `DuelTxHashError('0xhashB')`
- THEN `receiptCheck` receives `0xhashA` for Saga1 and `0xhashB` for Saga2
- AND no shared mutable state leaks between saga executions
- **Test path**: T4 in `create-duel-saga-txhash-attached.test.ts` [RED]

---

### Requirement: DuelCreator.txHash field MUST NOT be publicly readable

`DuelCreator.txHash` SHALL be removed or made private. No production code or test code SHALL read `deps.duelCreator.txHash`.

#### Scenario: Static source invariant

- GIVEN `apps/worker/src/ws/saga/create-duel-saga.ts` is read as text
- WHEN searching for the string `deps.duelCreator.txHash`
- THEN zero occurrences are found
- **Test path**: T5 in `create-duel-saga-txhash-attached.test.ts` [RED]

---

### Requirement: Post-write failure throws DuelTxHashError with attached txHash

`createDuelInternal` SHALL throw `DuelTxHashError(txHash, { cause })` when `waitForTransactionReceipt` or `fulfillPendingVrf` fails after `writeContract` has succeeded. The thrown error MUST carry the exact `txHash` returned by `writeContract`.

#### Scenario: Receipt timeout

- GIVEN `writeContract` returns `0xhashA`
- WHEN `waitForTransactionReceipt` times out
- THEN `createDuelInternal` throws `DuelTxHashError` with `txHash === '0xhashA'`
- AND the error's `cause` is the original timeout error
- **Test path**: T2 covers downstream consumption; unit test for `createDuelInternal` throw path [RED]

#### Scenario: Testnet VRF fulfillment failure

- GIVEN `writeContract` returns `0xhashA` and `waitForTransactionReceipt` succeeds
- WHEN `fulfillPendingVrf` reverts
- THEN `createDuelInternal` throws `DuelTxHashError` with `txHash === '0xhashA'`
- AND the error's `cause` is the original revert error
- **Test path**: `creator.test.ts` — testnet VRF failure path [RED]

---

### Requirement: Trust-chain intact — receipt check rethrow on RPC error

`checkReceiptBeforeCompensate` SHALL rethrow RPC errors (emit `CompensationEscalation` + return `true` to skip compensation). When `result.status === 'success'`, compensation MUST be skipped entirely.

#### Scenario: Receipt success — skip compensation

- GIVEN `receiptCheck` returns `{ status: 'success' }`
- WHEN `checkReceiptBeforeCompensate` runs
- THEN it returns `true`
- AND `onReceiptSuccess` callback is invoked
- AND compensation is skipped
- **Test path**: `create-duel-saga-onreceipt-success.test.ts`

#### Scenario: RPC unreachable — skip compensation (trust-chain)

- GIVEN `receiptCheck` throws an RPC error
- WHEN `checkReceiptBeforeCompensate` runs
- THEN it logs `saga:duel:receipt_unavailable` and returns `true`
- AND `CompensationEscalation` is emitted for both players
- **Test path**: `create-duel-saga-receipt-check.test.ts`

---

### Requirement: Biome zero diagnostics in src/ws/saga

`biome check apps/worker/src/ws/saga/` SHALL exit 0 with 0 diagnostics. Fixes are mechanical: 29 format, 4 organizeImports, 3-4 noUnusedImports, 6 noUnusedVariables, 2 noNonNullAssertion, 1 suppressions/unused.

#### Scenario: Biome clean

- GIVEN all files in `apps/worker/src/ws/saga/` are saved
- WHEN `biome check apps/worker/src/ws/saga/` is run
- THEN exit code is 0 and diagnostic count is 0
- **Test path**: CI gate — biome lint step

---

### Requirement: Worker test suite passes after change

The full worker test suite (`vitest --pool=forks`) SHALL pass with 0 regressions. The 6 blast-radius test files SHALL be migrated from `deps.duelCreator.txHash =` mock pattern to error-attached pattern.

#### Scenario: Full suite green

- GIVEN all code changes are applied
- WHEN `pnpm --filter worker test` is run
- THEN exit code is 0
- AND no test regressions
- **Test path**: CI gate — worker test step

---

### Requirement: tsc worker exits 0

TypeScript compilation for the worker package SHALL exit 0 after the change. SagaDeps interface removal of `txHash` property SHALL not break compilation.

#### Scenario: Type check clean

- GIVEN all code changes are applied
- WHEN `tsc --noEmit` is run in `apps/worker`
- THEN exit code is 0
- **Test path**: CI gate — typecheck step
