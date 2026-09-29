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
| T6 | pre-commit: supply-chain gate — `pnpm audit --prod --audit-level high` plus a <7-days freshness check on newly added/changed dependencies, with an exceptions file; new `scripts/hooks/check-new-deps.mjs` + tests | delegated → `gentle-ai-worker` | **done** | `b336680d` + correction `43f6f17e` |
| T2 | pre-push: stop skipping TruffleHog when Semgrep is missing/crashed, unify excludes on `.trufflehogignore`, replace the whole-worktree scan with a bounded scan of the pushed range, add the type-check gate (absorbs the advisory fixes: `ACMR`, skip empty scans, trailing newlines) | delegated → `gentle-ai-worker` + parent fix | **done** | `f2872827` |
| T3 | post-checkout hook: `pnpm install` when the checked-out ref changes `pnpm-lock.yaml`/`package.json`; wire it in `package.json` → `simple-git-hooks` | delegated → `gentle-ai-worker` | **done** | `dfda176b` + evidence *(this commit)* |
| T4 | Hook tests: `bash -n` over every `scripts/hooks/*.sh`, wiring assertions for the new steps, five-hook assertion, executable regression test for the pre-push skip bug | delegated → `gentle-ai-worker` | **done** | `ca25de4d` |
| T8 | `docs/HOOKS-INVENTORY.md`: new chain order, fail-open/fail-closed matrix, removed files, measurements, GGA decision | delegated → `gentle-ai-worker` | **done** | `ca25de4d` |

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
| `--since-commit` + `--max-depth` semantics | controlled probe (2-commit repo, planted secret): the scan covers the **descendants** of the base — `base=tip` →**0** chunks, `base=remote head` → the new commits. The bounded scan must therefore start at the remote head |

## Review record (RDD)

| Commit | Tier | Assessment | Native review | Outcome |
|---|---|---|---|---|
| `fdc9f110` | high (`process_boundary` on `scripts/setup-hooks.sh`, `shell_source` on `secret-scan.yml`) | `gentle_review assess` base `f46b40c0`,384 lines,5 paths | lineage `review-72ea6717551d5d7c`,4 lenses, approved + acknowledged (authority burned) | **approved**,7 advisory findings, all informational (2 readability on this document,2 reliability,3 resilience) |
| `fdc9f110` | — | independent verifier `gentle-ai-verify` | — | VERIFIED (8/8 commands,52/52 hook tests,0 lint errors) |
| `b3ca0e1a` | high (`process_boundary` + `shell_source` on `scripts/hooks/collect-staged.sh`) | `gentle_review assess` base `fdc9f110`,195 lines,3 paths | see row below | see row below |
| `b3ca0e1a` | — | independent verifier `gentle-ai-verify` | — | VERIFIED (nested-path behaviour proven, no `eval` left, exactly3 paths,57/57 tests,0 lint errors) |
| `b3ca0e1a` + `7234d443` | high (`process_boundary`/`shell_source`) | `gentle_review assess` base `fdc9f110`,230 lines,4 paths | lineage `review-64a2f2b141fd9401`,4 lenses, approved + acknowledged (authority burned) | **approved**,17 advisory findings, all informational |
| `b3ca0e1a` + `7234d443` | — | independent verifier `gentle-ai-verify` (range `fdc9f110..7234d443`) | — | VERIFIED (8/8 commands, exactly4 paths, no `eval`, exit-code gate, fail-closed collection) |
| `b336680d` (T6) | high (`process_boundary` on `package.json`, `shell_source`) | `gentle_review assess` base `7234d443`,935 lines,7 paths | lineage `review-18e6cd83bb245c8c`,4 lenses → **correction_required** → bounded correction → targeted validation | **BLOCKED** at `targeted_validation_required` (see below) |
| `b336680d` (T6) | — | independent verifier `gentle-ai-verify` | — | VERIFIED (7 paths,84 tests,26 gate tests, classifier reads `err.stdout`) |
| `f2872827` + `c9a557c1` (T2) | high (`process_boundary`, `shell_source`) | `gentle_review assess` base `43f6f17e`,406 lines,7 paths | lineage `review-9f093e05ac868219`,4 lenses + refuter | **TERMINAL STOP** `native_stop_required` (escalated) — see below |
| `f2872827` + `c9a557c1` (T2) | — | independent verifier `gentle-ai-verify` | — | VERIFIED (10/10 commands, deferred-block probes both ways, exclude unification, bounded range) |
| `5f667ff4` (audit fix) | — | parent probe + RED tests30/33/34 | — | audit reachable end-to-end (lockfile staged → runs → clean → exit0) |
| `dfda176b` + `222eedf6` (T3) | high (`process_boundary` on `package.json`, `shell_source`) | `gentle_review assess` base `5f667ff4`,146 lines,4 paths | lineage `review-d98c601d2684a87a`,3 of4 lenses admitted | **STUCK**: `review-reliability` refused twice with `binding_mismatch` (see below) |
| `dfda176b` + `222eedf6` (T3) | — | independent verifier `gentle-ai-verify` | — | VERIFIED (11/11 commands, five hook keys, hook installed, flag=0 and flag=1 behaviour) |
| `ca25de4d` (T4+T8) | `unassessable` (`schema-incompatible`, no diagnostic) → treated as high | `gentle_review assess` base `222eedf6` | lineage `review-b635d950d251b49b`,4 lenses in one group | **approved + acknowledged** (authority burned),20 advisory findings, all informational |
| `ca25de4d` (T4+T8) | — | independent verifier `gentle-ai-verify` | — | VERIFIED (3 paths,103 tests,7 scripts swept by glob, doc chains match the code,13/13 matrix rows) |

### Closure state (2026-09-29 end of feature)

- `gentle_review inspect` on the final target returns `stop` / `target_already_acknowledged` —
  HEAD is fully reviewed and the horizon is terminal. Nothing further to review on this branch.
- Open lineage **`review-18e6cd83bb245c8c`** (T6): was blocked at
  `targeted_validation_required` with the validator binding rejected on every route; the deferred
  retry now fails earlier with `candidate view is missing or moved`, so the lineage cannot be
  advanced without maintainer action (inspect authority / native recover / `D`).
- Open lineage **`review-9f093e05ac868219`** (T2): terminal stop `native_stop_required` after
  escalation (`unknown_causality` on `R1-supply-audit-dead`, since root-caused and fixed in
  `5f667ff4`).
- Open lineage **`review-d98c601d2684a87a`** (T3):3/4 lenses admitted; `review-reliability` refused
  twice with `binding_mismatch` even though the preserved payload echoes the expected
  `subject_hash`.
- Two Gentle AI invocations failed in ways the controller cannot satisfy (validator binding
  rejected; reviewer result refused despite a matching subject hash). A provider-defect handoff
  requires the director's consent before anything is reported upstream.

### Second review defect: the reliability lens refuses to admit (T3 lineage)

Lineage `review-d98c601d2684a87a` admitted `review-risk`, `review-resilience` and
`review-readability` in one group run, then refused `review-reliability` with
`pi-host-relay-transport-failure` / `submission-refused`:

> reviewer artifact admission binding_mismatch: reviewer result echoed a different artifact
> subject … re-run the lens … never resubmit the refused bytes

A bound STATUS re-offered the identical slot, the lens was re-run, and it was refused the same way.
Both preserved payloads (`.git/gentle-ai/rejected-results/review-d98c601d2684a87a/*.json`) show the
reviewer's `subject_hash` **is** `sha256:68037d53…ea7d43` — exactly the value the binding demands —
and `inspection.paths` matches the candidate's16 paths, so the admission's stated reason does not
match the payload it rejected. Reviewer results are never authored by the controller, so this
cannot be fixed from our side: two refusals, no refused bytes resubmitted, slot not consumed.

### T2 review: escalated and stopped (maintainer decision pending)

Lineage `review-9f093e05ac868219` ran all four lenses (results admitted), then required a
**refuter** batch. The refuter forecast succeeded (1 model run, role `review-refuter`) but the
acknowledged capture returned `native-operation-failed`; a bound STATUS then reported
`state: escalated`, `action: stop`, `reason_code: **native_stop_required**`, `cause:
unknown_causality`, finding `R1-supply-audit-dead`, refuter outcome
`R3-since-commit-local → corroborated`.

Per the continuation table, `native_stop_required` is **terminal**: the maintainer inspects
authority/lineage (or runs `gentle-ai review mode disable --scope clone`). Nothing was
acknowledged; delivery is untouched (it follows ordinary repository policy either way).

**What the escalation was about, resolved by the parent:** `R1-supply-audit-dead` had *unknown*
causality because the T6 correction added `detectLockfileStaging` but never called it — the audit
branch still filtered the package.json-only list. Causality is now established (introduced by
T6) and fixed in `5f667ff4`, together with two more defects the same probe exposed: the early
exit skipped lockfile-only staged changes, and `classifyAuditOutcome` read pnpm's real clean
output (`No known vulnerabilities found`) as a finding, which would have blocked every lockfile
commit.

### Review blocker — targeted validator will not capture (human decision pending)

The four frozen findings on the T6 candidate were all real: `require()` inside the ESM CLI
(`R3-1`/`R4`), a lockfile filter that could never match so `pnpm audit` was dead while the header
advertised it (`R2`/`R3-2`), and — found by the parent's probe, not by the reviewers — a
main-module guard whose string comparison never matches on Windows
(`file:///Y:/…` vs `file://Y:\…`), meaning **the entire gate silently never ran**.

A correction plan of80 diff lines was captured, the fixes were applied and committed as
`43f6f17e`, and the parent's end-to-end probe then exposed a fifth defect fixed in the same
commit: `readExceptionsFile` returned a Buffer, so every `package.json` commit crashed at
`parseExceptions` (`content.split is not a function`). Verified after the fix:89/89 tests, lint0
errors, `--trace-exit` shows the CLI reaching its final exit line with a staged manifest.

The lineage is stuck: fresh bound STATUS keeps offering the same validator `collectBinding`, and
every capture route rejects it.

| Attempt | Route | Result |
|---|---|---|
|1|`gentle_review_capture` with `workspaceRoot`|`capture-binding-rejected`: unknown / expired / different session route |
|2|`gentle_review_capture` without `workspaceRoot`|same rejection |
|3|`gentle_review_capture_group` with the same binding|same rejection |
|4|`gentle_review_capture` with `reviewerRunAcknowledged: true`|same rejection |

A fresh STATUS re-offers the identical binding each time, so it is not a stale binding on our
side. The binding carries `--target=252f8d15…` (the correction target) while the lineage's
current `target_identity` is `f32a9737…`, which is the most likely mismatch. Per the review
contract: a validator that cannot run produces no verdict — **submit nothing, surface the human
decision.**

Director decision (2026-09-29): continue with T2 / T3 / T4+T8 and retry the validation at the end
of the feature.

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

### T2 process notes (truthful record)

- **errexit trap:** the first fix still did `SEMGREP_OUTPUT=$(semgrep …)` under `set -e`, so the
  hook died at the assignment before reading the status. Parent probes with a stub `semgrep` on
  `PATH`: findings (exit1) → hook exited1 right after `Running Semgrep security scan...` with no
  report and no TruffleHog; crash (exit2) → hook exited2 with no warning. Fixed with
  `… || SEMGREP_EXIT_CODE=$?`.
- **Scope deviation, reverted by the parent:** the writer turned Semgrep findings into
  warn-and-continue ("all semgrep outcomes are warn-and-continue"), which would have removed the
  block entirely. The parent kept the scan-first ordering and added a deferred
  `SEMGREP_BLOCK` flag evaluated **after** TruffleHog: findings → report + full scan + `exit 1`;
  crash → warning + full scan + `exit 0`.
- **Writer reverted the parent's uncommitted document edits** (it reported the file as
  "restored to committed state"). The document was re-applied from the Engram mirror; writers are
  now explicitly told the feature document is off-limits.

### Final review cycle (2026-09-29, after the closure docs commit)

| Step | Outcome |
|---|---|
| RDD reminder for the fresh target → `inspect` | offered `review.start` for target `84942aed…` (tree `2a36c3e6…` = HEAD `ff78adc8`) |
| `assess` base `ca25de4d` committedOnly | **high** (`process_boundary`/`shell_source` on `scripts/hooks/pre-push.sh`) → independent verifier mandatory |
| Independent verifier `gentle-ai-verify` | **VERIFIED**8/8 (exactly4 paths,105 tests, lint0, type-check, `bash -n` ×7, no `_LOCAL_REF`, only `--since-commit="$REMOTE_SHA"`, both regression tests non-vacuous) |
| Lineage `review-8390005498fc6afa` (the one that demanded the correction) |4 lenses + refuter → **`correction_required`** with3 CRITICAL findings on `pre-push.sh` — see below |\| Bounded correction → commit `ff78adc8` | plan40 diff lines, actual44; RED→GREEN, probe0 vs2 chunks |
| Targeted validator on that lineage | **refused3 times** (`collectBinding is unknown, expired, or belongs to different session routes`) with and without `workspaceRoot`, after a fresh STATUS re-offering the identical binding — same class as gentle-ai#4501 (occurrence already posted there, no duplicate) |
| Lineage `review-c1abaea6c63db055` (fresh START on the corrected tree) | `assess` high → verifier **VERIFIED** →4 lenses admitted in one group → **APPROVED + acknowledged, authority burned** (20 advisory, all informational) |

**The three CRITICAL findings were real and are fixed in `ff78adc8`:**

1. `R2-prepush-localref-unbound` + `R3-revlist-fallback-unbound` — the push loop bound the ref to
   the throwaway `_LOCAL_REF` while the rev-list fallback expanded `$LOCAL_REF`; under `set -u`
   the hook aborted exactly on the path that must warn and fall back to a full-history scan.
2. `R4-since-commit-base` — the bounded scan used `--since-commit="$LOCAL_SHA"` (push tip).
   A controlled two-commit probe proved trufflehog walks the **descendants** of the base:
   base=tip → **0 chunks** (silent fail-open on every push), base=remote head → the pushed commit.
   This also corrects this document's earlier measurement row (`~5.5 s bounded scan` was empty
   startup overhead, not coverage).

### Authority inspection (2026-09-29, director-requested)

| Object | Result |
|---|---|
| Global `inspect` | `stop` / `target_already_acknowledged` for `84942aed…` → **HEAD fully reviewed, horizon terminal** |
| `repair` assessment | `status: unsupported`, all counts0 → no supported repair path (`complete-fix`/`validate-fix` not applicable) |
| `review-8390005498fc6afa` | authority **readable**: `correction_required`, `correction_candidate_tree =2a36c3e6…` (= HEAD), validator slot refused3× → stuck; its content is independently approved under `review-c1abaea6c63db055` |
| `review-18e6cd83bb245c8c` (T6) | `candidate view is missing or moved` → authority unreadable |
| `review-9f093e05ac868219` (T2) | `candidate view is missing or moved` → authority unreadable (was terminal `native_stop_required`) |
| `review-d98c601d2684a87a` (T3) | `candidate view is missing or moved` → authority unreadable (was reliability-lens refusal) |

No native destructive operation was attempted: `abandon` needs exact persisted inputs
(`lineage`, `expectedRevision`, `snapshotIdentity`, `capturedLensResults`, `findingsPresent`,
`actor`, `reason`) that cannot be read for the three unreadable lineages, and `recover`/`reset`
require explicit director authorization with provider-issued bindings. Improvising those values is
forbidden by contract.

### Advisory backlog — EXECUTED in commit `075b169c`

All19 advisory findings from `review-9a7fe6deb73a2e9c` were implemented in one work unit:

| Scope | Findings cleared |
|---|---|
| `scripts/hooks/check-new-deps.mjs` (11) | `R1-alias-freshness-bypass`, `R1-exception-self-bypass`, `R1-lockfile-only-freshness-gap`, `R2-audit-classifier-contract`, `R2-dead-head-guard`, `R2-dead-range-guards`, `R3-audit-high-word`, `R3-registry-null-silent-pass`, `R3-satisfiesrange-dead-clauses`, `R4-audit-classifier-false-block`, `R4-registry-latency-serial` |
| `scripts/hooks/pre-commit.sh` (2) | `R2-biome-failhard-label`, `R3-staged-grep-sigpipe` |
| `scripts/hooks/pre-push.sh` (2) | `R3-multi-ref-single-scan`, `R3-prepush-loop-stdin` |
| `scripts/hooks/post-checkout.sh` (2) | `R3-postcheckout-zerosha`, `R4-postcheckout-install-latency` |
| `scripts/hooks/check-new-deps.test.mjs` (1) | `R2-dup-test-nums` |

**Defect the parent caught in the delegated result:** the writer captured `git diff … -z`
output in a shell variable. Shell variables silently drop NUL bytes, so every staged path was
glued into one bogus name and `collect_staged` would have collected nothing — a fail-open hole
in the secret scan, far worse than the SIGPIPE finding it was fixing. Reverted to a pipe (the
definitive consumer never SIGPIPEs) and kept the variable only for the newline-delimited
emptiness test. Proven live by commit `075b169c` itself: TruffleHog scanned13 chunks.

Also added test41 (`satisfiesRange` operators) because the dead-clause cleanup had no coverage.
Suite after the unit: **114 tests /0 failures**, lint0 errors, `bash -n` on all shell scripts.

**Independent verifier disposition:**18 of19 substantive, no gate weakened, all checks green.
`R4-manifest-unreadable-failopen` is **stale**: the `try/catch` that warns on an unreadable
manifest was already in `96936445` (the baseline), so this unit changed nothing for it — the
discovery is recorded here instead of claiming work that was not done.

**Native review of this unit:** `review-d81bb4679698a573`, tier high,4 lenses + refuter →
**3 CRITICAL (one root cause)**: `extractAliasPackage(dep.version)` returned the version spec for
every non-alias dependency, so `queryName`/`excName` became `"^4.0.0"` — registry queries hit a
bogus name (fail-open via the NETWORK branch) and exception matching stopped matching, bypassing
the freshness gate for all ordinary deps (`R3-001`, `R3-002`, `R4-alias-passthrough-gate-bypass`).
Bounded correction (plan70 diff lines / budget160) committed as `a5165731`: the helper now returns
`null` for non-alias specs, plus a regression test that drives `checkNewDeps` end to end.
Targeted validator **APPROVED** the corrected candidate; acknowledged, authority burned.
10 new advisory findings recorded below as follow-ups:
`R2-alias-name-duplication`, `R2-full-marker-dead-guard`, `R2-null-warning-message-shape`,
`R2-table-stray-cell`, `R3-003`, `R3-004`, `R3-005`, `R4-audit-high-drop`,
`R4-prepush-seen-dedupe`, `R4-promiseall-unbounded`.

**Recorded follow-ups** (6 advisory, all SUGGESTION, from `review-5d41e169bb7c8aed` / PR #1349):
`R1-dependency-bump`, `R2-flag-coupling`, `R3-1`, `R3-2`, `R4-001`, `R4-002`.

## Progress

- [x] Audit delivered (4 defects,3 dead pieces, proposal) — Engram `#5745`
- [x] Director approval: phases0/1/2/4, phase3 (GGA) declined
- [x] Chain strategy chosen: `stacked-to-main`
- [x] Branch `feat/hooks-hardening` created from `origin/main`
- [x] T5 + T7 → commit `fdc9f110` → review approved, boundary advanced to `fdc9f110`
- [x] T1 → commit `b3ca0e1a` (57 hook tests, Biome gate live end-to-end: it ran and passed on the
  commit itself) → independent verification VERIFIED → native review approved (lineage
  `review-64a2f2b141fd9401`), boundary advanced to `7234d443`
- [x] T6 → code + evidence committed as `b336680d`, native review found4 blocking defects →
  bounded correction committed as `43f6f17e`, parent probe added a5th fix; independent verifier
  VERIFIED; **native lineage `review-18e6cd83bb245c8c` is BLOCKED awaiting targeted validation**
- [x] T2 → `f2872827` + evidence `c9a557c1`; independent verifier VERIFIED; native lineage
  `review-9f093e05ac868219` **ESCALATED → native_stop_required (terminal)**; its `R1-supply-audit-dead`
  finding was then root-caused and fixed in `5f667ff4` (audit reachable, lockfile-only changes
  audited, clean output classified correctly)
- [x] T3 → `dfda176b` (post-checkout hook, five `simple-git-hooks` keys,103 tests) + evidence
  `222eedf6`; independent verifier VERIFIED (11/11); native lineage `review-d98c601d2684a87a` has
  **3 of4 lenses admitted and the reliability lens refused twice (`binding_mismatch`)**
- [x] T4+T8 → `ca25de4d` (`bash -n` glob sweep over7 scripts + chain-order assertion; inventory
  rewritten with five chains, a13-scenario fail-open/closed matrix, measurements, deleted/added
  files) → independent verifier VERIFIED → **native review approved + acknowledged** (lineage
  `review-b635d950d251b49b`,20 advisory)
- [x] Closure: final sweep green (105 tests, lint0 errors, type-check, `bash -n` on all7 scripts,
  five hooks installed, tree clean); `gentle_review inspect` → `stop /
  target_already_acknowledged` (HEAD fully reviewed)
- [x] Correction cycle: `review-8390005498fc6afa` demanded3 CRITICAL fixes in `pre-push.sh` →
  committed as `ff78adc8` → its targeted validator refused3× → **fresh lineage
  `review-c1abaea6c63db055` APPROVED + acknowledged the corrected tree**
- [x] Authority inspection (4 lineages) recorded above;2 provider-defect occurrences posted
  (gentle-ai#4501, #4526)
- [x] Sprint journal saved to Engram `sprint/feat/hooks-hardening`
- [x] This consolidation committed as `1d3f818f`; its review cycle closed approved
- [x] Director: push/PR executed —7 stacked PRs `#1342`–`#1348` merged into `main`, plus `#1349`
  (Dependabot + gate fix); all slice branches deleted
- [x] Lineages disposed: `8390005498fc6afa`, `18e6cd83bb245c8c`, `d98c601d2684a87a` abandoned
  (`operator_disposition`, quarantined); `9f093e05ac868219` refused by native because it holds
  **terminal `escalated` authority** — closed by design, nothing to dispose
- [x] Advisory backlog executed → commits `075b169c` + `ee015195` + `9eeb2c4c` (19 findings)
- [x] Advisory backlog review cycle: `assess` high → independent verifier →4 lenses + refuter →
 3 CRITICAL found → bounded correction `a5165731` (70/160 lines) → targeted validator
 **APPROVED + acknowledged** (lineage `review-d81bb4679698a573`, authority burned)

## Next step

None — every task above is closed. Final state recorded at the end of this work:

- `main` at `2c421f6f`: nine merged PRs (`#1342`–`#1350`), tree clean, **115 tests /0 failures**,
  lint0 errors, `bash -n` green, five hooks installed.
- Review authority: every lineage opened for this feature is out of authority — five approved and
  acknowledged, three abandoned by director decision (`operator_disposition`, quarantined), one
  (`review-9f093e05ac868219`) terminal `escalated` by native design.
- Security: **0 open Dependabot alerts** (the12 in `.deepsec/pnpm-lock.yaml` were cleared by
  `#1349`); TruffleHog ran on every commit and push of the feature with0 verified secrets.
- Branches: all feature branches deleted locally and remotely; only pre-existing work-in-progress
  branches and the `*NOBORRAR` worktree branches remain.
- Recorded follow-ups (informational):10 advisory from `#1350` plus6 from `#1349`, listed above.
