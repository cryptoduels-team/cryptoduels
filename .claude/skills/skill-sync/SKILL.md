---
name: skill-sync
description: Syncs skill metadata to AGENTS.md auto-invoke tables and audits the update-skills group index for orphaned or phantom skills. Trigger: After creating/modifying a skill, or to regenerate AGENTS.md tables. Trigger: despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills, auditar grupos
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

