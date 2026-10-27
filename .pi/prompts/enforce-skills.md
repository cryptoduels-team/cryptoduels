---
description: Skill loader manual — docs del área, skills, diseño open source validado, memoria y manifiesto.
---

Run the enforce-skills (v5.1.0) skill loader for the task: $ARGUMENTS

Read the skill at .pi/skills/enforce-skills/SKILL.md and follow it exactly.
The loader reads the project docs and ADRs for the area first (they are the source of
truth), resolves and deep-reads project skills, looks for a validated open source
design before inventing one, discovers external skills via the Hugging Face MCP,
gathers related Engram memories, and hands the manifest to the always-on ODD harness.
It does not replace ODD — it feeds it. It never opens a PR: the harness closes the
work and the PR, only with the director's explicit authorization, delegating to the
github-pr skill.

Report in plain words the director can repeat: what you are about to do, what you
found, what is left. Push, PR, and merge are always the director's decision.