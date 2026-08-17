---
name: ship
description: Pipeline de shipping autónomo — pre-flight con assertion de remote/base, merge de origin/main, tests con audit moderate-level y timeouts configurables, push (force-with-lease permitido con auditoría), creación de PR con plantilla enterprise (incluye rollback plan), verificación post-merge obligatoria (state, SHA, branch deletion, CI post-merge, local sync), y triage de PRs hermanos con default policies autonomous (no fricción humana en path feliz). Sólo escala al usuario en casos genuinamente ambiguos. Usar como /ship [--skip-review] [--draft] [--no-push] [--triage-policy=auto]. Trigger: cuando hagas ship, publiques rama, crees PR, o quieras publicar cambios
disable_model_invocation: false
allowed_tools:
  - Bash
  - Read
  - Glob
  - Grep
  - Agent
  - TodoWrite
---

