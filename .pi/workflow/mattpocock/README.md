# Workflow skills (vendored)

Process skills from [mattpocock/skills](https://github.com/mattpocock/skills), MIT, Copyright (c) 2026
Matt Pocock. Copied verbatim on 2026-11-04 from `skills/engineering/` and `skills/productivity/`.
The upstream `LICENSE` sits beside this file; do not edit the vendored files — re-vendor instead.

## Why they live here and not in `.pi/skills/`

Pi auto-discovers every `.pi/skills/*/SKILL.md` and loads each `description` into context **on every
turn**. Measured on this repo: 128 skills, 54 132 bytes of descriptions, ~13 500 tokens always
resident. Adding 27 more would raise that for skills that are consulted occasionally, not constantly.

`.pi/workflow/` is not a discovery path, so these cost **nothing** until something reads them. That is
the point: they are reference reached by the routing table in `.pi/skills/enforce-skills/SKILL.md`.

## How they are used

`enforce-skills` step 3b carries the routing table: task type → the workflow file that must be read
before work starts. The table is authoritative; these files are reference.

**Where this repo already has an equivalent, the repo's skill wins.** Notably:

| Pocock skill | Our equivalent |
|---|---|
| `engineering/tdd` | `.pi/skills/test-driven-development/SKILL.md` |
| `engineering/code-review` | `.pi/skills/code-review/SKILL.md`, `.pi/skills/enterprise-review/SKILL.md` |
| `productivity/writing-for-agents` | `AGENTS.md` (hand-curated, no skill owns it) |
| `misc/setup-pre-commit` (not vendored) | `scripts/hooks/`, `docs/HOOKS-INVENTORY.md` |
| `misc/git-guardrails-claude-code` (not vendored) | `.pi/extensions/hooks-guard/` |

## Compatibility with Gentle Shell

Checked after vendoring, and the finding changes how the set is used:

- **Seven engineering skills require an issue tracker this repo does not have.** `to-spec`,
  `to-tickets`, `wayfinder`, `implement-spec`, `implement`, `triage` and `code-review` all assume
  `/setup-matt-pocock-skills` ran first, which configures a tracker and a triage label vocabulary.
  Ours is `odd/tasks/<feature>.md` plus an Engram mirror. Their **method** is usable; their
  **publishing** is not. `enforce-skills` groups them separately for this reason.
- **`grilling` asks the opposite of what the harness asks.** ODD: one focused question, then wait.
  Grilling: the whole frontier in one round. Reconciled by scope -- ODD governs unsolicited
  questions, grilling runs only when explicitly requested -- and by mechanics: a grilling round
  cannot be an `ask_user_question` call, which takes 2-4 closed options.
- **Gentle Shell owns several territories outright**: `gentle-ai-branch-pr`, `gentle-ai-work-unit-commits`,
  `gentle-ai-chained-pr`, `gentle-ai-judgment-day`, `gentle-ai-issue-creation`, `gentle-ai-skill-creator`,
  `gentle-ai-skill-improver`, `gentle-ai-cognitive-doc-design`, `gentle-ai-comment-writer`, plus the
  RDD review authority. Their Pocock counterparts are contrast, never authority.
- **Genuinely new here**: `diagnosing-bugs`, `codebase-design`, `prototype`, `wizard`, `teach`,
  `to-questionnaire`, `wait-what`, `retro`, `research`.

## What was not vendored

`skills/misc/` (4 skills) and `skills/in-progress/` (7 skills). The first is TypeScript-course-specific
or duplicates hooks we already run; the second is marked unstable by its author.

## Updating

```bash
curl -s "https://api.github.com/repos/mattpocock/skills/git/trees/main?recursive=1"
```

Re-copy the paths under `skills/engineering/` and `skills/productivity/`, then run
`pnpm test:hooks` — the routing gate checks that every path the table names still exists.
