# github-pr — reference material

## Push Rules — Path Exceptions in Rulesets (Aug 25, 2026)

GitHub Rulesets now support **path exceptions** for push rules (public preview). Two rules support exceptions:

- **Restrict file paths**: block a file type globally while allowing it at specific paths
- **Restrict file size**: enforce a size limit while exempting paths that already exceed it

Useful for CryptoDuels: exempt generated files (e.g., `packages/shared/generated/*`) from size/extension rules, or block `.jar` files everywhere except `gradle/wrapper/`.

> Pattern syntax and full list: [Available rules for rulesets](https://docs.github.com/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
> Fuente: [GitHub Blog — Push rules in rulesets now support path exceptions](https://github.blog/changelog/2026-08-25-push-rules-in-rulesets-now-support-path-exceptions/)

---

## Native Stacked PRs (Jul 30, 2026 — supersedes manual /chained-pr)

GitHub now ships **native stacked pull requests** in public preview. This is a GitHub-native feature, NOT a third-party tool.

```bash
# Install the CLI extension
gh extension install github/gh-stack
```

**How it changes the workflow:**

1. Create a PR on a branch (as usual)
2. Create additional branches/PRs on top — each targets the layer below it
3. Review each layer independently via the **stack map** at the top of each PR
4. Merge the latest ready PR to land it AND all unmerged layers below in one click

**CryptoDuels impact:**
- The `/chained-pr` skill still works for manual splitting, but native stacks are preferred for multi-layer changes
- Stack maps show how each PR fits into the larger change
- Existing branch protections and required checks apply per-layer
- Merge queue support rolling out progressively

> **When to use native stacks vs /chained-pr**: Use native stacks when layers have natural ordering dependencies (e.g., contracts → worker → frontend). Use `/chained-pr` for independent parallel changes or when the extension is unavailable.

---

## Copilot Cloud Agent Automations via Comments (Aug 3, 2026)

You can now trigger **Copilot cloud agent automations** by commenting on issues or PRs.

**Common use cases for CryptoDuels:**
- `@copilot generate docs for this change` — auto-generates/updates documentation based on the PR diff
- `@copilot investigate this error` — triggers investigation of stack traces or error logs on an issue
- `@copilot create follow-up tasks` — automatically creates follow-up issues for refactoring or tech debt

**Setup**: Repository → Agents tab → Automations in sidebar → configure trigger comment text.

Available for Copilot Pro, Pro+, Max, Business, and Enterprise users.

---

## Auto-merge in 2026 (BREAKING CHANGE)

GitHub changed auto-merge behavior on **2026-03-25**: you can no longer enable auto-merge until ALL PR requirements (required checks, approvals, CODEOWNERS reviews) are already met. The API returns HTTP 422 if you try to enable it earlier.

```bash
# Old workflow (broken since 2026-03-25):
gh pr create ... && gh pr merge --auto --squash    # 422 if checks/reviews not yet green

# New workflow:
gh pr create ...                                    # open PR
# wait for CI green + required reviews
gh pr merge --auto --squash                         # NOW you can enable auto-merge
```

CryptoDuels sequence:

1. `gh pr create ...`
2. Run `/enterprise-review` and address findings.
3. Wait until checks pass and required reviewers approve.
4. `gh pr merge --auto --squash --delete-branch`

> Tip: `gh pr checks --watch` blocks the terminal until all checks finish. Useful right before enabling auto-merge.

---

## CODEOWNERS Quirk

If a CODEOWNER opens a PR, their own approval does NOT count — they still need an approval from another codeowner (or someone on the bypass list of the ruleset). If you are the only codeowner for a path you are changing, request a non-codeowner reviewer explicitly via `--reviewer` or migrate the rule to a Ruleset with a bypass list.

---

### Copilot code review — effort levels (GA Aug 7)

Copilot code review's **Low** and **Medium** effort levels are now renamed to **Lite** and **Balanced**:
- **Lite** — focused feedback, use for routine changes (small fixes, docs, refactor)
- **Balanced** — deeper analysis with higher-reasoning model, use for complex logic, security-sensitive code, or cross-service changes

Effort level choice is per-review and does not affect the default. Organization admins can set a default that repositories inherit (Org settings → Copilot → Copilot code review). Copilot labels each review with the effort level used, visible in the timeline event and PR overview comment.

This is GA — available on Copilot Pro, Pro+, Max, Business, and Enterprise plans.

### GitHub Code Quality — no automatic Copilot reviewer config (Aug 7)

Enabling GitHub Code Quality no longer creates or modifies a ruleset that automatically requests Copilot code review. Previously, enabling Code Quality on GitHub Team or Enterprise Cloud created a ruleset named `Code Quality Copilot review for default branch` with automatic review enabled. If you previously had that ruleset, it still exists but with the three settings **disabled**:
- **Automatically request Copilot code review** — OFF
- **Review new pushes** — OFF
- **Review draft pull requests** — OFF

If you want Copilot reviews automatic again, configure it manually via a ruleset. See the [configuring automatic code review by Copilot](https://docs.github.com/copilot/how-tos/copilot-on-github/set-up-copilot/configure-automatic-review#configuring-automatic-code-review-for-a-single-repository) docs.

> **CryptoDuels impact**: If the repo has Code Quality enabled (e.g., via enterprise templates), Copilot is NOT automatically requested. Use `gh pr edit <n> --add-reviewer @copilot` or a ruleset to add it explicitly.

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
gh repo read-file <path> --repo <org/repo>  # read file without cloning (≥2.95.0)
gh repo read-dir <path> --repo <org/repo>   # list dir without cloning (≥2.95.0)

# Edit
gh pr edit <num> --add-reviewer user1,user2
gh pr edit <num> --add-reviewer @copilot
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

CryptoDuels rule (global `AGENTS.md`): NEVER add `Co-Authored-By: Claude` or similar. Conventional Commits only.

### Don't: commit directly to `main`

`main` is protected and `hooks-guard` denies pushing to it. Always branch (`feat/*`, `fix/*`, `refactor/*`, `chore/*` — the prefixes the real branches use) and open a PR.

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
| Squash merge | `gh pr merge --squash --delete-branch` |
| Auto-merge (2026) | `gh pr merge --auto --squash` (only AFTER reqs met) |
| Mark ready | `gh pr ready <num>` |
| Split large PR | `/chained-pr` skill or native `gh-stack` |
| Read file (no clone) | `gh repo read-file <path> --repo <org/repo>` (≥2.95.0) |
| Issue sub-issue | `gh issue edit <n> --add-sub-issue <m>` (≥2.94.0) |
| Issue blocked-by | `gh issue create --blocked-by <n>` (≥2.94.0) |
| Discussion list | `gh discussion list` (≥2.94.0, preview) |
| Agent skills | `gh skills preview` (≥2.97.0) |
| Stacked PRs | `gh extension install github/gh-stack` (≥2.97.0) |
| PR worktree checkout | `gh pr checkout <n> --worktree <path>` (≥2.98.0) |
| Semantic issue search | `gh search issues --search-type semantic` (≥2.98.0) |
| Attach media to PR/issue | `gh pr comment <n> --attach ./file.png` (≥2.99.0) |
| Issue branch + worktree | `gh issue develop <n> --checkout --worktree <path>` (≥2.99.0) |
| Custom API host | `gh config set api_host <host>` (≥2.100.0, experimental) |
| Webhook management | `gh webhook list/create` (≥2.100.0, extension) |

---

## Resources

- [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
- [GitHub CLI Manual — gh pr create](https://cli.github.com/manual/gh_pr_create)
- [GitHub Docs — Best practices for pull requests](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/best-practices-for-pull-requests)
- [GitHub Docs — Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
- [Auto-merge behavior change 2026-03-25](https://github.com/orgs/community/discussions/190610)
- [gh CLI v2.95.0 — repo read-file / read-dir](https://github.com/cli/cli/releases/tag/v2.95.0)
- [gh CLI v2.94.0 — Issue 2.0 & gh discussion](https://github.com/cli/cli/releases/tag/v2.94.0)
- [gh CLI v2.97.0 — 4 security fixes + stacked PRs + gh skills](https://github.com/cli/cli/releases/tag/v2.97.0)
- [Stacked PRs public preview — Jul 30](https://github.blog/changelog/2026-07-30-stacked-pull-requests-are-now-in-public-preview/)
- [Copilot automations via comments — Aug 3](https://github.blog/changelog/2026-08-03-trigger-copilot-automations-with-comments/)
- [Copilot code review customization — Jul 17](https://github.blog/changelog/2026-07-17-copilot-code-review-customization-and-configurability-improvements/)
- [Dependabot default package cooldown — Jul 14](https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown/)
- [Copilot code review effort levels GA — Aug 7](https://github.blog/changelog/2026-08-07-copilot-code-review-effort-levels-are-generally-available/)
- [GitHub Code Quality no longer auto-adds Copilot reviewer — Aug 7](https://github.blog/changelog/2026-08-07-github-code-quality-no-longer-adds-copilot-as-a-reviewer/)
- [Set PR limits at org level — Aug 6](https://github.blog/changelog/2026-08-06-set-pull-request-limits-at-the-organization-level/)
- [MCP allowlists in enterprise managed settings — Aug 6](https://github.blog/changelog/2026-08-06-mcp-allowlists-in-enterprise-managed-settings/)
- [gh CLI v2.98.0 — CRITICAL codespace CVE + worktree + semantic search](https://github.com/cli/cli/releases/tag/v2.98.0)
- [GHSA-vfhh-p7hm-pxfh — codespace port forward](https://github.com/cli/cli/security/advisories/GHSA-vfhh-p7hm-pxfh)
- [gh CLI v2.99.0 — attach media + issue develop worktree](https://github.com/cli/cli/releases/tag/v2.99.0)
- [gh CLI v2.100.0 — api_host routing + gh webhook extension](https://github.com/cli/cli/releases/tag/v2.100.0)
- [Push rules path exceptions — Aug 25](https://github.blog/changelog/2026-08-25-push-rules-in-rulesets-now-support-path-exceptions/)
- [gh pr checkout --worktree (PR #13946)](https://github.com/cli/cli/pull/13946)
- [gh search issues --search-type (PR #14006)](https://github.com/cli/cli/pull/14006)
