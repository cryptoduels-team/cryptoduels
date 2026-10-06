---
name: github-pr
description: >
  Create high-quality Pull Requests with conventional commits and proper descriptions.
  Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests.
metadata:
  author: gentleman-programming
  version: "1.9"
  gh_cli: ">=2.102.0"
verified: 2026-10-06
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

**Allowed scopes** (from `AGENTS.md`):

```
contracts  vault    resolver  worker   ws
frontend   lobby    games     wallet   shared    deploy
```

If your change does not fit one of those scopes, ask before inventing a new one.

**Commit attribution rule** (global `AGENTS.md`):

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

> **Native Stacked PRs (Jul 30, 2026)**: gh now ships a native stacked-PR workflow via the `gh-stack` extension. It supersedes manual `/chained-pr` for most workflows — branches are automatically linked and reviewed as a stack. Use `gh-stack` for stacked PRs; fall back to `/chained-pr` only when stack features conflict with review focus. See `references/push-rules-path-exceptions-in-rulesets-a.md` for details.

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

### Basic PR — body via `--body-file` (Windows Git Bash compatible)

> **gh ≥ 2.100: `-m` es `--milestone`.** Ya NO añade párrafos al body del PR (conflicto verificado en calle 2026-09-16). Para el body: escribe un fichero markdown y pásalo con `--body-file`. `--body "texto de una línea"` es válido para bodies cortos.

```bash
gh pr create \
  --title "feat(vault): add USDC deposit flow" \
  --body-file pr-body.md
```

Con el body en `pr-body.md`:

```markdown
## Summary
- Add USDC deposit accounting in DuelVault

## Changes
- DuelVault.deposit(): exact-amount transfer + balance update
- New Deposited event for off-chain indexing

## Test plan
- [x] Unit tests in test/vault/deposit.ts
- [x] Saigon dry-run with 1 USDC

Closes #42
```

> **Why not HEREDOC?** On Windows Git Bash, HEREDOC combined with `$(...)` and parentheses in the body is unreliable — the shell may fail to close the subshell or produce garbled output. A body file is portable and explicit. (`git commit -m` keeps working — the `-m` clash is only with `gh pr create`.)

### PR with many sections

Body en `pr-body.md` (mismo patrón `--body-file`):

```markdown
## Summary
- Add Higher/Lower as third instant game type

## Changes
- contracts/games/HigherLowerResolver.sol — VRF-driven resolution
- apps/worker: new game type in matchmaking
- apps/web/games/higher-lower: UI + animations

## Test plan
- [x] Hardhat tests including VRF callback paths
- [x] Worker vitest covers matchmaking enqueue
- [x] Saigon end-to-end duel verified

## On-chain impact
- New resolver, NO storage changes to existing contracts
- Operator role granted via setResolver(...)

## Risks / Rollback
- Rollback: redeploy previous resolver address in operator config (no storage migration needed)

Closes #87
```

```bash
gh pr create \
  --title "feat(games): add higher-lower resolver" \
  --body-file pr-body.md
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
  --body "- Reject VRF callbacks that arrive after the duel is closed" \
  --assignee @me \
  --reviewer teammate1,teammate2 \
  --label "bug,security"
```

### Auto-merge: behavioral change (2026-03-25, BREAKING)

gh CLI no longer allows enabling auto-merge until **ALL** required checks have passed.
Previously you could enable auto-merge preemptively; now the button is disabled until every CI check is green.

**Impact**: do not rely on auto-merge being available before CI passes. Wait for checks, then merge.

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

### Copilot code review — customization & config (Jul 17, 2026)

Copilot code review now supports **customization and configurability** improvements. Reviewers can configure review parameters via `--context`, `--ruleset`, and custom review prompts through the PR review template. Useful for CryptoDuels: create a review rule set that enforces GGA rules (security headers, CSP, WS validation) as part of every PR review.

### Read repo files without cloning (gh CLI ≥ 2.95.0)

New preview commands let agents inspect repository content without a full checkout:

```bash
# Read a single file to stdout
gh repo read-file README.md --repo crypto-duels/cryptoduels

# Read from a specific branch, tag, or commit
gh repo read-file contracts/Vault.sol --ref feat/vault-upgrade --repo crypto-duels/cryptoduels

# Write to disk (use --clobber to overwrite)
gh repo read-file packages/shared/types.ts --output ./types.ts --repo crypto-duels/cryptoduels

# List directory entries
gh repo read-dir apps/web/src/wallet --repo crypto-duels/cryptoduels

# Scriptable output
gh repo read-file contracts/Vault.sol --json path,object,oid --repo crypto-duels/cryptoduels
```

Both commands default to the repository's default branch, accept `--ref` to target any branch/tag/commit, and support `--json`, `--jq`, and `--template` for scripting. Useful for pre-flight checks before creating a PR (e.g., reading CODEOWNERS, existing types, or config).

### Issue 2.0 — types, sub-issues, relationships (gh CLI ≥ 2.94.0)

GitHub's advanced issue features are now available in `gh issue`:

```bash
# Set issue type when creating
gh issue create --title "..." --type Bug

# Link sub-issues
gh issue edit 100 --add-sub-issue 123
gh issue create --parent 100

# Track blocking relationships
gh issue edit 123 --add-blocking 300
gh issue create --blocked-by 200
```

Issue types and sub-issues require GitHub.com or GHES 3.17+. Relationships require GHES 3.19+.

### GitHub Discussions (gh CLI ≥ 2.94.0, preview)

New `gh discussion` command set for working with GitHub Discussions:

```bash
gh discussion list            # list all discussions
gh discussion view 123 --comments   # view with comments
gh discussion create            # create a new discussion
gh discussion edit 123          # edit a discussion
gh discussion comment 123       # comment on a discussion
```

Preview — subject to change without notice.

### Copilot CLI in Actions — no PAT needed (Jul 2, 2026)

Copilot CLI can now run in GitHub Actions using the built-in `GITHUB_TOKEN` instead of a personal access token:

```yaml
jobs:
  copilot-review:
    permissions:
      contents: read
      copilot-requests: write  # required for Copilot CLI
    steps:
      - uses: actions/checkout@v4
      - name: Run Copilot CLI review
        run: copilot review --prompt "Check CSP headers"
```

**Impact**: no more PAT stored as `secrets.COPILOT_TOKEN`. The `GITHUB_TOKEN` is scoped to the repository, auto-rotated per-job, and auditable. Requires org-level policy "Allow use of Copilot CLI billed to the organization" enabled (default if existing "Copilot CLI" policy is enabled).

### Dependabot default package cooldown (Jul 14, 2026)

Dependabot now waits **3 days** after a new release before opening a version update PR. This default cooldown prevents merging compromised or broken releases the moment they ship. **Security updates still open immediately** — only version updates are delayed.

**CryptoDuels impact**: version bump PRs (e.g., `pnpm upgrade` for React, Next.js) will now take 3+ days to surface. If you need immediate updates, override with `cooldown` option in `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    # cooldown: 0  # opt out (not recommended for production)
    # cooldown: 7  # custom 7-day window
```

### gh skills — code review agent skill (v2.97.0, security-fixed in v2.102.0)

gh v2.97.0 introduces `gh skills preview` — a code review agent skill that can be invoked from the CLI. Combined with Copilot automations (see above), this enables comment-triggered review workflows.

```bash
# Preview available agent skills
gh skills preview

# Use in CI/CD alongside Copilot automations
gh pr edit <num> --add-reviewer @copilot
```

This complements the existing `/enterprise-review` workflow — use `gh skills` for lightweight automated checks and `/enterprise-review` for deep adversarial review.

> **Security**: GHSA-qcwj-mr2r-2cx7 (option injection via `gh skill search`) is fixed in v2.102.0+. Do not use `gh skill install` from search results on older versions.

---

## Security — gh CLI ≥ 2.102.0 (CRITICAL — update immediately)

**Minimum version bumped to `≥2.102.0`** due to a supply-chain security cluster in v2.102.0. All contributors MUST update before any PR workflow that downloads CI artifacts or verifies attestations.

### v2.102.0 — 4 CVEs (1 CRITICAL, 2 HIGH, 1 MEDIUM — actualizar a ≥2.102.0)

Released 2026-09-30. Fixes four security vulnerabilities that directly affect CI/CD pipelines using `gh` to download artifacts and verify attestations:

| CVE | Severity | Impact |
|-----|----------|--------|
| [GHSA-39wj-f2f4-978v](https://github.com/cli/cli/security/advisories/GHSA-39wj-f2f4-978v) | CRITICAL | Symlink attack via `gh release download`, `gh run download`, `gh repo read-file --output`, `gh attestation download` — remote content written to unintended local file when destination contained symbolic links |
| [GHSA-4mq3-hpgx-9cx8](https://github.com/cli/cli/security/advisories/GHSA-4mq3-hpgx-9cx8) | HIGH | Case-insensitive branch matching in `gh attestation verify` — an attestation from a branch whose name differs only in case could satisfy a policy |
| [GHSA-qcwj-mr2r-2cx7](https://github.com/cli/cli/security/advisories/GHSA-qcwj-mr2r-2cx7) | MEDIUM | Option injection via `gh skill search` — search results passed to `gh skill install` without separator could inject installer options |
| [GHSA-wjmr-j3rp-mh2g](https://github.com/cli/cli/security/advisories/GHSA-wjmr-j3rp-mh2g) | HIGH | Prefix match bypass in `gh attestation verify --signer-workflow` — only matched start of signing cert identity, allowing different workflow in same repo to pass |

**CryptoDuels supply chain impact**:

- **CI artifact download**: `gh run download` is used in PR workflows to pull build artifacts from previous steps. The symlink attack (GHSA-39wj-f2f4-978v) means a malicious commit could redirect downloads. **Never use `gh run download` in a context where untrusted content could be present.**
- **Attestation verification**: if you use `gh attestation verify` for SBOM or supply chain integrity, GHSA-4mq3-hpgx-9cx8 and GHSA-wjmr-j3rp-mh2g could bypass branch/workflow policies.
- **Skill installs**: `gh skill install` from search results is safe only on ≥2.102.0.

**Action**: `gh version` → must report ≥ 2.102.0. If not, update before any PR workflow.

### v2.101.0 — Linux package signing key rotation

gh v2.101.0 rotated the APT/RPM Linux package repository signing key (new PGP fingerprint: `7F38BBB59D064DBCB3D84D725612B36462313325`). Linux users who installed `gh` before 2026-04-08 and haven't refreshed their keyring may see update failures. Follow the [key rotation guidance](https://github.com/cli/cli/issues/13118). Windows/macOS/Homebrew users are unaffected.

Other v2.101.0 changes: `gh auth login`/`refresh` now copies OAuth device codes to clipboard by default; repository clones now use API SSH URLs.

### Historical — v2.97.0 (4 CVEs, superseded by v2.102.0)

gh v2.97.0 fixed 4 security vulnerabilities. These are **also fixed in v2.102.0** — no need to address separately once on ≥2.102.0:

| CVE | Severity | Impact |
|-----|----------|--------|
| GHSA-3m3g-3wcr-px46 | CRITICAL | Escape-sequence injection via `gh pr diff`, `gh release download`, `gh gist view`, `gh skills preview`, and others |
| GHSA-4fjg-2h4q-fwg3 | CRITICAL | URL path injection — values with URL path metacharacters could alter request paths |
| GHSA-cg6r-mpgc-h9mm | HIGH | Auth token leak — `gh auth status` prints a portion of the token |
| GHSA-mm27-mwq9-fr5g | HIGH | Attestation bypass — `gh attestation verify` builds matcher from `--signer-repo`/`--signer-workflow` without escaping regex metacharacters |

### v2.98.0 — CRITICAL: codespace port forward (CRITICO — actualizar inmediatamente)

gh v2.98.0 introduces a new security vulnerability affecting `gh codespace ports forward`:

| CVE | Severity | Impact |
|-----|----------|--------|
| GHSA-vfhh-p7hm-pxfh | CRITICAL | Forwarded port binds to all network interfaces by default, not just localhost. Users of `gh codespace ports forward` must update to v2.98.0 as soon as possible. |

Source: [GitHub Security Advisory](https://github.com/cli/cli/security/advisories/GHSA-vfhh-p7hm-pxfh)

---

## Features — gh CLI ≥ 2.102.0

### `gh pr checkout --worktree PATH` (v2.98.0)

Checkout a PR into a git worktree:

```bash
gh pr checkout 12 --worktree ../wt-feature
```

Useful for parallel review of stacked PRs in separate worktrees.

### `gh search issues --search-type semantic|hybrid` (v2.98.0)

Semantic and hybrid search for issues:

```bash
gh search issues --search-type semantic "memory leak in worker"
gh search issues --search-type hybrid "VRF callback timeout"
```

Useful for finding related issues or tracking PRs by semantic similarity.

---

## `gh pr attach` / `gh issue attach` — Local Media Upload (v2.99.0, fixed in v2.102.0)

Attach local images and videos directly to PRs, issues, and comments:

```bash
# Attach a screenshot to a PR body
gh pr edit 42 --body-file pr-body.md
gh pr comment 42 --body "QA visual check:" --attach ./screenshot.png

# Attach to an issue
gh issue comment 100 --attach ./repro-video.mp4

# Attach multiple files
gh pr comment 42 --attach ./before.png --attach ./after.png
```

**How it works**: `--attach` uploads the local file, rewrites Markdown image references to the uploaded URL, and appends the content to the target. Supports images (png, jpg, gif, webp) and videos (mp4, mov, webm).

**CryptoDuels use case**: Attach QA visual evidence (screenshots, screen recordings) directly to PRs during `/enterprise-review` or `/qa-visual` runs. No need to upload to external hosting — the media lives in the GitHub comment permanently.

> **Note**: `--attach` is available on `gh pr comment`, `gh issue comment`, `gh pr edit`, and `gh issue edit`. Not available on `gh pr create` — attach after creation.

> **v2.102.0 fix**: `ghu_` tokens are now allowed for supported actors to attach files ([#14516](https://github.com/cli/cli/pull/14516)).

---

## `gh issue develop --worktree` — Issue Branch Worktree (v2.99.0)

Create a branch from an issue and check it out into a git worktree in one step:

```bash
# Create branch from issue and checkout into worktree
gh issue develop 100 --checkout --worktree ../wt-issue-100

# Combined with PR workflow
gh issue develop 100 --checkout --worktree ../wt-feature
# ... work on feature ...
gh pr create --title "feat(worker): fix VRF callback race"
```

**CryptoDuels use case**: When tackling issues from the backlog, spin up isolated worktrees instantly. Combined with `gh pr checkout --worktree`, enables parallel review of stacked PRs without branch-switching friction.

> Fuente: [gh CLI v2.99.0](https://github.com/cli/cli/releases/tag/v2.99.0)

---

## `gh config set api_host` — Experimental API Host Routing (v2.100.0)

Route `gh` API requests to a specific host (experimental):

```bash
# Point gh to a custom GitHub Enterprise instance
gh config set api_host github.mycompany.com

# Reset to default
gh config unset api_host
```

**CryptoDuels impact**: Primarily useful for enterprise/GHES environments. If CryptoDuels ever migrates to a private GitHub instance, this enables seamless `gh` CLI routing without environment variable hacks.

> Fuente: [gh CLI v2.100.0](https://github.com/cli/cli/releases/tag/v2.100.0)

---

## `gh webhook` — Official Webhook Extension (v2.100.0)

`gh webhook` is now an officially supported extension for managing GitHub webhooks:

```bash
# List webhooks for the repo
gh webhook list

# Create a webhook
gh webhook create --url https://worker.cryptoduels.com/webhook --events push,pull_request
```

**CryptoDuels use case**: Manage worker webhook configuration for GitHub events (CI triggers, deploy hooks) directly from the CLI without navigating the GitHub UI.

> Fuente: [gh CLI v2.100.0](https://github.com/cli/cli/releases/tag/v2.100.0)

---

## Reference material

El contenido de profundidad de este documento vive en [`references/push-rules-path-exceptions-in-rulesets-a.md`](references/push-rules-path-exceptions-in-rulesets-a.md): Push Rules — Path Exceptions in Rulesets (Aug 25, 2026), Native Stacked PRs (Jul 30, 2026 — supersedes manual /chained-pr), Copilot Cloud Agent Automations via Comments (Aug 3, 2026), Auto-merge in 2026 (BREAKING CHANGE), CODEOWNERS Quirk, Commands Cheat Sheet, Anti-Patterns, Quick Reference, Resources.
