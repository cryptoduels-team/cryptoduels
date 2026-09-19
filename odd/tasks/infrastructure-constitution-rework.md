# INFRA constitution rework + orphan lineage cleanup

## Context

Two registered debts, authorized by the director (2026-09-19):

1. Three orphaned review lineages sit `active/reviewing` in the native inventory
   (writer-session leftovers, 0-1 lens each, no findings). Director ordered their
   abandonment with exact native inputs.
2. `docs/constitutions/INFRA-CONSTITUTION.md` needs a major rework: its SUT paths were
   patched to the Effect-TS migration (`effect-circuit-breaker.ts`, `effect-retry.ts`)
   but it still does not describe the current APIs/INV-X. Registered in Engram as
   `tech-debt/docs/infra-constitution-effect-rework` and in the docs index stale section.

## Constraints

- Docs in Spanish (director policy, 2026-09-19).
- The constitution is executable spec: every INV-X id must stay consistent with the
  property tests that cite it (apps/worker/src/infra/*).
- `> Currency:` marker discipline; index row updated after the rework.

## Tasks

- [x] T1 fresh native status + 3 abandons (operator_disposition, durable records)
- [x] T2 scout: inventory of apps/worker/src/infra code + citing tests
- [x] T3 writer: rewrite INFRA-CONSTITUTION.md (Spanish, 6 SUTs, 310 -> 577 lines)
- [x] T4 verify: INV ids vs tests, links, currency marker — all green
- [x] T5 PR #1244, natively approved (low tier, non_executable_only, 0 lenses), merged as squash 4c033b07
