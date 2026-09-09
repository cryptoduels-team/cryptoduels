# Hooks Inventory

> **Estado (2026-09-09):** OpenCode fue desinstalado (proyecto + global). El plugin
> `hooks-bridge` y los hooks que este documento describe son HISTÓRICOS. Su cobertura
> (file-guard, destructive-command-guard, permission layer) quedó registrada aquí como
> referencia; en Pi la protección equivalente viven en las skills + políticas de runtime.

> Single source of truth for every enforcement hook in this repo.
> Last verified: 2026-08-31 (alfred-dev secret-pattern port +12 rules; audit `audit/opencode-hooks-audit`).

## 1. OpenCode plugin — `.opencode/plugins/hooks-bridge/`

Registered in `opencode.json` → `plugin`. Runs only on agent tool calls
(humans bypass it). Router: `edit`/`write`/`apply_patch` → pre/post-edit,
`bash` → pre/post-bash (with `git commit` → pre-commit, `npm|yarn` → pre-npm).

Security guards (`isSecurityGuard: true`) fail **closed** on exception or
timeout; the rest fail **open**. Post-edit/post-bash never block — warn
signals are delivered through `client.app.log` (SDK) plus stderr JSON logs.

| Hook | Events | Action | Guard | Detects |
|------|--------|--------|-------|---------|
| secrets-guard | pre-edit | deny | yes | private keys, AWS/GitHub tokens (ghp_, github_pat_), Anthropic/OpenAI sk- keys, Slack tokens+webhooks, Discord webhooks, Google AIza, SendGrid SG., PEM blocks, JWTs, credential-bearing connection strings, password/secret assignments, dynamic eval, innerHTML |
| destructive-command-guard | pre-bash | deny | yes | rm -rf /, force-push main, fork bombs, destructive node/python/ruby eval, sync fs mutation |
| git-conventions-guard | pre-bash, pre-commit, pre-npm | deny | yes | push to main/master, npm/yarn (use pnpm), non-conventional commit msg |
| file-guard | pre-edit | deny | yes | .env, solcInputs, private-key/keystore paths, build artifacts |
| solidity-guard | pre-edit, post-edit | deny+warn | yes | unlimited approve (MaxUint256), Math.random/block.timestamp as seed |
| code-hygiene | post-edit | warn | no | console.log, debugger, forwardRef, TODO w/o issue, >400 lines (advisory) |
| design-tokens | post-edit | warn | no | hex color literals, casino terminology |
| format-on-save | post-edit | allow | no | runs `biome check --write` / `solhint` (best-effort) |
| commit-quality | pre-commit | deny | no | pnpm audit moderate, biome lint --staged |
| solidity-compile-check | post-edit | warn | no | hardhat compile failure |
| output-secrets-scanner | post-bash | warn | no | secrets printed in command output |
| auto-test-runner | post-edit | allow | no | runs vitest for edited file's test (advisory — result never blocks) |
| dependency-watch | post-edit | warn | no | package.json dep count notice |
| evidence-guard | post-bash | allow | no | appends test/build commands to .opencode/evidence.json (no consumer) |
| shared-types-change | post-edit | warn | no | packages/shared edits notice |

## 2. Git hooks — `scripts/hooks/*.sh` (simple-git-hooks, installed via `postinstall`)

Run on every `git` invocation (agent + humans). Wrappers live in the git
common dir; `install-hooks.mjs` skips worktrees (hooks already active there).

| Hook | Chain |
|------|-------|
| pre-commit | PATH bootstrap → skip/only/todo policy → storage-drift gate → Solhint+Aderyn (staged .sol) → GGA review → TruffleHog (staged, verified only) |
| pre-push | PATH bootstrap → F3-G7 file-size gate (differential, >400 LoC) → Semgrep (security-audit + smart-contracts) → TruffleHog (worktree) |
| commit-msg | PATH bootstrap → commitlint (conventional types + project scopes) |
| post-merge | PATH bootstrap → pnpm install when lockfile/package.json changed |

## 3. Permission layer — `opencode.json` → `permission`

`rm -rf`, `dd if=`, `mkfs`, `format`, `chmod 777`, `sudo` require approval
before bash execution. Complements destructive-command-guard at the runtime
layer (defense in depth).

## Known gaps (surfaced by the 2026-08-27 audit, deferred by decision)

- `auto-test-runner` discards its vitest result (latency without signal).
- `evidence-guard` writes a file no consumer reads; its stale `.gitignore`
  entry pointing to the old `.claude/` path was removed together with the
  Claude Code uninstall (2026-09-09).
- `file-guard` anchored patterns (`^\.env`, `^node_modules/`) assume relative
  paths — unverified against absolute-path tool args.
