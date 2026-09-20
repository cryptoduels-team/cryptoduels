---
description: Review PR enterprise agnostico — rondas R0+R1..RN hasta CLEARED con el toolkit de 6 subagentes read-only, judgment-day para paths criticos. Review independiente y propia del repo; el flujo nativo de gentle-shell se ejecuta aparte.
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .pi/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
MODERATE y SUBSTANTIAL usan el toolkit v3.0 de 6 subagentes read-only en rondas
adaptativas; el orquestador sintetiza con dedupe por root cause.
TRIVIAL usa code-review inline (4 dim D1-D4). Paths criticos → judgment-day.
Esta review es un flujo independiente del repo: NO invoca, inicia ni gestiona la
review nativa de gentle-shell (gentle_review / lifecycle). Esa se ejecuta por
separado, como paso propio, cuando el director la pida.
