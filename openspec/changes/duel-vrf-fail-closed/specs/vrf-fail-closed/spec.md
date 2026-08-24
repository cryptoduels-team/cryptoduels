# Delta — VRF Fail-Closed Auto-Fulfill

## Overview

The worker gates VRF serialization (`createDuel` VRF lock) and auto-fulfill (`fulfillPendingVrf`) behind a single truthiness check on `cfg.testnetVrfAddress`. When set in production, this activates a code path that calls `fulfillPending()` on a coordinator that does not support it — causing duplicate VRF requests, nonce collisions, and silent duel hangs.

The fix introduces an explicit `autoTestnetVrfFulfill` boolean flag (default `false`) that must be AND-gated with `testnetVrfAddress` at both gate sites. Production stays safe by default; testnet activates only when the operator explicitly sets `VRF_AUTO_FULFILL=true`.

---

## ADDED Requirements

### Requirement: Config field autoTestnetVrfFulfill

The Config type MUST include a boolean field `autoTestnetVrfFulfill` with default value `false`.

The system SHALL parse the `VRF_AUTO_FULFILL` environment variable and coerce it to boolean using the pattern `optional('VRF_AUTO_FULFILL', 'false') === 'true'`. When the env var is absent or any value other than the literal string `'true'`, the parsed value MUST be `false`.

#### Scenario: env var absent → false

- GIVEN `VRF_AUTO_FULFILL` is not set in the environment
- WHEN the worker starts and parses config
- THEN `config.autoTestnetVrfFulfill` is `false`

#### Scenario: env var set to 'true' → true

- GIVEN `VRF_AUTO_FULFILL=true` is set in the environment
- WHEN the worker starts and parses config
- THEN `config.autoTestnetVrfFulfill` is `true`

#### Scenario: env var set to 'false' → false

- GIVEN `VRF_AUTO_FULFILL=false` is set in the environment
- WHEN the worker starts and parses config
- THEN `config.autoTestnetVrfFulfill` is `false`

#### Scenario: env var set to arbitrary value → false

- GIVEN `VRF_AUTO_FULFILL=1` is set in the environment
- WHEN the worker starts and parses config
- THEN `config.autoTestnetVrfFulfill` is `false`

---

### Requirement: VRF lock AND-gates the new flag

The `createDuel` VRF lock gate at `creator.ts` line ~98 MUST require both `testnetVrfAddress` AND `autoTestnetVrfFulfill` to be truthy before entering the VRF lock block.

```
if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill) {
```

#### Scenario: both conditions true → VRF lock enters

- GIVEN `testnetVrfAddress` is set and `autoTestnetVrfFulfill` is `true`
- WHEN `createDuel` is called for a VRF game (non-skill)
- THEN the code enters the VRF lock block (acquires mutex)

#### Scenario: testnetVrfAddress set but autoTestnetVrfFulfill false → no lock

- GIVEN `testnetVrfAddress` is set and `autoTestnetVrfFulfill` is `false`
- WHEN `createDuel` is called for a VRF game
- THEN the VRF lock block is skipped; `createDuelInternal` proceeds without mutex

---

### Requirement: fulfillPendingVrf AND-gates the new flag

The `fulfillPendingVrf` call gate at `creator.ts` line ~178 MUST require all three conditions: `testnetVrfAddress` AND `autoTestnetVrfFulfill` AND NOT(skill game).

```
if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill && !isSkillGame(gameType)) {
```

#### Scenario: all conditions true → fulfillPending called

- GIVEN `testnetVrfAddress` is set, `autoTestnetVrfFulfill` is `true`, and the game is a VRF game (not skill)
- WHEN `createDuelInternal` completes the createDuel tx
- THEN `fulfillPendingVrf` is called after waiting for receipt and block propagation

#### Scenario: autoTestnetVrfFulfill false → no fulfillPending

- GIVEN `testnetVrfAddress` is set but `autoTestnetVrfFulfill` is `false`
- WHEN `createDuelInternal` completes the createDuel tx
- THEN `fulfillPendingVrf` is NOT called

#### Scenario: skill game → no fulfillPending regardless of flag

- GIVEN `autoTestnetVrfFulfill` is `true` and `testnetVrfAddress` is set
- WHEN `createDuel` is called for a skill game (CHESS)
- THEN the fulfillPending block is skipped

---

### Requirement: Test helper default

The `makeCfg()` helper in `creator-test-helpers.ts` MUST include `autoTestnetVrfFulfill: false` in its default config spread.

#### Scenario: makeCfg without override → false

- GIVEN `makeCfg()` is called with no overrides
- THEN `cfg.autoTestnetVrfFulfill` is `false`

---

### Requirement: Existing test compatibility

All existing test files that set `testnetVrfAddress` MUST set `autoTestnetVrfFulfill: true` to preserve current test behavior.

#### Scenario: creator.test.ts test 3 (testnet mode)

- GIVEN test 3 in `creator.test.ts` sets `testnetVrfAddress`
- WHEN the test creates a duel
- THEN the test MUST also set `autoTestnetVrfFulfill: true` to maintain the expected 2-call behavior (createDuel + fulfillPending)

#### Scenario: creator-advanced.test.ts test 15 (VRF lock serialization)

- GIVEN test 15 in `creator-advanced.test.ts` sets `testnetVrfAddress`
- WHEN the test creates two concurrent duels
- THEN the test MUST also set `autoTestnetVrfFulfill: true` to maintain the expected serialization behavior

#### Scenario: creator-vrf-lock.test.ts G7.1–G7.5

- GIVEN all G7 tests in `creator-vrf-lock.test.ts` set `testnetVrfAddress`
- WHEN they create duels
- THEN they MUST also set `autoTestnetVrfFulfill: true` to maintain expected behavior

---

### Requirement: G8 test contract — fail-closed by default

The new test file `creator-vrf-auto-fulfill.test.ts` defines the desired contract: when `autoTestnetVrfFulfill` is `false`, no `fulfillPending` calls occur regardless of `testnetVrfAddress` being set.

#### Scenario: G8.1 — testnetVrf set, autoFulfill false → zero fulfillPending

- GIVEN `testnetVrfAddress` is set and `autoTestnetVrfFulfill` is `false`
- WHEN a VRF duel is created
- THEN exactly 1 `writeContract` call occurs (createDuel only); zero `fulfillPending` calls

#### Scenario: G8.2 — both set → fulfillPending targets testnet address

- GIVEN `testnetVrfAddress` and `autoTestnetVrfFulfill` are both set
- WHEN a VRF duel is created
- THEN `simulateContract` for `fulfillPending` targets `testnetVrfAddress`

#### Scenario: G8.3 — skill game never activates VRF

- GIVEN `autoTestnetVrfFulfill` is `true` and `testnetVrfAddress` is set
- WHEN a skill game (CHESS, gameType=3) is created
- THEN exactly 1 `writeContract` call; no VRF behavior

#### Scenario: G8.4 — VRF lock serializes when autoFulfill true

- GIVEN `autoTestnetVrfFulfill` is `true` and `testnetVrfAddress` is set
- WHEN two duels are created concurrently
- THEN duel1's createDuel + fulfillPending complete before duel2's createDuel begins

#### Scenario: G8.5 — sequential duels with autoFulfill false → no serialization

- GIVEN `autoTestnetVrfFulfill` is `false`
- WHEN two duels are created sequentially
- THEN exactly 2 `writeContract` calls total (no fulfillPending ever)

---

## REMOVED Requirements

### Requirement: Implicit VRF activation by testnetVrfAddress alone

(Reason: The single-condition gate `if (this.cfg.testnetVrfAddress)` is insufficiently explicit and causes production breakage when the coordinator address is set. It is replaced by the two-condition AND-gate at both sites.)

(Migration: All callers and test fixtures that previously activated VRF behavior by setting `testnetVrfAddress` alone MUST now also set `autoTestnetVrfFulfill: true`.)