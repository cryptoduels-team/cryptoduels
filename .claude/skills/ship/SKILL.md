---
name: ship
description: >-
  Automated shipping pipeline — merge base, run tests, check review gate,
  push, and create PR. Non-interactive by default: only stops for merge
  conflicts, test failures, or missing review on large diffs (>100 lines).
  Use as /ship [--skip-review] [--draft] [--no-push].
version: 1.0.0
trigger: "cuando hagas ship, publiques rama, crees PR, o quieras publicar cambios"
scope: all
auto_invoke: false
allowed-tools:
  - Bash
  - Read
  - Glob
  - Grep
  - Agent
  - TodoWrite
cross-references:
  - enterprise-review
  - qa-visual
metadata:
  filePattern: null
  bashPattern: "ship|/ship"
---

# Ship

Automated, non-interactive shipping pipeline. Merges base, runs tests, checks review status, pushes, and creates PR.

## Design Principle

**Non-interactive by default.** The pipeline only stops for:
- Merge conflicts (cannot auto-resolve)
- Test failures (must be fixed)
- No prior review + diff > 100 lines (safety gate)

Everything else proceeds automatically.

## Flags

| Flag | Effect |
|------|--------|
| `--skip-review` | Skip the review gate entirely |
| `--draft` | Create PR as draft |
| `--no-push` | Stop after tests, don't push or create PR |

## Pipeline

### Step 1: Pre-flight

```bash
# Verify not on main
git branch --show-current  # STOP if "main"

# Status check
git status
git diff --stat

# Review readiness (Engram)
# Query: review/{branch-name}/state
# Display Review Readiness Dashboard if available
```

**Outputs**: branch name, clean/dirty status, file change count, review status

### Step 2: Merge Base

```bash
git fetch origin main
git merge origin/main
```

| Result | Action |
|--------|--------|
| Clean merge | Continue |
| Conflicts | **STOP** — list conflicting files, ask user to resolve |
| Already up-to-date | Continue |

### Step 3: Tests

Run tests ONLY for packages with changes:

```bash
# Detect changes
git diff --name-only origin/main...HEAD
```

| Package | Condition | Command | On Failure |
|---------|-----------|---------|------------|
| `contracts/` | Files changed in contracts/ | `cd contracts && npx hardhat test` | **STOP** |
| `apps/web/` | Files changed in apps/web/ | `cd apps/web && npm run build` | **STOP** |
| `apps/worker/` | Files changed in apps/worker/ | `cd apps/worker && npm run build` | **STOP** |
| `packages/shared/` | Files changed in packages/shared/ | Run all downstream tests | **STOP** |

**Timeout**: 5 minutes per test suite. If timeout → **STOP** with warning.

### Step 3b: Dependency Audit

```bash
npm audit --audit-level=high
```

| Result | Action |
|--------|--------|
| No high/critical vulnerabilities | Continue |
| High/critical found with fix available | `npm audit fix`, re-run tests if package.json changed |
| High/critical found, no auto-fix | **WARN** — list vulnerabilities, continue (note in PR body) |

### Step 4: Review Gate

Query Engram for `review/{branch-name}/state`:

| Review Status | Diff Size | Action |
|---------------|-----------|--------|
| CLEARED on current HEAD | Any | Continue (show dashboard) |
| CLEARED but stale (HEAD changed) | Any | WARN — "Review is stale, N commits since", continue |
| NOT RUN | ≤ 100 lines | WARN — "No review, small diff", continue |
| NOT RUN | > 100 lines | **STOP** — "Run `/enterprise-review` first" |
| `--skip-review` flag | Any | Skip (note in PR body) |

### Step 5: Push

```bash
git push -u origin {branch-name}
```

| Result | Action |
|--------|--------|
| Success | Continue |
| Rejected (behind remote) | `git pull --rebase origin {branch}` then retry once |
| Auth failure | **STOP** — ask user to check credentials |

### Step 6: Create PR

```bash
gh pr create --title "{title}" --body "{body}"
```

If `--draft` flag: add `--draft` to command.

#### Title Generation

Auto-generate from commits:
- Single commit → use commit message
- Multiple commits → summarize scope (e.g., "feat(contracts): add VRF integration + resolver tests")
- Keep under 70 characters

#### PR Body Template

```markdown
## Summary
{auto-generated from commit messages — 1-3 bullet points}

## Test Results
| Suite | Status | Duration |
|-------|--------|----------|
| Contracts | {PASS/FAIL/SKIP} | {time} |
| Frontend | {PASS/FAIL/SKIP} | {time} |
| Worker | {PASS/FAIL/SKIP} | {time} |
| Dep Audit | {PASS/WARN/SKIP} | {count if issues} |

## Review Status
{One of:}
- Enterprise Review: R1-R3 CLEARED ({date}, commit {sha7})
- Enterprise Review: STALE (reviewed {sha7}, current {sha7})
- Enterprise Review: NOT RUN (--skip-review)
- Enterprise Review: NOT RUN (small diff, {N} lines)

## QA Visual
{If available from Engram:}
- Score: {N}/100 ({STATUS})
{If not available:}
- Not run

---
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

### Pipeline Summary

After completion, display:

```
+====================================================================+
|                        SHIP SUMMARY                                 |
+====================================================================+
| Branch: {branch}                                                    |
| Commits: {N}                                                        |
+--------------------------------------------------------------------+
| Step              | Status    | Details                              |
|-------------------|-----------|--------------------------------------|
| Pre-flight        | PASS      | {branch}, {N} files changed          |
| Merge base        | PASS      | Up to date / merged {N} commits      |
| Tests: contracts  | PASS/SKIP | {duration or "no changes"}           |
| Tests: web        | PASS/SKIP | {duration or "no changes"}           |
| Tests: worker     | PASS/SKIP | {duration or "no changes"}           |
| Dep audit         | PASS/WARN | {details}                            |
| Review gate       | PASS/WARN | {status}                             |
| Push              | PASS      | {remote URL}                         |
| PR created        | PASS      | {PR URL}                             |
+====================================================================+
```

## Error Recovery

| Error | Recovery |
|-------|----------|
| Merge conflict | Show files, ask user to resolve, then `/ship` again |
| Test failure | Show failure output, user fixes, then `/ship` again |
| Push rejected | Auto-rebase once, if still fails → STOP |
| PR creation fails | Show error, suggest manual `gh pr create` |
| Engram unavailable | Skip review check, WARN in output |

## Integration

- **enterprise-review**: Ship checks review status via Engram. Run `/enterprise-review` before `/ship` for full coverage.
- **qa-visual**: Ship includes QA Visual results in PR body if available. Run `/qa-visual` before `/ship` for visual verification.
- **Fix-First**: Review findings that were auto-fixed are reflected in the review status stored in Engram.

## Conventions

- Uses `gh` CLI for PR creation (not GitHub API directly)
- Conventional Commits for PR title generation
- Scopes from CLAUDE.md: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`
- PR body always ends with Claude Code attribution
- NEVER force-push — if push is rejected, rebase and retry once
