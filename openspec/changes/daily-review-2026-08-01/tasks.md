# Tasks: daily-review-2026-08-01

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~30-35 |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Delivery strategy | auto-chain |
| Chain strategy | pending |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: pending
400-line budget risk: Low

## Phase 1: Foundation — hook-runner.ts fail-closed

- [x] 1.1 **Wire `isSecurityGuard` in `runHooks()` catch block**
  - File: `.opencode/plugins/hooks-bridge/lib/hook-runner.ts` (lines 53-55)
  - Change: In catch, check `config.isSecurityGuard` → if true, log structured error + return `{ action: 'deny' }`; else `logError(config.name, err)` (fail-safe)
  - Acceptance: Test `"returns deny when a security guard throws"` (line 150) passes; test `"does NOT deny when non-security guard throws"` (line 167) passes
  - Dependencies: none

- [x] 1.2 **Add explicit `isSecurityGuard: false` to fail-safe test**
  - File: `.opencode/plugins/hooks-bridge/__tests__/hook-runner.test.ts` (line 54)
  - Change: Add `isSecurityGuard: false` to the "handles exceptions via fail-safe allow" test hook config
  - Acceptance: All existing tests pass (test already works, this makes flag explicit per design)
  - Dependencies: 1.1

## Phase 2: Security Guard Marking — add `isSecurityGuard: true`

- [x] 2.1 **Mark `secrets-guard.ts` as security guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/secrets-guard.ts` (config)
  - Change: Add `isSecurityGuard: true` to the guard config
  - Acceptance: Guard still functions; test `"innerHTML = fn()"` case still matches
  - Dependencies: none

- [x] 2.2 **Mark `destructive-command-guard.ts` as security guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/destructive-command-guard.ts` (config)
  - Change: Add `isSecurityGuard: true` and replace regex from `/^npm\s+publish(?:\s+--(?!dry-run)\w+)*\s*$/` to `/^npm\s+publish\b(?!.*--dry-run\b)/`; change `action: 'warn'` to `action: 'deny'`
  - Acceptance: Test in `destructive-command-guard.test.ts` for npm publish matches deny; `--dry-run` still allowed
  - Dependencies: 1.1

- [x] 2.3 **Mark `git-conventions-guard.ts` as security guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/git-conventions-guard.ts` (config)
  - Change: Add `isSecurityGuard: true`
  - Acceptance: Test `"git push origin/main"` still denies
  - Dependencies: 1.1

- [x] 2.4 **Mark `file-guard.ts` as security guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/file-guard.ts` (config)
  - Change: Add `isSecurityGuard: true`
  - Acceptance: Guard still functions on file write paths
  - Dependencies: none

## Phase 3: Regex Tightening — standalone changes

- [x] 3.1 **Strengthen innerHTML XSS regex in secrets-guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/secrets-guard.ts` (line 52)
  - Change: Replace pattern with `/innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/`
  - Acceptance: Test `"innerHTML = fn()" → deny` passes; `"innerHTML = 'static'" → allow` still passes
  - Dependencies: none

- [x] 3.2 **Sync git push lookbehind in git-conventions-guard**
  - File: `.opencode/plugins/hooks-bridge/hooks/git-conventions-guard.ts` (line 17)
  - Change: Replace `(?<![\w/])` with `(?:(?<=origin\/)|(?<![\w/]))`
  - Acceptance: `"git push origin/main"` still denies; no behavioral change
  - Dependencies: none

## Phase 4: Worker Matchmaking — types, logging, docs

- [x] 4.1 **Type `DuelEntry.partner` as `0x${string}`**
  - File: `apps/worker/src/infra/interfaces.ts` (line 42)
  - Change: `readonly partner: string` → `readonly partner: \`0x${string}\``
  - Acceptance: `pnpm typecheck` passes; all callers already pass `` `0x${string}` ``
  - Dependencies: none

- [x] 4.2 **Add `logger.warn` for unknown tier in waitingTime-helpers**
  - File: `apps/worker/src/matchmaking/waitingTime-helpers.ts` (before line 39 fallback)
  - Change: Add `logger.warn('waiting-time-unknown-tier', { tierId })` before `return 1`
  - Acceptance: Test `"tierIdToTierUsdc(99)"` in `waitingTime-helpers.test.ts` asserts `logger.warn('waiting-time-unknown-tier', { tierId: 99 })` was called and returns 1
  - Dependencies: none

- [x] 4.3 **Add gameType invariant JSDoc to `IMatchmakingQueue`**
  - File: `apps/worker/src/infra/interfaces.ts` (before line 49)
  - Change: Add JSDoc comment explaining `gameType: GameType | undefined` means instant-mode
  - Acceptance: Inspection of `interfaces.ts` shows JSDoc on `IMatchmakingQueue`
  - Dependencies: none

## Phase 5: Verification

- [x] 5.1 **Run hooks-bridge tests**
  - Command: `npx vitest run` (in `.opencode/plugins/hooks-bridge`)
  - Acceptance: 250/250 tests pass
  - Dependencies: 1-4

- [x] 5.2 **Run worker tests for waitingTime-helpers**
  - Command: `npx vitest run --pool=forks src/matchmaking/waitingTime-helpers.test.ts src/matchmaking/dual-entry-partner-type.test.ts src/matchmaking/queue.test.ts src/matchmaking/tryMatchTiered.test.ts src/matchmaking/redis-queue.test.ts`
  - Acceptance: 88/88 tests pass
  - Dependencies: 4.2

- [x] 5.3 **Run typecheck**
  - Command: `npx tsc --noEmit` (in `apps/worker`)
  - Acceptance: Zero errors in changed files (20 pre-existing errors in unrelated test files)
  - Dependencies: 4.1, 4.3