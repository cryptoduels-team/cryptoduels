---
name: github-pr
description: >
  Create high-quality Pull Requests with conventional commits and proper descriptions.
  Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests.
metadata:
  author: gentleman-programming
  version: "1.2"
  verified: 2026-05-29
  gh_cli: ">=2.89.0"
scope: root
auto_invoke:
  - "Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests"
---

## When to Use

- Creating a new Pull Request
- Writing PR titles and descriptions
- Preparing commits for review
- Using `gh pr create` command

---

## CryptoDuels Conventions (CRITICAL — read first)

**Branches** — NEVER work on `main`. One branch per change:

```
feature/<short-name>      New feature
fix/<short-name>          Bug fix
refactor/<short-name>     Refactor (no behavior change)
chore/<short-name>        Tooling, deps, config
```

**Allowed scopes** (from `CLAUDE.md`):

```
contracts  vault    resolver  worker   ws
frontend   lobby    games     wallet   shared    deploy
```

If your change does not fit one of those scopes, ask before inventing a new one.

**Commit attribution rule** (global `CLAUDE.md`):

> NEVER add `Co-Authored-By: Claude` or any AI attribution to commits or PR bodies. Conventional commits only.

**Review gate before merge** — run `/enterprise-review` or `/pr-review-toolkit:review-pr`.

---

## GGA Hook (Gentleman Guardian Angel v2.8.1)

The GGA pre-commit hook enforces Conventional Commits at write time. Key rules:

- **Scope must be a single token** — no commas allowed. `fix(skills,docs)` is rejected; use `fix(skills)` or split into two commits.
- **Scope must match** one of the allowed scopes above. An unknown scope fails immediately.
- **Type must be one of**: `feat fix docs refactor test chore perf ci build style`
- The hook fires on every `git commit` — there is no bypass in normal workflow.

If the hook rejects your commit, fix the message and re-run. Do NOT use `--no-verify`.

**Windows — push/main hook blocker**: a bash hook blocks any command that contains both `git push` **and** the substring `"main"` in the same string. The safe pattern is to separate push from PR creation — never chain them:

```bash
# Bad — triggers the hook blocker (one command contains push + "main")
git push origin HEAD && gh pr create --base main

# Good — two separate commands
git push origin HEAD
gh pr create --base main
```

---

## Critical Patterns

### PR Title = Conventional Commit

```
<type>(<scope>): <short description>   ← max 72 chars total
```

```
feat     New feature                fix      Bug fix
docs     Documentation              refactor Code refactoring
test     Adding tests               chore    Maintenance
perf     Performance improvement    ci       CI/CD changes
build    Build system               style    Formatting only
```

**72-char limit**: keep titles scannable in GitHub lists and `git log --oneline`. If you exceed it, shorten the description — not the type or scope.

> **Squash merge note (2026)**: CryptoDuels squash-merges. The PR title becomes the commit on `main`, so it MUST follow Conventional Commits — that is what the changelog and `git bisect` will see.
>
> **Single-commit edge case**: if your branch has exactly one commit, GitHub may use the commit message instead of the PR title. Make BOTH conform, or squash locally before pushing.

### Breaking Changes

Two valid forms per the Conventional Commits 1.0.0 spec:

```bash
# Form 1 — ! shorthand in the prefix (sufficient for changelog tooling)
feat(contracts)!: replace VRF v1 with VRF v2

# Form 2 — BREAKING CHANGE footer (preferred for contracts — explains migration)
feat(contracts): upgrade VRF callback interface

BREAKING CHANGE: VRFCoordinatorV2.requestRandomWords() removed.
Migrate to VRFCoordinatorV2_5.requestRandomWords().

Closes #201
```

For contracts changes, prefer Form 2: the footer gives on-chain context and the migration path. Both forms trigger a MAJOR version bump in release tooling.

### PR Description Structure

```markdown
## Summary
- 1-3 bullets: WHAT changed and WHY (motivation, not restating the diff)

## Changes
- Specific changes, grouped if multiple files

## Test plan
- [ ] Unit/integration tests added or updated
- [ ] Manual testing done (describe how)
- [ ] Saigon testnet verified (if contracts changed)

## Risks / Rollback
- Anything reviewers should look hard at
- Rollback plan if this needs to be reverted (required for contracts and worker)

## Files excluded
- List files intentionally excluded from this PR (generated, env-specific, etc.)

## Cross-references
- Related PRs: #NNN
- Related skills: /chained-pr, /enterprise-review

Closes #123
```

Optional sections — add only when relevant:

- `## Screenshots` — for UI-only changes
- `## On-chain impact` — for contracts (storage layout, upgrade safety, gas delta)

### PR Size Gate

| LoC changed | Action |
|-------------|--------|
| ≤ 400 | Merge as single PR |
| 401–800 | Acceptable with justification in `## Risks / Rollback` |
| > 800 | Split via `/chained-pr` skill (stacked PRs) |
| Skills / docs only | No hard cap — low risk, skip split |

> The 400-LoC guideline applies to **code**. Skills, documentation, and generated files are exempt.
> If you must ship > 800 LoC of code in one PR, add `## Exception: size` and explain why splitting is impractical.

### Atomic Commits Inside the Branch

```bash
# Good: one logical change per commit
git commit -m "feat(vault): add deposit accounting"
git commit -m "feat(vault): emit Deposited event"
git commit -m "test(vault): cover deposit edge cases"

# Bad: kitchen-sink commit
git commit -m "vault stuff"
```

Even though we squash on merge, atomic commits help reviewers read history during review.

---

## Code Examples

### Basic PR — multi -m flags (Windows Git Bash compatible)

Use multiple `-m` flags instead of HEREDOC. Each `-m` adds a paragraph separated by a blank line:

```bash
gh pr create \
  --title "feat(vault): add USDC deposit flow" \
  --base main \
  -m "## Summary" \
  -m "- Add USDC deposit accounting in DuelVault" \
  -m "## Changes" \
  -m "- DuelVault.deposit(): exact-amount transfer + balance update
- New Deposited event for off-chain indexing" \
  -m "## Test plan" \
  -m "- [x] Unit tests in test/vault/deposit.ts
- [x] Saigon dry-run with 1 USDC" \
  -m "Closes #42"
```

> **Why not HEREDOC?** On Windows Git Bash, HEREDOC combined with `$(...)` and parentheses in the body is unreliable — the shell may fail to close the subshell or produce garbled output. Multiple `-m` flags are portable and explicit.

### PR with many sections

```bash
gh pr create \
  --title "feat(games): add higher-lower resolver" \
  -m "## Summary" \
  -m "- Add Higher/Lower as third instant game type" \
  -m "## Changes" \
  -m "- contracts/games/HigherLowerResolver.sol — VRF-driven resolution
- apps/worker: new game type in matchmaking
- apps/web/games/higher-lower: UI + animations" \
  -m "## Test plan" \
  -m "- [x] Hardhat tests including VRF callback paths
- [x] Worker vitest covers matchmaking enqueue
- [x] Saigon end-to-end duel verified" \
  -m "## On-chain impact" \
  -m "- New resolver, NO storage changes to existing contracts
- Operator role granted via setResolver(...)" \
  -m "## Risks / Rollback" \
  -m "- Rollback: redeploy previous resolver address in operator config (no storage migration needed)" \
  -m "Closes #87"
```

### Draft PR (work in progress, no review yet)

```bash
gh pr create --draft \
  --title "feat(ws): scaffold heartbeat protocol" \
  -m "WIP — opening early to get feedback on the message envelope."
```

### PR with reviewers, labels, assignee

```bash
gh pr create \
  --title "fix(resolver): guard late VRF callbacks" \
  -m "## Summary" \
  -m "- Reject VRF callbacks that arrive after the duel is closed" \
  --assignee @me \
  --reviewer teammate1,teammate2 \
  --label "bug,security"
```

### Auto-fill from commits/branch (quick PRs)

```bash
# --fill           : title + body from the most recent commit
# --fill-first     : title + body from the FIRST commit on the branch (often more meaningful)
# --fill-verbose   : adds full commit log to the body
gh pr create --fill-first
```

Use `--fill-first` only when your first commit is already a clean conventional commit with a useful description.

### Copilot code review (gh CLI ≥ 2.89.0)

```bash
# Add Copilot as a reviewer in addition to humans
gh pr edit <num> --add-reviewer @copilot
```

Copilot is available as a reviewer option on all plans that include Copilot code review.

---

## Auto-merge in 2026 (BREAKING CHANGE)

GitHub changed auto-merge behavior on **2026-03-25**: `gh pr merge --auto` returns HTTP 422 unless ALL PR requirements (required checks, approvals, CODEOWNERS reviews) are already met. But once all requirements are met you can just merge directly — `--auto` is redundant at that point.

**CryptoDuels canonical sequence (synchronous merge):**

1. `gh pr create ...`
2. Run `/enterprise-review` and address findings.
3. `gh pr checks <num> --watch` — block until all checks are green.
4. `gh pr merge <num> --squash --delete-branch`

> `--auto` is intentionally omitted from step 4. Before 2026-03-25 it was common to enable auto-merge right after creating the PR and let GitHub merge when ready — that now returns HTTP 422 before requirements are met. Since the CryptoDuels flow already waits for green checks + review before merging, synchronous merge is simpler and avoids the 422 entirely.

```bash
# BROKEN pattern (pre-2026 habit — avoid):
gh pr create ... && gh pr merge --auto --squash    # 422 if checks/reviews not yet green

# CryptoDuels correct flow:
gh pr create --title "feat(vault): add deposit flow" -m "..." --base main
gh pr checks <num> --watch                         # wait for CI green
gh pr merge <num> --squash --delete-branch         # synchronous merge once all reqs met
```

---

## CODEOWNERS Quirk

If a CODEOWNER opens a PR, their own approval does NOT count — they still need an approval from another codeowner (or someone on the bypass list of the ruleset). If you are the only codeowner for a path you are changing, request a non-codeowner reviewer explicitly via `--reviewer` or migrate the rule to a Ruleset with a bypass list.

---

## Commands Cheat Sheet

```bash
# Create
gh pr create --title "..." -m "..." --base main
gh pr create --draft --fill-first
gh pr create --web                    # open browser editor

# Inspect
gh pr status                          # PRs assigned to / opened by you
gh pr view <num>                      # details
gh pr diff <num>                      # full diff
gh pr checks <num> --watch            # block until CI finishes

# Edit
gh pr edit <num> --add-reviewer user1,user2
gh pr edit <num> --add-reviewer @copilot
gh pr edit <num> --add-label needs-review
gh pr edit <num> --title "..." --body "..."

# Merge
gh pr merge <num> --squash --delete-branch         # synchronous squash merge (preferred — see § Auto-merge)
gh pr merge --auto --squash --delete-branch        # only valid AFTER all reqs met (redundant post-2026-03-25)
gh pr ready <num>                                  # mark draft as ready for review
```

---

## Anti-Patterns

### Don't: vague titles

```bash
# Bad
gh pr create --title "fix bug"
gh pr create --title "update stuff"

# Good — type, scope, action, target (≤72 chars)
gh pr create --title "fix(resolver): reject VRF callback when duel is not ACTIVE"
```

### Don't: giant PRs

A 2000-line PR across 50 files will not get a real review. Split by layer or by feature step using `/chained-pr`:

```
PR 1: feat(contracts): add HigherLowerResolver
PR 2: feat(worker): wire resolver into matchmaking
PR 3: feat(frontend): add higher-lower UI
```

### Don't: empty or restating-the-diff descriptions

```bash
# Bad
-m "Added a thing"
-m "Changed DuelVault.sol"        # the diff already says this

# Good — explain WHY
-m "## Summary" -m "- Tighten deposit accounting to prevent double-counting on retried txs"
```

### Don't: AI attribution in commits or PR body

CryptoDuels rule (global `CLAUDE.md`): NEVER add `Co-Authored-By: Claude` or similar. Conventional Commits only.

### Don't: commit directly to `main`

`main` is protected. Always branch (`feature/*`, `fix/*`, `refactor/*`, `chore/*`) and PR.

### Don't: scope with commas

GGA hook rejects `fix(skills,docs)`. Use a single scope per commit. If two scopes need changing, make two commits.

### Don't: skip the test plan

A PR without a test plan forces reviewers to guess what was verified. Always fill `## Test plan`, even if minimal.

---

## Quick Reference

| Task | Command |
|------|---------|
| Create PR | `gh pr create -t "type(scope): desc" -m "..."` |
| Draft PR | `gh pr create --draft` |
| Auto-fill from first commit | `gh pr create --fill-first` |
| Web editor | `gh pr create --web` |
| Add reviewer | `--reviewer user1,user2` |
| Add Copilot reviewer | `gh pr edit <n> --add-reviewer @copilot` |
| Add label | `--label bug,security` |
| Self-assign | `--assignee @me` |
| Link issue | `Closes #123` in body |
| Watch CI | `gh pr checks <num> --watch` |
| Squash merge | `gh pr merge <num> --squash --delete-branch` |
| Auto-merge note (2026) | Redundant — merge directly once reqs met. `--auto` → 422 if used before all reqs pass |
| Mark ready | `gh pr ready <num>` |
| Split large PR | `/chained-pr` skill |

---

## Resources

- [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
- [GitHub CLI Manual — gh pr create](https://cli.github.com/manual/gh_pr_create)
- [GitHub Docs — Best practices for pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/best-practices-for-pull-requests)
- [GitHub Docs — Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
- [Auto-merge behavior change 2026-03-25](https://github.com/orgs/community/discussions/190610)
