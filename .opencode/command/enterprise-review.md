---
description: Review PR enterprise agnostico — rondas R0+R1..RN hasta CLEARED, native facade (CLI asigna 0/1/4 lenses por riesgo), judgment-day para paths críticos.
agent: gentle-orchestrator
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .opencode/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
MODERATE y SUBSTANTIAL usan native facade gentle-ai: el CLI asigna 0/1/4 lenses
según el riesgo del diff. Los lenses asignados se ejecutan con binding nativo
(prefix GENTLE_AI_REVIEW_BINDING que el plugin de OpenCode intercepta).
TRIVIAL usa code-review inline (4 dim D1-D4). Paths críticos → judgment-day.
Los 4R sub-agents se despliegan SOLO vía el binding del lifecycle nativo,
NUNCA como task() sueltos sin binding desde el orquestador.
