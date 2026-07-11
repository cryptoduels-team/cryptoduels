---
description: Pipeline unificado agnostico — carga skills + TDD + SDD, sin plugins de Claude Code.
agent: gentle-orchestrator
---

Run the enforce-skills (agnostic) pipeline for the task: $ARGUMENTS

Read the skill at .opencode/skills/enforce-skills/SKILL.md and follow it exactly,
step by step, with the mandatory verbosity it specifies. The skill is the single
source of truth — do not summarize or skip steps. The review engine is the agnostic
`code-review` skill (inline-first), not Claude Code plugins.

Flags:
  --auto            Skip Paso 6 confirmation (autonomous mode — brief is printed
                    but pipeline continues without waiting for user input)
  --verbose-skills  Print every [SKIP] with reason during skill inventory (Paso 2)
