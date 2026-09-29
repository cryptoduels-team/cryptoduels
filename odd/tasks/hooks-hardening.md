# Feature: hooks-hardening

Audit remediation for the CryptoDuels hook system (layers 1 / 2 / 2b / 3 + CI), approved by the
director on 2026-09-29 as phases 0, 1, 2 and 4 of the hooks audit proposal.

## Objective

Close the four defects found in the audit, add the missing local quality gates, collapse the
redundant secret-scanning configuration into one file per tool, remove dead hook code, and document
the fail-open / fail-closed matrix — without touching GGA, the CI cadence policy, or the layer 2/2b
permission tables.

## Why

- The repo's CI is schedule-gated by policy (`docs/runbooks/ci-runners.md`,2,000-min free quota),
  so local git hooks are the only gate that runs on every change. Five of them fail open.
- `scripts/hooks/pre-push.sh` skipped the repository-wide secret scan whenever Semgrep was absent
  or crashed (`exit 0` before the TruffleHog section).
- `scripts/hooks/pre-commit.sh` copied staged files into a **flat** temp dir: same-basename files
  overwrote each other (a staged secret could go unscanned) and path-based allowlists were lost.
- No local hook runs lint, format or type-check: `biome check` only runs in `scripts/ci-local.mjs`
  (manual) and schedule-gated CI.
- Three files configure the same secret scanner, and two dead hook entry points still ship.

## Scope

**In scope:** pre-commit chain, pre-push chain, new `post-checkout` hook, hook test coverage, dead
file removal, supply-chain gate, `secret-scan.yml` header accuracy, `docs/HOOKS-INVENTORY.md`.

**Out of scope (explicit decisions):**

- **GGA stays on every commit.** The director approved every phase except phase 3: GGA and the
  native RDD review are two different review flows. No change to `.gga`, `GGA-rules.md`, or the
  GGA step of pre-commit.
- **Lefthook migration — declined with evidence.** `simple-git-hooks` + bash is already correct for
  Windows/worktrees (see `scripts/hooks/install-hooks.mjs`); measured hook costs do not justify a
  migration (see Measurements).
- **`noConsole` in Biome — declined with evidence.** Enabling it emits2,298 warnings across1,601
  files; `console.log` hygiene stays in layer1 as advisory feedback. `noDebugger` is already
  Biome's recommended/error rule, so `pnpm lint` enforces it today.
- **No new per-PR CI jobs.** The schedule-gating policy in `docs/runbooks/ci-runners.md` is a
  deliberate billing decision; only the misleading header comment in `secret-scan.yml` is corrected.
- **Layer 2 / 2b** are machine-local or package-owned; not edited here.

## Configuration

| Item | Value | Source |
|---|---|---|
| Workflow | ODD (delegated direct), SDD not selected | harness default |
| TDD mode | **MODERADO+** (RED must fail before implementation, then GREEN, then REFACTOR) | `.pi/skills/enforce-skills/SKILL.md` — "TDD aplica siempre MODERADO+", Paso7 |
| Test runner | `pnpm test:hooks` → `node --test scripts/hooks/hooks.test.mjs .pi/extensions/hooks-guard/hooks-guard.test.ts`; supplementary `node --test`, `bash -n` | `package.json` |
| RDD | `on` (global); `gentle_review assess` after every work-unit commit | harness status line |
| Branch | `feat/hooks-hardening` from `origin/main` (`f46b40c0`) | `git checkout -b` |
| Delivery | `delivery_strategy: ask-on-risk` → **`stacked-to-main`** (chosen by director, 2026-09-29) | chained-pr skill |
| Forecast | ~550 authored changed lines (additions + deletions), >400 budget → stacked slices = tasks below | this document |

## Constraints

1. One writer at a time (single-threaded writes); every writer receives this document, its task IDs,
   its allowed edit surfaces and the exact verification commands.
2. Fail-open behaviours must stay explicit and be documented in the HOOKS-INVENTORY matrix — never
   silently widen them.
3. `.trufflehogignore` becomes the single exclude file for TruffleHog; `scripts/hooks/trufflehog-excludes.txt`
   is merged into it and deleted.
4. Keep every hook's chain order and its `set -euo pipefail` discipline; a missing tool may warn
   and skip, but must never skip the steps that follow it.
5. No push, no PR, no merge: work-unit commits on the feature branch only. PR creation stays a
   director decision.

## Tasks

| ID | Task | Route | Status | Evidence |
|----|------|-------|--------|----------|
| T5 | Delete dead hook entry points: `scripts/setup-hooks.sh`, `.pre-commit-hooks.yaml`, `.commit-msg-auto-seq.txt` | inline (mechanical deletion) | **done** | `fdc9f110` |
| T7 | Correct the `secret-scan.yml` header so it matches the schedule-gated CI policy | inline (comment edit) | **done** | `fdc9f110` |
| T1 | pre-commit: preserve staged file paths in the TruffleHog copy, pass `.trufflehogignore`, add `biome check --staged` gate | delegated → `gentle-ai-worker` | **done** | `b3ca0e1a` |
| T6 | pre-commit: supply-chain gate — `pnpm audit --prod --audit-level high` plus a <7-days freshness check on newly added/changed dependencies, with an exceptions file; new `scripts/hooks/check-new-deps.mjs` + tests | delegated → `gentle-ai-worker` | **done** | *(sha recorded in the next row)* |
| T2 | pre-push: stop skipping TruffleHog when Semgrep is missing/crashed, unify excludes on `.trufflehogignore`, replace the whole-worktree scan with a bounded scan of the pushed range, add the type-check gate | delegated → `gentle-ai-worker` | pending | |
| T3 | post-checkout hook: `pnpm install` when the checked-out ref changes `pnpm-lock.yaml`/`package.json`; wire it in `package.json` → `simple-git-hooks` | delegated → `gentle-ai-worker` | pending | |
| T4 | Hook tests: `bash -n` over every `scripts/hooks/*.sh`, wiring assertions for the new steps, five-hook assertion, executable regression test for the pre-push skip bug | delegated → `gentle-ai-worker` | pending | |
| T8 | `docs/HOOKS-INVENTORY.md`: new chain order, fail-open/fail-closed matrix, removed files, measurements, GGA decision | delegated → `gentle-ai-worker` | pending | |

Order: T5 → T7 → T1 → T6 → T2 → T3 → T4 → T8. T4's assertions live with the tasks they verify
where possible; the cross-cutting `bash -n` sweep lands in T4.

Route declaration (evidence): T5/T7 inline because they are mechanical deletions and a comment
edit already fully understood (Work Routing Ladder §1). T1/T6/T2/T3/T4/T8 delegated because each
touches 2+ non-trivial files (Mandatory Delegation Trigger 2, multi-file write rule) — one
`gentle-ai-worker` at a time, foreground, no parallel writers.

## Acceptance criteria / checks

- `pnpm test:hooks` → zero failures.
- `pnpm lint` (`biome check .`) → zero errors (warnings unchanged or fewer).
- `pnpm type-check` → passes.
- `bash -n scripts/hooks/*.sh` → passes for every hook script.
- `node --test scripts/hooks/hooks.test.mjs` covers: every hook script has a `bash -n` test;
  `package.json` declares all five hooks; pre-commit references biome/TruffleHog excludes;
  pre-push references the exclude file and the type-check step.
- Regression: with `semgrep` absent from `PATH`, the pre-push chain still reaches the TruffleHog step.
- Regression: two staged files with the same basename in different directories both reach the scan.
- Dead files are gone and nothing references them (`grep -r setup-hooks`, `.pre-commit-hooks.yaml`).
- Every completed task records its commit SHA below.

## Measurements (evidence for the decisions above)

| Check | Result |
|---|---|
| `biome check --staged` (nothing staged) |0.20 s |
| `pnpm lint` on current tree |0.59 s,0 errors,16 warnings → safe as a blocking staged gate |
| `pnpm type-check` (turbo, warm) |15.0 s (5 tasks, FULL TURBO) |
| `trufflehog filesystem` over worktree (current pre-push cost) |8.5 s |
| `trufflehog git file://.` full history |12.3 s |
| `trufflehog git file://.` `--max-depth=10` |5.6 s (≈5 s fixed startup) |
| `pnpm audit --prod --audit-level high` |0.57 s, network reachable |
| Biome `noConsole` over repo scope |2,298 warnings /1,601 files → not enabling |
| `gitleaks` on this machine | not installed → local edge gate stays TruffleHog |
| `--since-commit` + `--max-depth` semantics | verified locally: base = start commit, depth = walk bound |

## Review record (RDD)

| Commit | Tier | Assessment | Native review | Outcome |
|---|---|---|---|---|
| `fdc9f110` | high (`process_boundary` on `scripts/setup-hooks.sh`, `shell_source` on `secret-scan.yml`) | `gentle_review assess` base `f46b40c0`,384 lines,5 paths | lineage `review-72ea6717551d5d7c`,4 lenses, approved + acknowledged (authority burned) | **approved**,7 advisory findings, all informational (2 readability on this document,2 reliability,3 resilience) |
| `fdc9f110` | — | independent verifier `gentle-ai-verify` | — | VERIFIED (8/8 commands,52/52 hook tests,0 lint errors) |
| `b3ca0e1a` | high (`process_boundary` + `shell_source` on `scripts/hooks/collect-staged.sh`) | `gentle_review assess` base `fdc9f110`,195 lines,3 paths | see row below | see row below |
| `b3ca0e1a` | — | independent verifier `gentle-ai-verify` | — | VERIFIED (nested-path behaviour proven, no `eval` left, exactly3 paths,57/57 tests,0 lint errors) |
| `b3ca0e1a` + `7234d443` | high (`process_boundary`/`shell_source`) | `gentle_review assess` base `fdc9f110`,230 lines,4 paths | lineage `review-64a2f2b141fd9401`,4 lenses, approved + acknowledged (authority burned) | **approved**,17 advisory findings, all informational |
| `b3ca0e1a` + `7234d443` | — | independent verifier `gentle-ai-verify` (range `fdc9f110..7234d443`) | — | VERIFIED (8/8 commands, exactly4 paths, no `eval`, exit-code gate, fail-closed collection) |

### Advisory findings to fold into the remaining tasks (all informational, none blocking)

| Finding | Where | Disposition |
|---|---|---|
| `--diff-filter=ACM` misses **renamed** files (`R`) in both staged scans | `pre-commit.sh` | fix in T2 (use `ACMR`) |
| TruffleHog staged scan runs even when nothing is staged | `pre-commit.sh:171-176` | fix in T2 (guard on non-empty staged list) |
| Missing trailing newline | `pre-commit.sh:181`, `collect-staged.sh:29` | fix in T2 |
| Biome step fails open when `pnpm` is absent | `pre-commit.sh:30-32` | document in the T8 fail-open matrix |
| Exclude wiring is asserted textually, not at runtime | `hooks.test.mjs:241-249` | note in T8 |

### T6 process notes (truthful record)

- The writer did **not** observe a RED phase for the first batch of freshness tests (it authored tests and implementation together). Compensation: parent spot-check plus a **mutation probe** (`isTooFresh` `<` → `<=`) that fails test7 and restores green on revert — proof the assertions bite.
- **Defect found by the parent and sent back:** the first `pnpm audit` implementation classified findings by searching `execSync`'s `err.message`, which never contains the report (it lives in `err.stdout`). Real high-severity findings failed open while the suite stayed green (tautological stub tests). Fixed by extracting a pure `classifyAuditOutcome({stdout, stderr, message})` with RED tests over the three real-world shapes and a mutation probe.
- **Regression caught by the parent:** the writer's later round lost the `test:hooks` registration of `check-new-deps.test.mjs` (package.json reverted), so `pnpm test:hooks` silently dropped the new suite (58 instead of81 tests). Restored by the parent; the registration must survive every future edit.

**Known follow-ups recorded (advisory, not blocking):** `scripts/hooks/pre-commit.sh` lost its
trailing newline during the T1 rewrite — restore it with the next shell-script work unit (T2);
the `-x .trufflehogignore` flag was proven functionally honoured at commit time (the commit's own
TruffleHog step ran it without an exclude-file error), but the unit test asserts wiring, not
runtime resolution.

## Progress

- [x] Audit delivered (4 defects,3 dead pieces, proposal) — Engram `#5745`
- [x] Director approval: phases0/1/2/4, phase3 (GGA) declined
- [x] Chain strategy chosen: `stacked-to-main`
- [x] Branch `feat/hooks-hardening` created from `origin/main`
- [x] T5 + T7 → commit `fdc9f110` → review approved, boundary advanced to `fdc9f110`
- [x] T1 → commit `b3ca0e1a` (57 hook tests, Biome gate live end-to-end: it ran and passed on the
  commit itself) → independent verification VERIFIED → native review approved (lineage
  `review-64a2f2b141fd9401`), boundary advanced to `7234d443`
- [ ] T6 → code complete, pending work-unit commit
- [ ] T2 (absorbs the advisory fixes above), T3, T4+T8 (shared work unit)
- [ ] Full check sweep + `gentle_review` inspect before reporting completion

## Next step

Run the T6 check sweep, commit T6 (code + this evidence), then assess/review it and dispatch T2
(pre-push work, which also absorbs the advisory fixes).
