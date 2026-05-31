---
description: Pipeline unificado agnostico (v2) — carga skills + TDD + SDD, sin plugins de Claude Code.
agent: gentle-orchestrator
---

Run the enforce-skills-v2 (agnostic) pipeline for the task: $ARGUMENTS

Read the skill at .claude/skills/enforce-skills-v2/SKILL.md and follow it exactly,
step by step, with the mandatory verbosity it specifies. The skill is the single
source of truth — do not summarize or skip steps. The review engine is the agnostic
`code-review` skill (inline-first), not Claude Code plugins.
