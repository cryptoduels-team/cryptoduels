# Design: Fail-closed VRF auto-fulfill

> **Change**: `duel-vrf-fail-closed`
> **Date**: 2026-08-23
> **Budget**: ~30 changed lines, single PR
> **Source**: exploration (Engram), proposal `openspec/changes/duel-vrf-fail-closed/proposal.md`, spec `openspec/changes/duel-vrf-fail-closed/specs/vrf-fail-closed/spec.md`

---

## 1. Problem

`creator.ts` gates VRF serialization and auto-fulfill behind a **single truthiness check** on `this.cfg.testnetVrfAddress`:

- Line 98 (VRF lock acquire): `if (this.cfg.testnetVrfAddress)`
- Line 178 (fulfillPending call): `if (this.cfg.testnetVrfAddress && !isSkillGame(gameType))`

When `TESTNET_VRF_ADDRESS` is set in production, this activates a code path that calls `fulfillPending()` on the Ronin coordinator — which **does not support it**. Result: duplicate VRF requests, nonce collisions, silent duel hangs.

## 2. Solution

Add an explicit opt-in boolean `autoTestnetVrfFulfill` (default `false`) to the Config type. AND-gate it alongside `testnetVrfAddress` at both gate sites. Production stays safe by default; testnet activates only when explicitly opted-in.

```
Before:  if (this.cfg.testnetVrfAddress) {
After:   if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill) {
```

## 3. File-by-file change plan

### 3.1 `apps/worker/src/config/env-validator.ts` — Add config field

**Location**: Line 208 — immediately after the `testnetVrfAddress` IIFE closing `)(),`.

**Change**: Add one field after line 208:

```ts
  /**
   * Opt-in flag to activate testnet VRF auto-fulfill (fulfillPending).
   * Defaults to false — production-safe. Set VRF_AUTO_FULFILL=true on
   * testnet environments to enable.
   */
  autoTestnetVrfFulfill: optional('VRF_AUTO_FULFILL', 'false') === 'true',
```

**Pattern to match** (exact text):
```
    return raw === '' ? ('' as const) : validateAddress(raw, 'TESTNET_VRF_ADDRESS');
  })(),
```

This is an immediately-invoked pattern matching the existing `siweVerboseAuthLog` field at line 139, which also uses `optional('...') === 'true'`.

### 3.2 `apps/worker/src/duels/creator.ts` — Two AND-gate edits

#### Edit A: VRF lock gate (line 98)

**Pattern to match** (exact text on line 98):
```
    if (this.cfg.testnetVrfAddress) {
```

**Replace with**:
```
    if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill) {
```

#### Edit B: fulfillPending gate (line 178)

**Pattern to match** (exact text on line 178):
```
    if (this.cfg.testnetVrfAddress && !isSkillGame(gameType)) {
```

**Replace with**:
```
    if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill && !isSkillGame(gameType)) {
```

### 3.3 `apps/worker/src/duels/creator-test-helpers.ts` — Add default to makeCfg

**Location**: Lines 29–37 — the `makeCfg` function body.

**Pattern to match** (exact text):
```
export function makeCfg(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: '',
    chainId: 2020,
    roninRpcUrl: 'https://rpc.example.com',
    ...overrides,
  } as Config;
}
```

**Add line** after `testnetVrfAddress: '',` and before `chainId: 2020,`:

```ts
    autoTestnetVrfFulfill: false,
```

This makes the default explicit — even though `Partial<Config>` spread would produce `undefined` (falsy), explicit is safer for test clarity.

### 3.4 `apps/worker/src/duels/creator.test.ts` — Fix test 3 (line 128)

**Location**: Line 128 — the `makeCfg` call in test 3 ("createDuel testnet mode").

**Pattern to match** (exact text):
```
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
```

**Replace with**:
```
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, autoTestnetVrfFulfill: true });
```

Without this, test 3's `testnetVrfAddress` would no longer activate the VRF path, and the test's assertions (2 `writeContract` calls, 2 `simulateContract` calls) would fail.

### 3.5 `apps/worker/src/duels/creator-advanced.test.ts` — Fix test 15 (line 85)

**Location**: Line 85 — the `makeCfg` call in test 15 ("VRF lock serialization").

**Pattern to match** (exact text):
```
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
```

**Replace with**:
```
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, autoTestnetVrfFulfill: true });
```

Without this, test 15's concurrency assertions would break — without the VRF path active, only 2 `writeContract` calls would occur (no fulfillPending), and the serialization order check would fail.

### 3.6 `apps/worker/src/duels/creator-vrf-lock.test.ts` — Fix createMockConfig (line 37-44)

**Location**: Lines 37–44 — the `createMockConfig` factory.

**Pattern to match** (exact text):
```
function createMockConfig(testnetVrf = true): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: testnetVrf ? TESTNET_VRF_ADDRESS : '',
    chainId: 202601,
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
  } as Config;
}
```

**Add line** after `testnetVrfAddress: testnetVrf ? TESTNET_VRF_ADDRESS : '',`:

```ts
    autoTestnetVrfFulfill: testnetVrf,
```

This makes `autoTestnetVrfFulfill` follow the same `testnetVrf` parameter as `testnetVrfAddress` in this test file — G7.1–G7.4 use `testnetVrf=true` (default), so they get both flags true. G7.5 passes `testnetVrf: false`, so both flags are false — correct behavior.

### 3.7 `apps/worker/src/duels/creator-vrf-auto-fulfill.test.ts` — No changes needed (already written)

This file already exists in RED state and uses `as unknown as Config` with the new field in its local `makeCfg` function (line 50: `autoTestnetVrfFulfill: flags.autoFulfill ?? false`). Once the production code adds the field to Config, the `as unknown as Config` casts become unnecessary but harmless. The tests themselves need no modification — they already encode the desired contract.

## 4. Test strategy

### 4.1 Test files affected

| File | Change | Reason |
|------|--------|--------|
| `creator.test.ts` | Add `autoTestnetVrfFulfill: true` to test 3 | Preserves existing testnet mode behavior |
| `creator-advanced.test.ts` | Add `autoTestnetVrfFulfill: true` to test 15 | Preserves VRF lock serialization test |
| `creator-vrf-lock.test.ts` | Add `autoTestnetVrfFulfill` to `createMockConfig` | All G7 tests share one config factory |
| `creator-vrf-auto-fulfill.test.ts` | None (already has local makeCfg with new field) | Already encodes desired contract |

### 4.2 Verification commands

Run from `apps/worker/`:

```bash
pnpm test -- src/duels/creator.test.ts           # test 3 must still pass
pnpm test -- src/duels/creator-advanced.test.ts  # test 15 must still pass
pnpm test -- src/duels/creator-vrf-lock.test.ts  # G7.1–G7.5 must all pass
pnpm test -- src/duels/creator-vrf-auto-fulfill.test.ts  # RED → GREEN transition
```

Then the full suite:

```bash
pnpm test:run -- src/duels/creator*.test.ts
```

**Expected outcome**: All existing tests pass (the 3 edited files preserve behavior via explicit `true`), and the new `creator-vrf-auto-fulfill.test.ts` transitions from RED to GREEN (all 5 sub-scenarios pass).

### 4.3 What each test validates post-change

| Test | Validates |
|------|-----------|
| creator.test.ts #3 | testnetVrfAddress + autoTestnetVrfFulfill=true → fulfillPending called (2 calls) |
| creator-advanced.test.ts #15 | Both flags true → VRF lock serializes concurrent duels |
| creator-vrf-lock.test.ts G7.1 | Both flags true → serialization works |
| creator-vrf-lock.test.ts G7.2 | Sequential duels with both flags → correct order |
| creator-vrf-lock.test.ts G7.5 | Both flags false → no serialization, only 2 writeContract calls |
| creator-vrf-auto-fulfill.test.ts G8.1 | testnetVrfAddress set, autoTestnetVrfFulfill=false → zero fulfillPending (1 call only) |
| creator-vrf-auto-fulfill.test.ts G8.2 | Both set → fulfillPending targets testnet address |
| creator-vrf-auto-fulfill.test.ts G8.3 | Skill game → no VRF regardless of flags |
| creator-vrf-auto-fulfill.test.ts G8.4 | Both set → serialization |
| creator-vrf-auto-fulfill.test.ts G8.5 | autoFulfill=false → no serialization, 2 createDuel calls |

## 5. Risks

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Test breakage: 3 existing tests lose VRF behavior when Config defaults to `false` | **High** (certain without fix) | 3 test failures | Explicit `autoTestnetVrfFulfill: true` in those 3 test fixtures |
| Production env var not set after deploy | **Low** | No behavioral change (default `false` = production already safe) | Document in Railway deploy notes |
| Testnet operator forgets `VRF_AUTO_FULFILL=true` | **Low** | Testnet VRF not auto-fulfilled → duels hang awaiting manual fulfillment | G7 tests explicitly set the flag; testnet CI catches regressions |
| TypeScript type error: `autoTestnetVrfFulfill` not on Config | **Medium** | Build fails immediately — caught at compile time | The `as Config` spread in test helpers would need the field; TypeScript error surfaces before runtime |
| `creator-vrf-auto-fulfill.test.ts` still RED after implementation | **Low** | New test file's `as unknown as Config` casts mask type errors | Post-implementation, the `as unknown as Config` becomes unnecessary; verify with `pnpm test:run -- creator-vrf-auto-fulfill` |

## 6. Rollback

This change is a single env var add with two boolean AND-gates:

1. Remove `VRF_AUTO_FULFILL` from Railway env (reverts to previous behavior — VRF activates whenever `testnetVrfAddress` is set).
2. Deploy previous commit.

No data migration, no schema change, no state impact. The Config type change is backward-compatible (new required field, but all callers supply it).

## 7. Implementation effort

- **Lines of code changed**: ~8 (2 in creator.ts, 1 in env-validator, 1 in test-helpers, 3 in test files)
- **New lines of code**: ~4 (JSDoc comment + field in env-validator, 1 default in test-helpers)
- **Total new lines**: ~12
- **Files changed**: 5 source files + 0 new files (test file already exists)
- **Estimated line budget**: Well under 400-line review budget (~30 changed lines including test updates)

## 8. Acceptance criteria

- [ ] `creator.ts:98` AND-gates `testnetVrfAddress && autoTestnetVrfFulfill` for VRF lock
- [ ] `creator.ts:178` AND-gates `testnetVrfAddress && autoTestnetVrfFulfill && !isSkillGame` for fulfillPending
- [ ] `autoTestnetVrfFulfill` defaults to `false` in Config (env-validator + makeCfg)
- [ ] `VRF_AUTO_FULFILL` env var wired in env-validator with `optional('VRF_AUTO_FULFILL', 'false') === 'true'`
- [ ] All 3 existing test files with `testnetVrfAddress` set have `autoTestnetVrfFulfill: true` added
- [ ] `creator-vrf-auto-fulfill.test.ts` tests pass (RED → GREEN transition)
- [ ] `pnpm test:run -- src/duels/creator*.test.ts` passes with zero failures
- [ ] No new dependencies added