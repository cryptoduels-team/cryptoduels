# Tasks: Fail-closed VRF auto-fulfill (duel-vrf-fail-closed)

> **Change**: `duel-vrf-fail-closed`
> **Date**: 2026-08-23
> **Delivery strategy**: single PR
> **Chain strategy**: n/a (no on-chain change)
> **Review budget**: 400 lines | **Estimated changed lines**: ~30
> **Chained PRs recommended**: No

---

## Execution order (dependency graph)

```
T1 ──▶ T2 ──▶ T3 ──▶ T4 ──▶ T5 ──▶ T6 ──▶ T7
```

All tasks are ordered sequentially because each depends on the Config type being extended before its callers are updated. T6 and T7 are independent after the source edits, so an apply agent could run them in parallel — but for clarity and to minimize review context, they are listed sequentially.

---

## T1 — Add `autoTestnetVrfFulfill` to env-validator.ts

**Files**: `apps/worker/src/config/env-validator.ts`

**Exact change**:
- Location: Line 208, immediately after the `testnetVrfAddress` IIFE closing `)(),`.
- Pattern to match:
  ```
      return raw === '' ? ('' as const) : validateAddress(raw, 'TESTNET_VRF_ADDRESS');
    })(),
  ```
- Insert after the closing:
  ```ts
    /**
     * Opt-in flag to activate testnet VRF auto-fulfill (fulfillPending).
     * Defaults to false — production-safe. Set VRF_AUTO_FULFILL=true on
     * testnet environments to enable.
     */
    autoTestnetVrfFulfill: optional('VRF_AUTO_FULFILL', 'false') === 'true',
  ```

**Acceptance criterion**: `pnpm tsc --noEmit` passes with no errors about missing `autoTestnetVrfFulfill` on `Config`.

---

## T2 — AND-gate `autoTestnetVrfFulfill` in creator.ts (VRF lock)

**Files**: `apps/worker/src/duels/creator.ts`

**Exact change**:
- Location: Line 98.
- Pattern to match:
  ```ts
      if (this.cfg.testnetVrfAddress) {
  ```
- Replace with:
  ```ts
      if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill) {
  ```

**Acceptance criterion**: No TypeScript errors. The VRF lock now only activates when both `testnetVrfAddress` is truthy AND `autoTestnetVrfFulfill` is `true`.

---

## T3 — AND-gate `autoTestnetVrfFulfill` in creator.ts (fulfillPending)

**Files**: `apps/worker/src/duels/creator.ts`

**Exact change**:
- Location: Line 178.
- Pattern to match:
  ```ts
      if (this.cfg.testnetVrfAddress && !isSkillGame(gameType)) {
  ```
- Replace with:
  ```ts
      if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill && !isSkillGame(gameType)) {
  ```

**Acceptance criterion**: No TypeScript errors. `fulfillPending` now only activates when all three conditions are met.

---

## T4 — Add default to `makeCfg()` in test helpers

**Files**: `apps/worker/src/duels/creator-test-helpers.ts`

**Exact change**:
- Location: Lines 29–37, the `makeCfg` function body.
- Pattern to match:
  ```ts
      testnetVrfAddress: '',
      chainId: 2020,
  ```
- Insert after `testnetVrfAddress: '',`:
  ```ts
      autoTestnetVrfFulfill: false,
  ```

**Acceptance criterion**: `makeCfg()` returns an object with `autoTestnetVrfFulfill: false` by default.

---

## T5 — Fix creator.test.ts test 3 (testnet mode)

**Files**: `apps/worker/src/duels/creator.test.ts`

**Exact change**:
- Location: Line 128.
- Pattern to match:
  ```ts
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
  ```
- Replace with:
  ```ts
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, autoTestnetVrfFulfill: true });
  ```

**Acceptance criterion**: Test 3 ("createDuel testnet mode") still asserts 2 `simulateContract` calls and 2 `writeContract` calls — it must PASS.

---

## T6 — Fix creator-advanced.test.ts test 15 (VRF lock serialization)

**Files**: `apps/worker/src/duels/creator-advanced.test.ts`

**Exact change**:
- Location: Line 85.
- Pattern to match:
  ```ts
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
  ```
- Replace with:
  ```ts
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, autoTestnetVrfFulfill: true });
  ```

**Acceptance criterion**: Test 15 ("VRF lock serialization") still passes — 4 writeContract calls in serialized order.

---

## T7 — Fix creator-vrf-lock.test.ts `createMockConfig`

**Files**: `apps/worker/src/duels/creator-vrf-lock.test.ts`

**Exact change**:
- Location: Lines 37–44, the `createMockConfig` factory.
- Pattern to match:
  ```ts
      testnetVrfAddress: testnetVrf ? TESTNET_VRF_ADDRESS : '',
      chainId: 202601,
  ```
- Insert after the `testnetVrfAddress` line:
  ```ts
      autoTestnetVrfFulfill: testnetVrf,
  ```

**Acceptance criterion**: G7.1–G7.4 (with `testnetVrf=true`) pass as before. G7.5 (with `testnetVrf=false`) still passes with no VRF behavior.

---

## T8 — Verification batch (RED → GREEN)

**Files**: No file edits. Run tests.

**Verification commands** (run from `apps/worker/`):

```bash
# Primary: new test file — must transition from RED to GREEN (5/5 pass)
pnpm vitest run --pool=forks src/duels/creator-vrf-auto-fulfill.test.ts

# Regression: existing test files must all pass
pnpm vitest run --pool=forks src/duels/creator.test.ts
pnpm vitest run --pool=forks src/duels/creator-advanced.test.ts
pnpm vitest run --pool=forks src/duels/creator-vrf-lock.test.ts
pnpm vitest run --pool=forks src/duels/creator-*.test.ts   # broad duels dir

# Config tests (env-validator has a new field)
pnpm vitest run --pool=forks src/config/
```

**Acceptance criterion**:
- `creator-vrf-auto-fulfill.test.ts`: all 5 sub-scenarios pass (G8.1–G8.5).
- `creator.test.ts`, `creator-advanced.test.ts`, `creator-vrf-lock.test.ts`: zero failures.
- `src/config/` tests: zero failures (env-validator's new field doesn't break config parsing).
- No new TypeScript errors from `pnpm tsc --noEmit`.

---

## Review Workload Forecast

| Metric | Value |
|--------|-------|
| Estimated changed lines | ~30 (2 in creator.ts, 1 in env-validator, 1 in test-helpers, 3 in test files, + existing test file) |
| New lines | ~5 (JSDoc comment + field in env-validator, 1 default in test-helpers) |
| Total new lines | ~5 |
| Files changed | 5 source files (0 new files — test file already exists in RED state) |
| Exceeds 400-line review budget? | **No** (~30 changed lines) |
| Chained PRs recommended? | **No** — single PR sufficient |
| Decision needed before apply? | **None** — spec and design are complete, all patterns confirmed against actual code |

### Delivery notes

- **Single PR**: All changes (env config, creator gates, test helper defaults, 3 test file fixes) fit in one PR.
- **No new dependencies**: Only `optional()` from env-validator is reused.
- **Railway deployment**: Add `VRF_AUTO_FULFILL` variable set to `true` only on testnet environments.
- **Rollback**: Remove env var + deploy previous commit. No schema or state impact.

---

## Skill resolution

| Triggered skill | Rationale |
|-----------------|-----------|
| `saga-orchestration` | VRF createDuel+fulfillPending is a saga; the AND-gate fix affects this flow. |
| `concurrency-patterns` | VRF lock serialization is a per-player mutex pattern. |
| `data-validation-patterns` | `optional()` from Zod used in env-validator for boolean coercion. |
| `testing-patterns` | Test fixtures must be updated; Vitest 4.1+ `--pool=forks` required. |
| `resilience-patterns` | Fail-closed is a resilience pattern — prevents production nonce collisions. |
| `money-decimal-handling` | Not directly touched (no fee/prize logic). |
| `deployment-strategies` | Railway env var deploy noted but no full deployment strategy needed. |

---

## Risks

| Risk | Mitigation |
|------|------------|
| T5–T7 test file patterns don't match exactly | Verify exact text with `grep` before applying; the design doc provides exact patterns |
| TypeScript type error if `as Config` spread in a test helper omits the new field | All test files either spread `...overrides` (T4, T5, T6) or use `as Config`/`as unknown as Config` casts — TypeScript will flag missing fields only where spread is used without the field |
| creator-vrf-auto-fulfill.test.ts still RED after apply | Post-apply verification batch will catch this immediately |