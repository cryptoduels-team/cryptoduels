# Hooks Inventory — CryptoDuels

Total: 37 hook scripts (35 .sh + 2 .mjs) + 1 lib + 4 test files + 1 guard-rules.json = 43 files

## How hooks work in OpenCode

OpenCode does NOT have native hooks. A plugin (`claude-hooks-bridge.ts`) maps
Claude Code hook events to OpenCode tool events and executes hooks via the
hooks-bridge plugin (`.opencode/plugins/hooks-bridge/`).

Events mapped:
- `tool.execute.before` (bash) → PRE_BASH_HOOKS (block mode)
- `tool.execute.before` (bash, "git commit") → PRE_GIT_COMMIT_HOOKS (block mode)
- `tool.execute.before` (bash, "npm|yarn") → PRE_NPM_YARN_HOOKS (block mode)
- `tool.execute.before` (edit|write) → PRE_EDIT_HOOKS (block mode)
- `tool.execute.after` (edit|write) → POST_EDIT_HOOKS (warn mode)

Hooks NOT wired in the bridge (orphaned / Claude Code only):
- file-guard.sh, enforce-skills-reminder.sh, scope-drift.sh,
  skill-sync-reminder.sh, notify-stop.sh, convention-reminder.sh,
  auto-test-runner.sh, shared-types-change.sh, session-start-context.sh,
  output-secrets-scanner.sh, identity-reinjection.sh, file-size-guard.sh,
  agentation-check.sh, evidence-guard.mjs, dependency-watch.mjs

## Library

| File | Purpose |
|------|---------|
| `lib/emit.sh` | JSON emit functions: `hook_emit_warning`, `hook_emit_deny`, `hook_emit_rewrite`. Sourced by all hooks. |

## Pre-Edit Hooks (block mode — runs before Write/Edit)

| # | File | Event | Purpose |
|---|------|-------|---------|
| 1 | `security-gate.sh` | PreToolUse(Write\|Edit) | Warns about hardcoded API keys, private keys (64 hex), eval() with dynamic content, innerHTML, weak hashes for passwords, API keys in URLs. |

## Pre-Bash Hooks (block mode — runs before Bash)

| # | File | Event | Purpose |
|---|------|-------|---------|
| 2 | `bash-pretool-guard.sh` | PreToolUse(Bash) | Unified guard: blocks destructive commands (rm -rf root, force push main, hard reset, fork bombs, npm publish), branch name validation on push, rtk rewrite for output compression. Loads rules from `guard-rules.json`. |
| 3 | `inline-eval-guard.sh` | PreToolUse(Bash) | Blocks destructive code in inline eval invocations (node -e, sh -c, python -c, etc.). Checks for rmSync, child_process, execSync, subprocess, eval(), Function(). |

## Pre-Git-Commit Hooks (block mode — runs before "git commit")

| # | File | Event | Purpose |
|---|------|-------|---------|
| 4 | `main-branch-guard.sh` | PreToolUse(Bash: git commit) | Blocks commits directly on main/master. Enforces feature/fix/refactor/chore/docs branches. |
| 5 | `console-log-guard.sh` | PreToolUse(Bash: git commit) | Blocks commits with console.log in staged files. console.error/warn allowed. |
| 6 | `todo-fixme-guard.sh` | PreToolUse(Bash: git commit) | Blocks commits with new TODO/FIXME/XXX/HACK in staged files. |
| 7 | `security-audit-precommit.sh` | PreToolUse(Bash: git commit) | Runs `pnpm audit` before commit. Blocks if vulnerabilities found. |
| 8 | `conventional-commit-check.sh` | PreToolUse(Bash: git commit) | Validates commit message follows conventional commits format (type(scope): description). |
| 9 | `biome-lint-precommit.sh` | PreToolUse(Bash: git commit) | Runs Biome lint on staged files. Blocks if lint errors found. |

## Pre-NPM/Yarn Hooks (block mode — runs before npm/yarn)

| # | File | Event | Purpose |
|---|------|-------|---------|
| 10 | `pnpm-enforcement.sh` | PreToolUse(Bash: npm\|yarn) | Blocks npm/yarn commands. Enforces pnpm only (project convention). |

## Post-Edit Hooks (warn mode — runs after Write/Edit)

| # | File | Event | Purpose |
|---|------|-------|---------|
| 11 | `hex-literal-detector.sh` | PostToolUse(Write\|Edit) | Detects hex color literals in TSX files (should use design tokens per CLAUDE.md). |
| 12 | `casino-terminology-guard.sh` | PostToolUse(Write\|Edit) | Blocks casino vocabulary in source code (CLAUDE.md: PROHIBIDAS). Allowlist: docs/, *.md. |
| 13 | `console-log-guard.sh` | PostToolUse(Write\|Edit) | Same as #5 but post-edit (warns about console.log in edited files). |
| 14 | `forward-ref-guard.sh` | PostToolUse(Write\|Edit) | Blocks forwardRef usage (BLOCKER: obsolete in React 19, pass ref as prop). |
| 15 | `bigint-math-order-guard.sh` | PostToolUse(Write\|Edit) | Warns about divide-before-multiply in BigInt contexts (precision loss in USDC). |
| 16 | `assert-mock-mode-guard.sh` | PostToolUse(Write\|Edit) | Verifies mock files with MOCK_* exports call assertMockMode() (prevents mock data in production). |
| 17 | `randomness-source-guard.sh` | PostToolUse(Write\|Edit) | Blocks insecure randomness: Math.random, BigInt(Date.now), block.timestamp/number as seed. |
| 18 | `unlimited-approval-guard.sh` | PostToolUse(Write\|Edit) | Blocks ERC-20 approve with MaxUint256/type(uint256).max (BLOCKER: exact approval only). |
| 19 | `biome-format.sh` | PostToolUse(Write\|Edit) | Auto-formats edited files with Biome on save. |
| 20 | `typecheck-on-save.sh` | PostToolUse(Write\|Edit) | Lightweight syntax check using Biome's parser (not full tsc). |
| 21 | `solhint-on-sol-edit.sh` | PostToolUse(Write\|Edit) | Runs solhint when .sol files are edited. |
| 22 | `solidity-compile-check.sh` | PostToolUse(Write\|Edit) | Compiles Solidity after edit to catch errors immediately. |

## Orphaned Hooks (NOT wired in bridge — Claude Code only or unused)

| # | File | Intended Event | Purpose |
|---|------|----------------|---------|
| 23 | `file-guard.sh` | PreToolUse(Read\|Write\|Edit) | Enforces .agentignore rules. Blocks access to protected files. |
| 24 | `enforce-skills-reminder.sh` | PreToolUse(Edit\|Write) | Reminds to run /enforce-skills before editing source code (.ts/.tsx/.sol). |
| 25 | `scope-drift.sh` | Manual / custom | Compares planned files vs actually changed files. Reads from engram or plan file. |
| 26 | `skill-sync-reminder.sh` | PostToolUse(Write\|Edit) | Reminds to run skill-sync when skills are modified. |
| 27 | `notify-stop.sh` | Stop | Desktop beep notification when agent stops responding. |
| 28 | `convention-reminder.sh` | PostToolUse(Write\|Edit) | Emits directory-specific convention reminders on file edit. |
| 29 | `auto-test-runner.sh` | PostToolUse(Write\|Edit) | Auto-runs corresponding test file when source is edited. Async. |
| 30 | `shared-types-change.sh` | PostToolUse(Write\|Edit) | Warns when packages/shared types change (consumers may need updates). |
| 31 | `session-start-context.sh` | SessionStart | Injects project context at session start. |
| 32 | `output-secrets-scanner.sh` | PostToolUse(Bash) | Scans bash output for accidentally leaked secrets. |
| 33 | `identity-reinjection.sh` | Notification | Re-injects agent identity after context compaction. |
| 34 | `file-size-guard.sh` | PostToolUse(Write\|Edit) | Warns if edited file exceeds 400-line project maximum. |
| 35 | `agentation-check.sh` | UserPromptSubmit | Polls Agentation HTTP server for pending annotations. |

## Node.js Hooks (.mjs — NOT wired in bridge)

| # | File | Intended Event | Purpose |
|---|------|----------------|---------|
| 36 | `evidence-guard.mjs` | PostToolUse(Bash: git commit) | Records test/build command evidence. Never crashes. |
| 37 | `dependency-watch.mjs` | PostToolUse(Write\|Edit) | Warns about new dependencies in package.json. Never crashes. |

## Test Files

| # | File | Purpose |
|---|------|---------|
| 38 | `__tests__/conventional-commit-check.test.sh` | Tests conventional commit message validation. |
| 39 | `__tests__/hooks-audit.test.sh` | Audits hook registry for consistency and completeness. |
| 40 | `__tests__/hooks-schema.test.sh` | Validates hooks emit schema-valid JSON per Claude Code spec. |
| 41 | `__tests__/hooks.test.sh` | General hook behavior tests. |
| 42 | `smoke-test-strip.sh` | Tests for bash-pretool-guard.sh strip behavior. |

## Key Infrastructure

| File | Purpose |
|------|---------|
| `lib/emit.sh` | JSON emit functions sourced by ALL bash hooks. **ROOT CAUSE of timeouts** — was corrupted/binary, now rewritten with pure bash string substitution. |
| `claude-hooks-bridge.ts` | OpenCode plugin that maps Claude Code hook events to OpenCode tool events. Located at `.opencode/plugins/`. |
| `guard-rules.json` | JSON rules file for bash-pretool-guard.sh (block/warn patterns). Migrated to TypeScript hooks in `.opencode/plugins/hooks-bridge/hooks/`. |

## Migration to TypeScript Hooks — Status

8 TypeScript-native hooks shipped to main (PR #623, SHA f107ceca). See `docs/HOOKS-PLAN.md`.

### Covered completely (19 originals → 15 new hooks)

| New hook | Originals covered |
|---|---|
| `secrets-guard` | #1 `security-gate.sh` |
| `destructive-command-guard` | #2 `bash-pretool-guard.sh` |
| `git-conventions-guard` | #4 `main-branch-guard.sh`, #8 `conventional-commit-check.sh`, #10 `pnpm-enforcement.sh` |
| `code-hygiene` | #5 `console-log-guard.sh`, #6 `todo-fixme-guard.sh`, #13 `console-log-guard.sh` (post), #14 `forward-ref-guard.sh`, #34 `file-size-guard.sh` |
| `solidity-guard` | #15 `bigint-math-order-guard.sh`, #16 `assert-mock-mode-guard.sh`, #17 `randomness-source-guard.sh`, #18 `unlimited-approval-guard.sh` |
| `design-tokens` | #11 `hex-literal-detector.sh`, #12 `casino-terminology-guard.sh` |
| `format-on-save` | #19 `biome-format.sh`, #21 `solhint-on-sol-edit.sh` |
| `commit-quality` | #7 `security-audit-precommit.sh`, #9 `biome-lint-precommit.sh` |
| `solidity-compile-check` | #22 `solidity-compile-check.sh` (gap) |
| `output-secrets-scanner` | #32 `output-secrets-scanner.sh` (ALTO valor) |
| `auto-test-runner` | #29 `auto-test-runner.sh` (ALTO valor) |
| `dependency-watch` | #37 `dependency-watch.mjs` (ALTO valor) |
| `evidence-guard` | #36 `evidence-guard.mjs` (ALTO valor) |

### Implementados (3 hooks MEDIO valor — PR #?)

| # | Original hook | TS implementation | Event | Tests |
|---|---|---|---|---|
| #23 | `file-guard.sh` | `file-guard.ts` | pre-edit (deny) | 19 tests — 10 patrones .agentignore |
| #30 | `shared-types-change.sh` | `shared-types-change.ts` | post-edit (warn) | 8 tests — packages/shared prefix check |
| #3 | `inline-eval-guard.sh` | Extiende `destructive-command-guard.ts` | pre-bash (deny) | +8 reglas (18 total), 43 tests |

### Descartados (1 — no implementable sin cambios en OpenCode core)

| # | Original hook | Reason |
|---|---|---|
| #25 | `scope-drift.sh` | Sin acceso a `git diff` desde el plugin, sin evento post-session |

### Descartados (7 orphaned — redundantes con Engram/AGENTS.md)

| # | Original hook | Reason |
|---|---|---|
| #24 | `enforce-skills-reminder.sh` | Skills ya se cargan contextualmente |
| #26 | `skill-sync-reminder.sh` | `skill-sync` se ejecuta manualmente |
| #27 | `notify-stop.sh` | Beep de escritorio — no aporta calidad |
| #28 | `convention-reminder.sh` | AGENTS.md ya cumple esa función |
| #31 | `session-start-context.sh` | Engram maneja contexto cross-session |
| #33 | `identity-reinjection.sh` | Engram + system prompt manejan identity |
| #35 | `agentation-check.sh` | Caso de uso muy específico |

## Problems Found

1. **`lib/emit.sh` was corrupted/binary** — caused ALL hooks to timeout when sourcing it. Root cause of the epidemic timeouts.
2. **`security-gate.sh` had no fail-safe** — if emit.sh failed, the ERR trap + hook_emit_deny created an infinite loop.
3. **`bash-pretool-guard.sh` is 362 lines** with perl + jq + multiple grep — slow on Windows, hits the 10s bridge timeout.
4. **15 hooks are orphaned** — not wired in the bridge, so they never run in OpenCode.
5. **Bridge did not pass file content** to PRE_EDIT_HOOKS — security-gate.sh could not scan content, only file path.
6. **No timeout inside hooks** — if source/grep/jq hangs, the hook hangs until the bridge kills it at 10s.
7. **Bridge plugin loaded in memory** — renaming the file does not unload it from the current OpenCode session. Requires restart.
