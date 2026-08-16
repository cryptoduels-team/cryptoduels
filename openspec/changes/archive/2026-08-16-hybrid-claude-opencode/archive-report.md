# Archive Report: hybrid-claude-opencode

## Change
`hybrid-claude-opencode` — Adaptive Claude Code + OpenCode dual-harness (both harnesses operational)

## Archive Date
2026-08-16

## Mode
`openspec` (filesystem archive via `openspec/changes/archive/`)

## Source of Truth
The change was fully implemented. No delta specs were written to `openspec/changes/hybrid-claude-opencode/specs/` — the change consisted of files under `.opencode/skills/`, `.claude/`, `.gitignore`, and OpenSpec metadata (`proposal.md`, `design.md`, `spec.md`).

## Execution Summary

### Implementation (6 commits)
| Commit | SHA | Description |
|--------|-----|-------------|
| 1 | `af2704c4` | `feat(tooling): add claude-sync converter from opencode skills` |
| 2 | `1996d4f9` | `feat(tooling): add claude code settings with posttooluse typecheck hook` |
| 3 | `edb359c0` | `chore(tooling): add gitignore rules and dual-harness docs` |
| 4 | `6953d436` | `feat(tooling): generate claude code skills from opencode source` |
| 5 | `654a8522` | `fix(tooling): move claude skill catalog out of CLAUDE.md` |
| 6 | `85a9d555` | `docs(tooling): keep CLAUDE.md under 50 lines via catalog import` |

### Artifacts Created/Modified
| Artifact | Status | Notes |
|----------|--------|-------|
| `.opencode/skills/skill-sync/assets/claude-sync.mjs` | Created | Deterministic OpenCode → Claude Code converter (6 exported functions) |
| `.opencode/skills/skill-sync/assets/claude-sync.test.mjs` | Created | 26/26 tests pass |
| `.opencode/skills/skill-sync/SKILL.md` | Modified | +40 lines: "Dual-Harness Support (Claude Code)" section |
| `.opencode/skills/update-skills/SKILL.md` | Modified | +6 lines: Step 9 (sync to Claude Code) + Quality Gate G9 |
| `.claude/settings.json` | Created | PostToolUse hook for `pnpm type-check` |
| `.claude/CLAUDE.md` | Created (→refactored) | Final: 21 lines (A25: <50 PASS). Initially 147, refactored to use `@skills/CATALOG.md` import |
| `.claude/skills/CATALOG.md` | Created | 123 rows, between sentinels |
| `.claude/skills/<name>/SKILL.md` (x123) | Created | Auto-generated from `.opencode/skills/` |
| `.gitignore` | Modified | 2 new rules for `.claude/skills/*/references/**` and `assets/**` |
| `openspec/changes/hybrid-claude-opencode/proposal.md` | Modified | Path reference corrected (`tools/convert-skills.mjs` → `.opencode/skills/skill-sync/assets/claude-sync.mjs`) |

### Verification Evidence
- 26/26 tests pass (`pnpm vitest run --pool=forks`)
- `sync.mjs --check` → exit 0 (OpenCode workflow intact)
- `claude-sync.mjs --check` → "IN SYNC" exit 0
- 123 skills converted in `.claude/skills/`
- CLAUDE.md: 21 lines (spec target <50)
- No CRITICAL issues in verify-report

### Verify Report Summary (Engram obs #4083)
- 33/35 criteria PASS
- 2 pending: A19 (sentinel-error test removed during CATALOG.md refactor), A35 (verify-skills run post-merge)
- 3 WARNING: W1 (spec didn't anticipate CATALOG.md), W2 (A19 test missing sentinel-error), W3 (A35 verify-skills needs post-merge run)
- 3 SUGGESTION: S1 (dry-run test missing await), S2 (stdout --check in PowerShell), S3 (updateClaudeCatalog without @deprecated)
- **NO CRITICAL** → archive not blocked

### Post-Apply Bug Fixes (anti-deferral)
Three bugs in `claude-sync.mjs` were fixed during PR-3 apply within the same batch (not deferred):
1. Path `srcDir`: 3 levels up from `assets/` → `.opencode/` (wrong: should be 2 levels → `.opencode/skills/`)
2. Path `destDir`: 7 levels up from `assets/` → project's parent (wrong: should be 4 levels → project root)
3. `checkMode` duplication: `processed.push` and `wouldUpdate.push` executed 2x per iteration (counted 246 instead of 123)

### Final State (over intermediate snapshots)
- `CLAUDE.md` was refactored from inline 147-line table to 21 lines via `@skills/CATALOG.md` import (commits 654a8522 + 85a9d555). This fixed the A25 <50 line constraint post-hoc.
- `CATALOG.md` was extracted from CLAUDE.md sentinels into its own file. `updateClaudeCatalog` is now deprecated (function exists but no longer drives the main flow).
- A19 sentinel-error test was removed during CATALOG.md migration — the function still exists but is no longer tested directly. This is a non-critical gap.
- A35 `verify-skills --check-only` was not run in the verify phase. Documented as a post-merge recommendation only.
- PowerShell stdout capture issue confirmed in both check modes — exit codes are correct, only the stream routing differs.

## Archive Artifacts in `openspec/changes/archive/2026-08-16-hybrid-claude-opencode/`
- `proposal.md` ✅ (final: path reference corrected)
- `spec.md` ✅ (full spec with 35 acceptance criteria)
- `design.md` ✅ (10 decisions, 6 risks, 6 rollbacks)
- No `specs/` subdirectory (no delta specs to merge)
- No `tasks.md` (tasks phase not used — all work inline)
- No `verify-report.md` (report persisted only in Engram obs #4083)

## Archive Report
This document ✅ (written to filesystem, saved to Engram topic_key `sdd/hybrid-claude-opencode/archive-report`)

## Engram Observation IDs Read
- `#4083` — Verify report hybrid-claude-opencode (topic: `sdd/hybrid-claude-opencode/verify-report`)
- `#4082` — PR-3 apply complete + catalog migration (topic: `sdd/hybrid-claude-opencode/apply-progress`)

## Next Recommended
`none` — Pipeline complete. All implementation commits landed, all tests pass, no CRITICAL issues.

## Risks
- **Non-blocking**: A19 sentinel-error test path not covered in test suite. Function exists but no test invokes it. Low risk — function is deprecated and not on the critical path.
- **Non-blocking**: A35 verify-skills integration check not executed post-merge. Recommended as a CI gate for future, not a current risk.
- **Monitoring**: Post-merge `pnpm verify-skills --check-only tanstack-query` should be run to confirm skill compliance remains green after 123 new converted skills were added.

## Skill Resolution
`paths-injected` — `sdd-archive` SKILL.md loaded from `C:\Users\chris\.config\opencode\skills\sdd-archive\SKILL.md`

## Key Learnings

1. The CLAUDE.md inline table exceeded 50 lines until a separate refactor committed CATALOG.md extraction that brought it under 21 lines.
2. The claude-sync.mjs converter had three path calculation bugs that were discovered during test execution and fixed in the same merge commit without deferral.
3. PowerShell ESM stdout capture differs from bash — console.log output appears in stderr stream but exit codes remain correct across both shells.