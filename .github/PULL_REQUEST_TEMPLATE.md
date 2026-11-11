# Summary

<!-- One-line description of what changed and why. -->

## What changed

- Bullet list of specific changes (code, config, deps).

## Why

<!-- Business or technical rationale. Link issue/ADR if applicable. -->

## Test plan

- [ ] `pnpm -w turbo run type-check` passes
- [ ] `pnpm biome check` passes on touched files
- [ ] Relevant unit tests run and pass (`pnpm vitest run`)
- [ ] No new lint warnings introduced

## Verification evidence

<!-- Evidence, not a claim. One block per main change:
- How it runs: exact command or click path (Deposit -> 5 -> approve -> confirm)
- What was observed: exit code, log line, on-screen message, DB row, WS message
- Artifact: screenshot path, test name, pasted output
- Counter-case: which input was rejected and what stayed intact
Missing any of these blocks enterprise-review at R0 step 0.0. -->

## Rollback plan

<!-- How to revert if this breaks prod: exact command or upgrade, state to verify after
reverting, and who approves. If the PR touches critical paths (contracts/, apps/worker/,
wallet/, auth/, shared constants, workflows, hooks), add the SLI to watch: metric,
threshold and window. -->