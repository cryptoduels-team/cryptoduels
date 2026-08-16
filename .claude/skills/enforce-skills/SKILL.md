---
name: enforce-skills
description: Pipeline unificado: carga skills + grill gate + TDD + SDD. Orchestrator delega todo via task(). Usar como /enforce-skills <tarea>. Trigger: cuando inicies una tarea multi-archivo o necesites cargar skills antes de implementar
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
  - WebFetch
  - Task
---

