# Proposal: Fail-closed VRF auto-fulfill (duel-vrf-fail-closed)

> **Status**: proposed
> **Date**: 2026-08-23
> **Artifact store**: both (openspec + engram)
> **Exploration source**: Engram observation `sdd/duel-vrf-fail-closed/explore`
> **Next phases**: `sdd-spec` → `sdd-apply` → `sdd-verify`
> **Delivery**: single PR, ~400-line budget (implementation ~30 changed lines incl. tests)

---

## 1. Intent

`apps/worker/src/duels/creator.ts` gates VRF serialization (`createDuel` VRF lock at line 98) and auto-fulfill (`fulfillPendingVrf` at line 178) behind a single truthiness check:

```ts
if (this.cfg.testnetVrfAddress) { ... }
```

This means **any environment where `TESTNET_VRF_ADDRESS` is set** — testnet or production — activates the VRF lock + fulfillPending path. In production, where the coordinator address is configured but the `fulfillPending()` method does not exist (mainnet VRF behaves synchronously), this causes **duplicate VRF requests, nonce collisions, and silent duel hangs**.

The fix is **fail-closed by default**: add an explicit `autoTestnetVrfFulfill` boolean flag to `Config` (default `false`), and AND-gate it alongside `testnetVrfAddress` at both gate sites. Production stays safe by default; testnet activates only when explicitly opted-in via Railway env var `VRF_AUTO_FULFILL=true`.

---

## 2. Scope

### In scope

- Add `autoTestnetVrfFulfill: boolean` field to `Config` type (default `false`).
- AND-gate `&& this.cfg.autoTestnetVrfFulfill` at both `creator.ts:98` and `creator.ts:178`.
- Wire `VRF_AUTO_FULFILL` env var in `env-validator.ts` with `optional('VRF_AUTO_FULFILL', 'false') === 'true'`.
- Update `makeCfg()` in test helpers with `autoTestnetVrfFulfill: false` default.
- Add `autoTestnetVrfFulfill: true` to the 3 existing test files that set `testnetVrfAddress` and depend on VRF behavior.
- Add one new test file (`creator-vrf-auto-fulfill.test.ts`) already present in RED state that validates the desired contract.
- Railway deployment documentation for new env var.

### Out of scope

- Any change to VRF gas pricing logic, nonce queue, or coordinator ABI.
- Production VRF behavior changes — the fix is explicitly **production-safe by default**.
- Refactoring the VRF lock mechanism itself (mutex semantics, serialization).
- New game types or on-chain contract changes.

---

## 3. Non-goals

- **Auto-detect VRF behavior**: We do NOT attempt to introspect the coordinator at runtime to decide whether fulfillPending exists. That would require RPC calls, ABI fetching, and a `try/call` pattern — introducing latency and new failure modes into the duel creation hot path.
- **Always-call + catch**: Catching revert from fulfillPending is not viable because the revert happens in a separate transaction context, not within the createDuel call.
- **ChainId heuristic**: Relying on `chainId !== 2020` is fragile — a future chain migration or misconfigured chainId would re-trigger the bug. The explicit flag is the only robust solution.

---

## 4. Approach

### Recommended: explicit opt-in flag (Plan A)

Add `autoTestnetVrfFulfill: boolean` to Config, default `false`. AND-gate at both sites:

```ts
// Line 98 — VRF lock
if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill) {

// Line 178 — fulfillPending
if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill && !isSkillGame(gameType)) {
```

Env var: `VRF_AUTO_FULFILL` → `optional('VRF_AUTO_FULFILL', 'false') === 'true'`.

### Why not the alternatives?

| Approach | Pros | Cons |
|----------|------|------|
| **A. Explicit flag** (recommended) | Zero runtime overhead, fail-closed by default, explicit intent, easy to toggle per environment | Requires one env var deploy |
| **B. Auto-detect via chainId** | No new config field | Fragile — chainId migration breaks it; not a reliable indicator of coordinator behavior |
| **C. RPC introspection of coordinator ABI** | Technically accurate | Adds latency to duel creation path; new failure surface (RPC timeout, ABI not found); complexity in hot path |
| **D. Always-call + catch** | No config change | fulfillPending is a separate tx — no catch possible; would add a useless tx call in production |

---

## 5. Impact / Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `apps/worker/src/duels/creator.ts:98` | Modified | AND-gate VRF lock condition |
| `apps/worker/src/duels/creator.ts:178` | Modified | AND-gate fulfillPending condition |
| `apps/worker/src/config/env-validator.ts:205` | Modified | Add `autoTestnetVrfFulfill` field |
| `apps/worker/src/duels/creator-test-helpers.ts:29` | Modified | Add default `autoTestnetVrfFulfill: false` to `makeCfg` |
| `apps/worker/src/duels/creator.test.ts:128` | Modified | Add `autoTestnetVrfFulfill: true` |
| `apps/worker/src/duels/creator-advanced.test.ts:85` | Modified | Add `autoTestnetVrfFulfill: true` |
| `apps/worker/src/duels/creator-vrf-lock.test.ts:37-44` | Modified | Add `autoTestnetVrfFulfill: true` |
| `apps/worker/src/duels/creator-vrf-auto-fulfill.test.ts` | Existing | New test file (already written in RED state) |

---

## 6. Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Test breakage: 3 existing tests lose VRF behavior when default changes to `false` | High (certain without fix) | Explicit `autoTestnetVrfFulfill: true` in those 3 test files |
| Production env var not set after deploy | Low | Default is `false` — production is already safe; no behavioral change |
| Testnet operator forgets to set `VRF_AUTO_FULFILL=true` | Low | Testnet tests explicitly set the flag; documentation in Railway |
| Config type mismatch (new field not in test helper defaults) | Low | `makeCfg` spread pattern means unknown overrides are accepted; explicit default added |

---

## 7. Rollback Plan

This change is a single env var add with two boolean AND-gates. Rollback is:

1. Remove `VRF_AUTO_FULFILL` from Railway env (reverts to previous behavior — VRF activates whenever `testnetVrfAddress` is set).
2. Deploy the previous commit.

No data migration, no schema change, no state impact.

---

## 8. Acceptance Criteria

- [ ] `creator.ts:98` AND-gates `testnetVrfAddress && autoTestnetVrfFulfill` for VRF lock
- [ ] `creator.ts:178` AND-gates `testnetVrfAddress && autoTestnetVrfFulfill && !isSkillGame` for fulfillPending
- [ ] `autoTestnetVrfFulfill` defaults to `false` in Config (env-validator + makeCfg)
- [ ] `VRF_AUTO_FULFILL` env var wired in env-validator with `optional('VRF_AUTO_FULFILL', 'false') === 'true'`
- [ ] All 3 existing test files with `testnetVrfAddress` set have `autoTestnetVrfFulfill: true` added
- [ ] `creator-vrf-auto-fulfill.test.ts` tests pass (RED → GREEN transition)
- [ ] `pnpm test -- apps/worker/src/duels/` passes with zero failures
- [ ] No new dependencies added

---

## 9. Delivery Notes

- **Single PR**: All changes (env, creator, tests) fit in one PR.
- **Line budget**: ~30 changed lines total (2 in creator.ts, 1 in env-validator, 1 in test-helpers, 3 × 1 line in test files, plus the existing test file). Well under the 400-line review budget.
- **No new files needed**: `creator-vrf-auto-fulfill.test.ts` already exists in RED state.
- **Railway deployment**: Add `VRF_AUTO_FULFILL` variable set to `true` only on the testnet environment.