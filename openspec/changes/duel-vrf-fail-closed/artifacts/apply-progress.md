# Apply Progress: duel-vrf-fail-closed

## Status: SUCCESS

## Applied Tasks

| Task | File | Verdict | Evidence |
|------|------|---------|----------|
| T1 | `apps/worker/src/config/env-validator.ts` | ✅ Applied | New field `autoTestnetVrfFulfill` added after line 208, after `testnetVrfAddress` block. Uses `optional('VRF_AUTO_FULFILL', 'false') === 'true'`. |
| T2 | `apps/worker/src/duels/creator.ts:98` | ✅ Applied | VRF lock gate now AND-gates `this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill` |
| T3 | `apps/worker/src/duels/creator.ts:178` | ✅ Applied | fulfillPending gate now AND-gates `this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill && !isSkillGame(gameType)` |
| T4 | `apps/worker/src/duels/creator-test-helpers.ts:33` | ✅ Applied | `autoTestnetVrfFulfill: false` added to `makeCfg()` default spread |
| T5 | `apps/worker/src/duels/creator.test.ts:128` | ✅ Applied | Test 3 (testnet mode) now sets `autoTestnetVrfFulfill: true` |
| T6 | `apps/worker/src/duels/creator-advanced.test.ts:85` | ✅ Applied | Test 15 (VRF lock serialization) now sets `autoTestnetVrfFulfill: true` |
| T7 | `apps/worker/src/duels/creator-vrf-lock.test.ts:41` | ✅ Applied | `createMockConfig` now includes `autoTestnetVrfFulfill: testnetVrf` so both flags track together |
| T8 | Verification batch | ✅ PASS | See T8 results below |

## T8 Verification Results

### Primary: `creator-vrf-auto-fulfill.test.ts` (RED → GREEN)
```
Test Files  1 passed (1)
Tests  5 passed (5)
```
- G8.1: testnetVrf set, autoFulfill=false → zero fulfillPending ✅
- G8.2: both set → fulfillPending targets testnet address ✅
- G8.3: skill game → no VRF regardless of flags ✅
- G8.4: both set → serialization ✅
- G8.5: autoFulfill=false → no serialization, 2 createDuel calls ✅

### Regression: duels + config suite
```
Test Files  18 passed (18)
Tests  159 passed (159)
```
- creator.test.ts: all tests pass (including test 3 testnet mode) ✅
- creator-advanced.test.ts: all tests pass (including test 15 VRF serialization) ✅
- creator-vrf-lock.test.ts: G7.1–G7.5 all pass ✅
- creator-vrf-auto-fulfill.test.ts: 5/5 pass ✅
- src/config/ tests: zero failures ✅
- 0 type errors (vitest compilation passed)

## Changed Files (7 edits, ~30 changed lines)

1. `apps/worker/src/config/env-validator.ts` — +5 lines (JSDoc comment + config field)
2. `apps/worker/src/duels/creator.ts` — 2 edits (AND-gate at lines 98, 178)
3. `apps/worker/src/duels/creator-test-helpers.ts` — +1 line (default in makeCfg)
4. `apps/worker/src/duels/creator.test.ts` — 1 edit (test 3 fixture)
5. `apps/worker/src/duels/creator-advanced.test.ts` — 1 edit (test 15 fixture)
6. `apps/worker/src/duels/creator-vrf-lock.test.ts` — +1 line (createMockConfig)