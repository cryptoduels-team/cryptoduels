# Stack integration in thematic slices

## Why

The work on `feat/engine-analysis-loop` is **71 commits, 208 files, +13.731 / −3.050 lines**, shipped as **17 chained pull requests** where every PR's base is the previous one. Reviewing it bottom-up reviews **historical snapshots**: the VRF layer alone was rewritten by three later commits, so a finding fixed in layer 9 had already been fixed better in a later commit of the same stack. Merging one layer into `main` also re-bases the 16 above it, producing conflicts in series.

Decision (director, this session): stop merging layer by layer. Split the stack into **thematic slices**, each reviewed over its **final state**, each mergeable independently on top of `main`.

## How it worked (after the first method failed)

The first attempt followed the obvious plan — take each slice's files **from the stack's final commit** — and it was wrong. `feat/engine-analysis-loop` is 43 commits **behind** `main` (see the blocker below), so copying a file's final state **overwrote newer content with older**. It failed loudly: `apps/worker` would not compile, because `handlers.ts` used an error code the copied `shared` no longer had.

What actually worked, for every slice: build it as **`main` plus the stack's changes for that domain, by cherry-pick** (three-way apply). Git then merges against the real common ancestor and skips what is already applied, and the few conflicts are resolved **per slice** instead of 68 times. `git checkout <stack> -- <paths>` is the one thing never to do here.

Each slice was then verified, reviewed, and merged on its own; GitHub diffs each PR against `main`, so a file already merged stops appearing.

## What the slices carried, and what else came out of the work

Beyond the seven slices, the same session also closed, in its own PRs: the **per-duel distributed lock** for the VRF callback (#1449), **Dependabot #126** (#1451), the **`processor.ts` line cap** (#1452), two **decision records** that existed only in the stack (#1448), and six **declared debts** (#1446, #1447). Each is recorded in Engram with its evidence.

## Status

The seven slices are **all merged**. Every one was verified on its branch (type-check plus the package's tests) before its PR was opened, and every PR landed with CI green.

| Slice | PR | Evidence |
| --- | --- | --- |
| S1 Shared foundations | #1437 | 502 shared tests, type-check 5/5 |
| S2 Observability and logs | #1440 | 267 worker infra tests; 3 OTEL vars declared in the IaC |
| S3 VRF lifecycle | #1441 | 41 VRF/command tests, 13 parity cases across both paths |
| S4 Matchmaking and state recovery | #1442 | 390 matchmaking tests; full worker suite 2810 green |
| S5 Chess engine and anti-cheat | #1443 | 239 chess tests; shadow mode proven unable to score |
| S6 Web and activity feed | #1444 | 2126 web tests |
| S7 Contracts and deploy | #1445 | 24 `node:test` cases; the pre-flight guard wired into the deploy scripts |

**Closed afterwards, same session**

- **#1446 / #1447** — six declared debts: the log flush before exit, negative amounts in the USDC formatter, the `splitSchema` validator that was silently a no-op, a comment that over-claimed, `flagKey`, and the two test files over the cap (which the file-size gate excludes by design).
- **#1448** — ADR 0018 and the railway sealed-variable runbook, the only two artefacts that existed **only** in the stack. Found by diffing the stack against `main` before retiring it.
- **#1449** — the per-duel lock. It first failed **closed**, which the full worker suite caught: when Redis could not answer, the duel stopped resolving. Frozen funds to protect a guarantee the chain already enforces. It now fails open.
- **#1451** — Dependabot #126 by declaring the peer directly. The repo's own supply-chain gate (≥7 days old) rejected my first attempt at 1.32.1 and was right to; 1.31.0 is the minimum patched version.
- **#1452** — `processor.ts` from 451 to 397 lines, with the receipt check and the feed emit extracted.
- **The 16 chained PRs were closed as superseded** — each one, diffed against `main`, was a *reversion* (the first: `+1870/−13627`).

**Investigations that ended in “already covered”**

The scanner's candidates in the matchmaking were read line by line: `rce` was the word "eval" **inside a comment**; 52 `missing-await` hits were braces, blank lines, and lines that already had `await`; the one real `non-atomic` pair is neutralised by `atomicAddPlayer`'s Lua checks. `debug-env/route.ts` looked like a secret leak and is 404 in production, rate-limited, and reports only set/not-set for `NEXT_PUBLIC_*`. The lesson recorded is uncomfortable but useful: the scanner points at sites, and so far **the guard was always somewhere else**.

## Evidence

- Stack size: `git diff --shortstat origin/main..feat/engine-analysis-loop`
- Later rewrites of an earlier layer: `git log --oneline 8a5929f9..feat/engine-analysis-loop -- apps/worker/src/vrf/`
- The 17 chained PRs: `gh pr list --state open --json number,baseRefName`

## Blocker found while building S1 (must be fixed first)

`feat/engine-analysis-loop` is **43 commits BEHIND `main`**. It branched from merge-base `cfa19833`, before this session's merges, so it does not contain them: `#1399`–`#1407`, `#1426`–`#1430`, `#1432`, `#1433`.

Consequence: **taking a file's final state from the stack reverts `main`**. Proof: `packages/shared/src/types/message.ts` has `INVALID_ADDRESS` on `main` and **not** in the stack, while `apps/worker/src/ws/handlers.ts` still uses it — a slice built that way fails `tsc` in `apps/worker` with three errors. `git diff --name-status origin/main feat/engine-analysis-loop` lists hundreds of files this way, and **37 files** are touched by both sides since the merge-base.

A single `git rebase origin/main` of the stack was attempted and **aborted**: the first three commits are already on `main` in rebased form (as `#1432`, `#1433`, and PR `#1434`), and from the fourth commit (`d94c5496`) onward conflicts appear. Skipping them blindly **discarded commits** (`d94c5496` carries the VRF TIMEOUT fix), so the rebase was abandoned rather than half-done.

Correct approach: build each slice as **`origin/main` plus the stack's changes for that slice's domain**, via cherry-pick / three-way apply, and resolve the few conflicts **per slice** instead of 68 times. Never `git checkout <stack> -- <paths>`, which overwrites `main` with older content.

## Cadence policy (read this before touching a workflow guard)

Every check workflow gates its real job with `if: github.event_name == 'schedule'`. **That is deliberate**, not a broken gate. It is the director's decision of 2026-09-28, taken after the account spent 2,236 of its 2,000 free minutes in September 2026 and hosted runs were blocked until the monthly reset. The `push` and `pull_request` triggers are kept on purpose so an out-of-policy run stays visible as a *skipped* check that receives no runner and costs nothing.

Source of truth: `.github/workflows/_policy-guard.yml` (first lines) and `docs/runbooks/ci-runners.md`. Removing the guard for good spends quota the policy protects; the documented escape hatch is a one-commit exception.

Because CI only sweeps every 4 days, **local verification is the only per-change guarantee**: `pnpm run type-check`, the package's tests, and the pre-push hook. The hook now refuses to report a pass when the commit being pushed is neither HEAD nor an ancestor of HEAD, which is how a broken `main` was pushed while the gate said success (#1435, restored in #1438).

## Status

- [x] S1 Shared foundations — PR #1437 merged (502 shared tests, type-check 5/5)
- [ ] S2 Observability and logs
- [ ] S3 VRF lifecycle — layer `#1407` already on `main` via #1434; the wiring and cutover remain
- [ ] S4 Matchmaking and state recovery
- [ ] S5 Chess engine and anti-cheat
- [ ] S6 Web and activity feed
- [ ] S7 Gates, CI, contracts, docs, skills

## Kept for reference: the method, and the trap

1. `git checkout -b slice/<name> origin/main`
2. **Cherry-pick** the stack's commits for that domain (`git cherry-pick -x <sha>`); resolve the odd conflict against `main`, keeping `main`'s version when `main` is newer.
3. Verify: type-check plus the package's tests. A slice that does not compile or fails its tests does not ship. **Run the whole suite, not just the touched files** — this caught a lock that failed closed (#1449) and a shared mock change that broke another domain (#1442).
4. Review the diff; adjudicate findings against the real code before acting on them. Agent reports were wrong often enough that "verify first" is the rule, not the exception.
5. Push **from the main clone** (a linked worktree cannot push: its `node_modules` junction breaks `vitest` and the `pre-push` type-check), open the PR with base `main`, wait for CLEAN, merge.
6. Close any chained PR whose commits this slice carried, as superseded — **after** diffing the stack against `main` to catch anything that exists only there. That audit is what recovered the two decision records in #1448.
