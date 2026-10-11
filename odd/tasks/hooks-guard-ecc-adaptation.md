# Feature: Hooks-Guard ECC Adaptation

## Goal
Port three enforcement patterns from ECC's Claude Code hooks into our Pi extension layer (`.pi/extensions/hooks-guard.ts`), reimplemented against our extension API with zero ECC dependencies, following ADR-0020's port-the-pattern-not-the-code principle.

## Guards to implement (all fail-closed, consistent with existing guards)
1. **config-guard** (from ECC `config-protection.js`): block `write`/`edit` on linter/formatter/commitlint config files (eslint, prettier, stylelint, commitlint, oxlint variants). Agents must not modify lint configs to make checks pass.
2. **no-verify-guard** (from ECC `block-no-verify.js`): block `bash` git commands that bypass git hooks — `--no-verify`, `--no-verify=` variants, and `-c core.hooksPath=` overrides.
3. **evidence-gate** (minimal port of ECC `gateguard-fact-force` pattern, destructive-bash subset): block destructive bash commands (`rm -rf`, `git reset --hard`, `git checkout -- .`, `git clean -f`, `git restore .`, etc.) unless the session shows recent prior reads touching the affected targets; fail-closed when the gate itself errors.

## Non-goals
- No port of gateguard's Edit/Write fact gates (1.960 lines + pip `gateguard-ai` dependency + session state dir) — ODD + RDD review cover that surface at process level.
- No ECC code copied; patterns reimplemented against our extension API.

## Tasks
- [x] T1 — Explore hooks-guard extension structure and test conventions (index.ts, hooks-guard.test.ts, lockfile-rules.ts)
- [x] T2 — RED: failing tests for config-guard, no-verify-guard, evidence-gate (new `ecc-adapted-rules.test.ts`, 17 tests)
- [x] T3 — GREEN: implement the three guards (new `ecc-adapted-rules.ts`, 213 lines pure rules; wiring in `index.ts` with session read tracking)
- [x] T4 — Full suite 182/183 green (1 pre-existing failure in scripts/hooks/hooks.test.mjs `pre-push.sh` test, verified identical on main — unrelated debt) + `tsc --noEmit` clean
- [x] T5 — Update docs/HOOKS-INVENTORY.md (Layer 1 table + design notes incl. honest layer-2 overlap analysis)
- [x] T6 — Close: commits, native review, report

## Evidence
- Branch: feat/hooks-guard-ecc-adaptation
- Commits:
  - `4f8f0d37` feat(pi): add ECC-adapted guards to hooks-guard
- Native review: lineage `review-12d6c148cf33aeaf` — approved, authority burned (`gentle-ai.review-acknowledged/v1`, store revision `sha256:fc886bdb…`). 4 advisory findings (3 WARNING + 1 SUGGESTION) on the heuristic parsing zones (ecc-adapted-rules.ts:58-80,121-140,190-200; index.ts:337-345) — known documented limitations, non-blocking.
- Pre-existing debt: scripts/hooks/hooks.test.mjs test 35 (pre-push.sh LOCAL_REF binding) fails on main — unrelated, register separately.
- Design decision during implementation: bidirectional contiguous-segment path coverage (read of ancestor dir covers deeper targets; absolute Windows reads cover relative targets). Wiring placed in index.ts closure (session reads, cap 100); pure rules stay dependency-free.
- Upstream pattern sources: Y:\ecc-upstream scripts/hooks/{config-protection,block-no-verify,gateguard-fact-force}.js (patterns only, MIT)
