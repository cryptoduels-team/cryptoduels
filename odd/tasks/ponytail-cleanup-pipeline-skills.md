# Task: Ponytail cleanup — enforce-skills + enterprise-review

**Goal**: Reduce the two pipeline skills by ~380 lines (27%) by removing history, non-gating conditionals, and duplicated rules — without losing any active gate, normative rule, or safety path.

**Scope**: `Y:\cryptoduels\.pi\skills\enforce-skills\SKILL.md`, `Y:\cryptoduels\.pi\skills\enterprise-review\SKILL.md`. No runtime code, no tests affected (docs-only).

**Authorized**: User approved applying the ponytail report (2026-09-16 session), including degrading R0 Semgrep/Slither hard gates to conditional-with-logged-skip (tools absent from PATH; installing them was explicitly not chosen).

## Checklist

- [x] T1 enforce-skills: collapse P10.5 DRY Gate (~60→5 lines), point SDD lane at package asset, single anti-deferral definition, replace embedded [SENIOR] copy with reference, fold P11.5 into P11, collapse P13.5 to github-pr/ship delegation, replace P2B table with AGENTS.md pointer, fix ghost tool names (mem_* tools, drop Claude Code allowed-tools, delegate expect-cli recipe), fix P8-failure contradiction, fix pipeline header/Rule 17
- [x] T2 enforce-skills: verify cross-references (P-numbers, section anchors) after edits
- [x] T3 enterprise-review: delete CLI changelog sections, keep single "current contract (CLI v2.9.1)" normative section
- [x] T4 enterprise-review: collapse R0 0.3b/0.3c/0.10/0.11 to one-line informational entries; merge duplicate motor tables; single canonical consent-relay (P2.1); remove 4R telemetry note; single canonical graph block (R0 0.6) with pointers; trim Reglas duras to non-restated rules; single validate--gate caveat; de-duplicate anti-deferral in severity table; bump frontmatter verified date
- [x] T5 enterprise-review: degrade Semgrep/Slither R0 gates to conditional-with-logged-skip (never silent)
- [x] T6 Verification: grep for broken references (P11.5, sdd-attempt, duplicated sections), wc -l delta
- [x] T7 (inline D1-D4: veredicto limpio) Inline review (code-review D1-D4) of the full diff
- [x] T8 (commit f44b1400 + merge ff a main local, sin push) Commit (+merge per branch state; no push)

## Evidence

- RED n/a (docs-only). GREEN: grep checks + line counts recorded in session log.
