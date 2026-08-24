# Archive Report: Fail-closed VRF auto-fulfill (duel-vrf-fail-closed)

> **Change slug**: `duel-vrf-fail-closed`
> **Archive date**: 2026-08-23
> **Final state**: COMPLETE — code change applied, all 159 tests pass
> **Artifact store**: both (openspec + engram)
> **Delivery**: single PR (~30 changed lines)

---

## 1. Status

**COMPLETE**

All 8 tasks (T1–T8) applied and verified. The production-defect fix is closed.

| Task | File | Verdict |
|------|------|---------|
| T1 | `env-validator.ts` | ✅ Applied |
| T2 | `creator.ts:98` (VRF lock) | ✅ Applied |
| T3 | `creator.ts:178` (fulfillPending) | ✅ Applied |
| T4 | `creator-test-helpers.ts` | ✅ Applied |
| T5 | `creator.test.ts:128` | ✅ Applied |
| T6 | `creator-advanced.test.ts:85` | ✅ Applied |
| T7 | `creator-vrf-lock.test.ts:42` | ✅ Applied |
| T8 | Verification batch | ✅ PASS |

---

## 2. Executive Summary

**Problem**: `apps/worker/src/duels/creator.ts` gated VRF serialization (line 98) and auto-fulfill (line 178) behind a single truthiness check on `testnetVrfAddress`. In production, where the coordinator address is configured but `fulfillPending()` does not exist (mainnet VRF is synchronous), this caused **duplicate VRF requests, nonce collisions, and silent duel hangs**.

**Fix**: Added an explicit `autoTestnetVrfFulfill: boolean` flag (default `false`) to Config, AND-gating it alongside `testnetVrfAddress` at both gate sites. Production stays safe by default; testnet activates only when explicitly opted-in via Railway env var `VRF_AUTO_FULFILL=true`.

**Impact**: 6 files modified, ~30 changed lines, zero new dependencies, zero new files.

---

## 3. Full Summary

### 3.1 Intent

Fail-closed by default: the VRF lock and fulfillPending code paths now require **both** `testnetVrfAddress` AND `autoTestnetVrfFulfill` to be truthy. This prevents production breakage when the coordinator address is set without the operator intending to auto-fulfill.

### 3.2 File-by-file changes

| # | File | Lines changed | Description |
|---|------|---------------|-------------|
| 1 | `apps/worker/src/config/env-validator.ts` | +5 (JSDoc + field) | Added `autoTestnetVrfFulfill` field using `optional('VRF_AUTO_FULFILL', 'false') === 'true'` pattern |
| 2 | `apps/worker/src/duels/creator.ts:98` | 1 edit | VRF lock: `if (this.cfg.testnetVrfAddress)` → `if (this.cfg.testnetVrfAddress && this.cfg.autoTestnetVrfFulfill)` |
| 3 | `apps/worker/src/duels/creator.ts:178` | 1 edit | fulfillPending: added `&& this.cfg.autoTestnetVrfFulfill` to existing condition |
| 4 | `apps/worker/src/duels/creator-test-helpers.ts` | +1 line | Added `autoTestnetVrfFulfill: false` to `makeCfg()` default spread |
| 5 | `apps/worker/src/duels/creator.test.ts` | 1 edit | Test 3 (testnet mode): added `autoTestnetVrfFulfill: true` to makeCfg overrides |
| 6 | `apps/worker/src/duels/creator-advanced.test.ts` | 1 edit | Test 15 (VRF serialization): added `autoTestnetVrfFulfill: true` |
| 7 | `apps/worker/src/duels/creator-vrf-lock.test.ts` | +1 line | `createMockConfig`: added `autoTestnetVrfFulfill: testnetVrf` so both flags track together |

### 3.3 Test results

| Test suite | Files | Tests | Verdict |
|------------|-------|-------|---------|
| `creator-vrf-auto-fulfill.test.ts` (new) | 1 | 5/5 | ✅ RED → GREEN |
| `src/duels/` + `src/config/` (regression) | 18 | 159/159 | ✅ Zero regressions |
| TypeScript compilation | — | 0 errors | ✅ Clean |

### 3.4 Spec compliance

All 14 scenarios across 8 spec requirements verified PASS:
- 4 env-var coercion scenarios (absent, 'true', 'false', arbitrary value)
- 2 VRF lock scenarios (both true, autoFulfill false)
- 3 fulfillPending scenarios (all true, autoFulfill false, skill game)
- 1 test helper default scenario
- 3 existing test compatibility scenarios
- 5 new G8 test contract scenarios

---

## 4. Decision Log

| Decision | Rationale |
|----------|-----------|
| **Explicit opt-in flag (Plan A)** over auto-detect, RPC introspection, or always-call+catch | Zero runtime overhead, fail-closed by default, explicit intent. Alternatives introduced latency, fragility, or new failure surfaces (proposal §4). |
| **`optional('VRF_AUTO_FULFILL', 'false') === 'true'`** coercion pattern | Literal string comparison — only exact `'true'` enables. Rejects `'1'`, `'false'`, empty string, etc. Matches existing `siweVerboseAuthLog` pattern (design §3.1). |
| **Default `false` in makeCfg()** even with `Partial<Config>` spread | Explicit default is safer for test clarity, even though spread produces `undefined` (falsy). |
| **`autoTestnetVrfFulfill: testnetVrf` in createMockConfig** rather than separate override | Both flags must always track together — G7.1–G7.4 use `testnetVrf=true`, G7.5 uses `testnetVrf=false`. Single parameter keeps them in sync. |

---

## 5. Final State

- **Code change**: COMPLETE — all 7 source edits applied, all 159 tests pass.
- **Artifacts**: Written to `openspec/changes/duel-vrf-fail-closed/` (proposal, spec, design, tasks, verify, archive-report).
- **Production safety**: Production is safe by default. No behavioral change until `VRF_AUTO_FULFILL=true` is explicitly set.
- **Rollback**: Remove `VRF_AUTO_FULFILL` env var from Railway + deploy previous commit. No schema or state impact.

---

## 6. Post-Archive Pending Items

The following scope items from the original fix plan were listed as **NOT included** in this SDD archive (separate post-archive delivery by direct non-SDD work). **Both have since been completed** (2026-08-24):

| # | Item | Status | Notes |
|---|------|--------|-------|
| A | Railway prod env var mutations: `TESTNET_VRF_ADDRESS=''` + `VRF_AUTO_FULFILL=false` + `BOT_ENABLED=false` | **DONE** | Applied via Railway (production env, service worker@3bd14ea8). Verified via `railway_list_variables`. |
| B | `.env.example` prod/dev docs table update | **DONE** | Documentation describing the fail-closed `VRF_AUTO_FULFILL_QA` flag and prod vs dev behavior. Note: the flag was later renamed `VRF_AUTO_FULFILL` → `VRF_AUTO_FULFILL_QA` (PR #1063) to clarify that it is QA/local-only, since canonical Saigon/mainnet coordinators have no `fulfillPending()`. |

These were handled by direct (non-SDD) work after this archive was written.

---

## 7. Risks

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Testnet operator forgets `VRF_AUTO_FULFILL=true` | Low | Testnet VRF not auto-fulfilled → duels hang awaiting manual fulfillment | G7 tests explicitly set the flag; testnet CI catches regressions |
| Post-archive Railway mutation fails or is delayed | Low | Code is safe by default, but testnet may remain non-functional | Post-archive direct work handles env var mutation |
| .env.example not updated | Low | Operators may not discover new env var | Post-archive direct work adds documentation |

---

## 8. Skill Resolution

| Triggered skill | Rationale |
|-----------------|-----------|
| `saga-orchestration` | VRF createDuel+fulfillPending is a saga; the AND-gate fix affects this flow |
| `concurrency-patterns` | VRF lock serialization is a per-player mutex pattern |
| `data-validation-patterns` | `optional()` from Zod used in env-validator for boolean coercion |
| `testing-patterns` | Test fixtures updated; Vitest 4.1+ `--pool=forks` verified |
| `resilience-patterns` | Fail-closed is a resilience pattern — prevents production nonce collisions |
| `deployment-strategies` | Railway env var deploy noted but no full deployment strategy needed |
| `money-decimal-handling` | Not directly touched |

---

## 9. Artifacts

| Artifact | Path |
|----------|------|
| Proposal | `openspec/changes/duel-vrf-fail-closed/proposal.md` |
| Spec | `openspec/changes/duel-vrf-fail-closed/specs/vrf-fail-closed/spec.md` |
| Design | `openspec/changes/duel-vrf-fail-closed/design/design.md` |
| Tasks | `openspec/changes/duel-vrf-fail-closed/tasks/tasks.md` |
| Apply progress | `openspec/changes/duel-vrf-fail-closed/artifacts/apply-progress.md` |
| Verify report | `openspec/changes/duel-vrf-fail-closed/verify/verify-report.md` |
| **Archive report** | `openspec/changes/duel-vrf-fail-closed/archive-report/` (this directory) |