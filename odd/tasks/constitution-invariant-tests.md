# Constitution invariant tests: retry + listener + operator

## Context

The INFRA constitution rework (PR #1244, merged as 4c033b07) documented two coverage
gaps honestly: INV-RetryBoundedAttempts has no dedicated test, and the listener and
operator resilience SUTs have no INV-X at all. The director ordered this debt closed.

## Approach

- Characterization property tests against EXISTING code: the tests must PASS. If a
  property fails against current code, that is a finding to escalate, never a reason
  to weaken the invariant silently.
- Follow the house pattern of apps/worker/src/infra/player-mutex.property.test.ts:
  header citing the constitution section, one it() per INV-X, fast-check, numRuns 25.
- New INV-X ids get added to the constitution (§1 table, §13/§14/§15 gap sections,
  Currency marker).

## Planned invariants

- INV-RetryBoundedAttempts (infra/effect-retry.property.test.ts): withEffectRetry
  invokes the effect at most maxAttempts times and surfaces RetryExhaustedError.
- INV-ListenerCheckpointMonotonic (events/): advanceCheckpointRef never moves the
  checkpoint backwards, for any sequence of candidate blocks.
- INV-ListenerEventKeyDedup (events/): deduplicateEvent/eventKey deduplicate exactly
  the same (txHash, logIndex) and never distinct pairs.
- INV-OperatorGasCapsBounded (operator/): enforceOperatorGasCaps clamps any input gas
  params into [GAS_FLOOR_PRIORITY_FEE, GAS_FEE_CAP] bounds.
- INV-OperatorErrorClassificationStable (operator/): isDeterministicRevert and
  isTransientOperatorError are stable per input and mutually exclusive.

## Tasks

- [ ] T1 writer: 3 property test files + constitution update
- [ ] T2 verify: targeted vitest green, lint, type-check
- [ ] T3 commit + PR + merge
