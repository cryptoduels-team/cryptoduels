# Exploración — hooks-medio-valor

> SDD exploration artifact. Generated 2026-06-20.
> Branch: feature/hooks-medio-valor

## Context

Three orphaned bash hooks (and one incomplete extension) from the original .opencode/hooks/ system need TypeScript-native implementations in the hooks-bridge plugin. The ALTO valor merge shipped 13 hooks (8 original + 4 ALTO valor) with 179 tests. These 3 hooks fill remaining gaps.

## Architecture Handoff

### Plugin structure (current state after ALTO valor merge)

.opencode/plugins/hooks-bridge/
  index.ts - Entry point, event router, handleBefore/handleAfter
  types.ts - HookInput, HookResult, Hook, HookConfig, ToolType
  lib/registry.ts - 6 arrays: preEdit, postEdit, preBash, postBash, preCommit, preNpm
  lib/hook-runner.ts - Sequential execution, first-deny-wins, Promise.race 2000ms, exception→allow
  lib/patterns.ts - Rule interface, matchRules, matchString, isFileType
  hooks/secrets-guard.ts - pre-edit, deny, 6 rules
  hooks/destructive-command-guard.ts - pre-bash, deny, 10 rules
  hooks/git-conventions-guard.ts - pre-bash/pre-commit/pre-npm, deny
  hooks/code-hygiene.ts - post-edit/pre-commit, warn/deny
  hooks/solidity-guard.ts - pre-edit/post-edit, deny
  hooks/design-tokens.ts - post-edit, warn
  hooks/format-on-save.ts - post-edit, allow
  hooks/commit-quality.ts - pre-commit, deny
  hooks/solidity-compile-check.ts - post-edit, allow
  hooks/output-secrets-scanner.ts - post-bash, deny
  hooks/auto-test-runner.ts - post-edit, allow
  hooks/dependency-watch.ts - post-edit, warn
  hooks/evidence-guard.ts - post-bash, allow
  __tests__/ - 16 test files, 179 tests total

### Event routing (index.ts)

tool.execute.before
  edit/write → preEditHooks → first deny → throw Error
  bash → detectBashCategory() → pre-bash | pre-commit | pre-npm

tool.execute.after
  edit/write → postEditHooks → warn only, never blocks
  bash → postBashHooks → warn only, never blocks

### HookRunner behavior

- Sequential execution, first deny short-circuits
- Promise.race with 2000ms timeout → timeout resolves to allow
- catch → logs error to console.error(JSON) → continues (fail-safe)
- Fast allows (<10ms) skipped from logging; deny always logged
- Exception → allow, never blocks the editor

### Test patterns (reference)

- Each hook has its own test file: __tests__/{hook-name}.test.ts
- Structure: happy paths → deny scenarios → edge cases → empty input
- Uses HookInput directly with hook.hook(input) for direct invocation
- Cross-hook test (cross-hook.test.ts) verifies registration counts and array membership

## Bash Originals Recovered

### #23: file-guard.sh

Enforces .agentignore - protects sensitive files from read/write/edit.
Patterns: .env files, private keys, keystores, settings.local.json,
node_modules, .next, dist, artifacts, cache.

TS constraint: No pre-read event. Only pre-edit (blocks writes/edits, not reads).
Pattern matching: Original used bash glob matching. TS needs regex or string matching.
Windows: Plugin runs on Windows, path.normalize handles backslash vs forward-slash.

### #30: shared-types-change.sh

Warns when packages/shared files change. Consumers (apps/web, apps/worker) import from @cryptoduels/shared.
Original: grep -rl to find consumers dynamically.

TS constraint: No grep -rl from plugin. Cannot dynamically find consumers.
Approach: Simple filePath.startsWith('packages/shared') check, emit generic warning.

### #3: inline-eval-guard.sh

Checks node -e, sh -c, bash -c, dash -c, python -c, perl -e, ruby -e with 17 destructive patterns.

Current coverage: 10 rules in destructive-command-guard.ts (partial).
Missing: bash -c, dash -c, rmdirSync, unlinkSync, renameSync, writeFileSync with .env, os.unlink, os.system, os.popen, File::Path rmtree, eval(), Function(), perl -e.
Approach: Extend destructive-command-guard.ts - add rules to existing DESTRUCTIVE_RULES array.

## Key Decisions

1. file-guard: pre-edit event only. Deny on .agentignore pattern match.
2. shared-types-change: post-edit event. Always allow, always warn.
3. inline-eval-guard: Extend destructive-command-guard.ts. Add ~17 new patterns.
4. Fail-safe: TS version is crash→allow (deliberate tradeoff). Document, do NOT change to fail-closed.
5. Scope drift: Explicitly DROPPED. No git access from plugin, no post-session event.
