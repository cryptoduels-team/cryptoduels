---
name: github-pr
description: >
  Create high-quality Pull Requests with conventional commits and proper descriptions.
  Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests.
metadata:
  author: gentleman-programming
  version: "1.1"
  verified: 2026-05-01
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

## Critical Patterns

### PR Title = Conventional Commit

```
<type>(<scope>): <short description>

feat     New feature                fix      Bug fix
docs     Documentation              refactor Code refactoring
test     Adding tests               chore    Maintenance
perf     Performance improvement    ci       CI/CD changes
build    Build system               style    Formatting only
```

> **Squash merge gotcha (2026)**: in CryptoDuels we squash-merge. The PR title becomes the commit on `main`, so it MUST follow Conventional Commits — that is what the changelog and `git bisect` will see.
>
> **Single-commit edge case**: if your branch has exactly one commit, GitHub may use the commit message instead of the PR title. Make BOTH conform, or squash locally before pushing.

### PR Description Structure

```markdown
## Summary
- 1-3 bullets: WHAT changed and WHY (motivation, not restating the diff)

## Changes
- Specific changes, grouped if multiple files

## Testing
- [ ] Unit/integration tests added or updated
- [ ] Manual testing done (describe how)
- [ ] Saigon testnet verified (if contracts changed)

## Risks / Notes
- Anything reviewers should look hard at, dependencies on other PRs, follow-ups

Closes #123
```

If the PR is UI-only, add a `## Screenshots` section. If it touches contracts, add `## On-chain impact` (storage layout, upgrade safety, gas).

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

### Basic PR Creation

```bash
gh pr create \
  --title "feat(vault): add USDC deposit flow" \
  --base main \
  --body "## Summary
- Add USDC deposit accounting in DuelVault

## Changes
- DuelVault.deposit(): exact-amount transfer + balance update
- New Deposited event for off-chain indexing

## Testing
- [x] Unit tests in test/vault/deposit.ts
- [x] Saigon dry-run with 1 USDC

Closes #42"
```

### PR with HEREDOC (multi-section description)

```bash
gh pr create --title "feat(games): add higher-lower resolver" --body "$(cat <<'EOF'
## Summary
- Add Higher/Lower as third instant game type

## Changes
- contracts/games/HigherLowerResolver.sol — VRF-driven resolution
- apps/worker: new game type registration in matchmaking
- apps/web/games/higher-lower: UI + animations

## Testing
- [x] Hardhat tests including VRF callback paths
- [x] Worker vitest covers matchmaking enqueue
- [x] Saigon end-to-end duel verified

## On-chain impact
- New resolver, NO storage changes to existing contracts
- Operator role granted via setResolver(...)

Closes #87
EOF
)"
```

### Draft PR (work in progress, no review yet)

```bash
gh pr create --draft \
  --title "feat(ws): scaffold heartbeat protocol" \
  --body "WIP — opening early to get feedback on the message envelope."
```

### PR with reviewers, labels, assignee

```bash
gh pr create \
  --title "fix(resolver): guard late VRF callbacks" \
  --body "..." \
  --assignee @me \
  --reviewer teammate1,teammate2 \
  --label "bug,security"
```

### Auto-fill from commits/branch (quick PRs)

```bash
# --fill           : title + body from the most recent commit
# --fill-first     : title + body from the FIRST commit on the branch (often more meaningful for atomic-commit branches)
# --fill-verbose   : adds full commit log to the body
gh pr create --fill-first
```

Use `--fill-first` only when your first commit message is already a clean conventional commit. For most PRs, write the title/body explicitly.

---

## Auto-merge in 2026 (BREAKING CHANGE)

GitHub changed auto-merge behavior on **2026-03-25**: you can no longer enable auto-merge until ALL PR requirements (required checks, approvals, CODEOWNERS reviews) are already met. The API now returns HTTP 422 if you try to enable it earlier.

```bash
# Old workflow (broken since 2026-03-25):
gh pr create ... && gh pr merge --auto --squash    # 422 if checks/reviews not yet green

# New workflow:
gh pr create ...                                    # open PR
# wait for CI green + required reviews (or push fixes until they are)
gh pr merge --auto --squash                         # NOW you can enable auto-merge
```

In CryptoDuels, the practical sequence is:

1. `gh pr create ...`
2. Run `/enterprise-review` and address findings.
3. Wait until checks pass and required reviewers approve.
4. `gh pr merge --auto --squash --delete-branch`

> Tip: `gh pr checks --watch` blocks the terminal until all checks finish. Useful right before enabling auto-merge.

---

## CODEOWNERS Quirk

If a CODEOWNER opens a PR, their own approval does NOT count — they still need an approval from another codeowner (or someone on the bypass list of the ruleset). If you are the only codeowner for a path you are changing, request a non-codeowner reviewer explicitly via `--reviewer` or migrate the rule to a Ruleset with a bypass list.

---

## Commands Cheat Sheet

```bash
# Create
gh pr create --title "..." --body "..." --base main
gh pr create --draft --fill-first
gh pr create --web                    # open browser editor

# Inspect
gh pr status                          # PRs assigned to / opened by you
gh pr view <num>                      # details
gh pr diff <num>                      # full diff
gh pr checks <num> --watch            # block until CI finishes

# Edit
gh pr edit <num> --add-reviewer user1,user2
gh pr edit <num> --add-label needs-review
gh pr edit <num> --title "..." --body "..."

# Merge
gh pr merge --squash --delete-branch          # immediate squash merge
gh pr merge --auto --squash --delete-branch   # auto-merge once requirements met
gh pr ready <num>                             # mark draft as ready for review
```

---

## Anti-Patterns

### Don't: vague titles

```bash
# Bad
gh pr create --title "fix bug"
gh pr create --title "update stuff"

# Good — type, scope, action, target
gh pr create --title "fix(resolver): reject VRF callback when duel is not ACTIVE"
```

### Don't: giant PRs

A 2000-line PR across 50 files will not get a real review. Split by layer or by feature step:

```
PR 1: feat(contracts): add HigherLowerResolver
PR 2: feat(worker): wire resolver into matchmaking
PR 3: feat(frontend): add higher-lower UI
```

### Don't: empty or restating-the-diff descriptions

```bash
# Bad
--body "Added a thing"
--body "Changed DuelVault.sol"        # the diff already says this

# Good — explain WHY
--body "## Summary
- Tighten deposit accounting to prevent double-counting on retried txs

## Changes
- Idempotency key on Deposited events
- Worker now de-duplicates by (txHash, logIndex)

Closes #142"
```

### Don't: AI attribution in commits or PR body

CryptoDuels rule (global `CLAUDE.md`): NEVER add `Co-Authored-By: Claude` or similar. Conventional Commits only.

### Don't: commit directly to `main`

`main` is protected. Always branch (`feature/*`, `fix/*`, `refactor/*`, `chore/*`) and PR.

---

## Quick Reference

| Task | Command |
|------|---------|
| Create PR | `gh pr create -t "type(scope): desc" -b "..."` |
| Draft PR | `gh pr create --draft` |
| Auto-fill from first commit | `gh pr create --fill-first` |
| Web editor | `gh pr create --web` |
| Add reviewer | `--reviewer user1,user2` |
| Add label | `--label bug,security` |
| Self-assign | `--assignee @me` |
| Link issue | `Closes #123` in body |
| Watch CI | `gh pr checks <num> --watch` |
| Squash merge | `gh pr merge --squash --delete-branch` |
| Auto-merge (2026) | `gh pr merge --auto --squash` (only AFTER reqs met) |
| Mark ready | `gh pr ready <num>` |

---

## Resources

- [Conventional Commits](https://www.conventionalcommits.org/)
- [GitHub CLI Manual — gh pr create](https://cli.github.com/manual/gh_pr_create)
- [GitHub Docs — Best practices for pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/best-practices-for-pull-requests)
- [Auto-merge behavior change 2026-03-25](https://github.com/orgs/community/discussions/190610)
