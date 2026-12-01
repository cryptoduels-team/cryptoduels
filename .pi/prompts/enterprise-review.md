---
description: Review PR enterprise agnostico — rondas R0+R1..Rx hasta CLEARED con el toolkit de 6 subagentes read-only, judgment-day para paths criticos, R4-K de permanencia + knowledge factory al cerrar limpio. Review independiente y propia del repo; el flujo nativo de gentle-shell se ejecuta aparte.
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .pi/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
MODERATE y SUBSTANTIAL usan el toolkit v3.0 de 6 subagentes read-only en rondas
adaptativas; el orquestador sintetiza con dedupe por root cause.
TRIVIAL usa code-review inline (4 dim D1-D4). Paths criticos → judgment-day.
Al salir limpio y cumplida la precondicion adversarial (judgment-day APPROVED o no
aplicable al diff), corre **R4-K**: el ledger de permanencia (las 5 salidas canonicas de
permanencia.md: rediseño → lint/tipo → verificación ejecutable (hook como forma de
verificación) → regla escrita → revisión humana, con el gate visto fallar) y la knowledge
factory (flags `knowledge-gap` que los agentes reciben en su prompt → curador único,
que propone y no ejecuta la salida mecánica → jueces ciegos que auto-lanza R4.2;
APPROVED para commit, ESCALATED deja el flag `open — curador no convergió`).
Esta review es un flujo independiente del repo: NO invoca, inicia ni gestiona la
review nativa de gentle-shell (gentle_review / lifecycle). Esa se ejecuta por
separado, como paso propio, cuando el director la pida.
