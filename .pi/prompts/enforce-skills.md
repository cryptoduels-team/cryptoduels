---
description: Skill loader manual — carga skills según la tarea + memoria + PR final.
---

Run the enforce-skills (v5.0.0) skill loader for the task: $ARGUMENTS

Read the skill at .pi/skills/enforce-skills/SKILL.md and follow it exactly.
The loader resolves and deep-reads project skills, discovers external skills via the
Hugging Face MCP, gathers related Engram memories, and hands the manifest to the
always-on ODD harness. It does not replace ODD — it feeds it. Open a PR at the end
only when the director authorizes delivery, delegating to the github-pr skill (or a
direct gh pr create if that skill is absent), and report its number. Push, PR, and
merge are always the director's decision.
