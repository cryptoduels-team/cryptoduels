---
name: verify-skills
description: Verify skill content against actual project code. Detects violations (code contradicts skill), not-implemented patterns (skill documents something not yet coded), and drift (version mismatches). Reads references/rules.yaml from each skill. Supports llm-eval for semantic rules. In --group mode, uses sequential sub-agents via task(). Pre-filters by directory existence to collapse noise in pre-implementation. Read-only — never modifies project code or skills. Triggers on verify-skills, verify, audit skills, check compliance, skill coverage. Trigger: cuando se quiere verificar que el proyecto cumple lo documentado en las skills
disable_model_invocation: false
allowed_tools:
  - Read
  - Glob
  - Grep
  - Bash
---

