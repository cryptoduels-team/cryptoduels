---
description: Review PR enterprise agnostico — rondas R0+R1..RN hasta CLEARED, motor code-review.
agent: gentle-orchestrator
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .claude/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
The review engine is the agnostic `code-review` skill (inline-first), not the
Claude Code pr-review-toolkit plugin.
