---
description: Review PR enterprise agnostico — rondas R0+R1..RN hasta CLEARED, native facade + 4R para MODERATE/SUBSTANTIAL, judgment-day para paths críticos.
agent: gentle-orchestrator
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .opencode/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
Ambos MODERATE y SUBSTANTIAL usan native facade gentle-ai + 4R completos.
TRIVIAL usa code-review inline (4 dim D1-D4). Paths críticos → judgment-day.
Los 4R sub-agents solo se ejecutan dentro del lifecycle nativo de gentle-ai,
NUNCA vía task() desde el orquestador.
