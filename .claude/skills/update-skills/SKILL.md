---
name: update-skills
description: Hint: [--all|--check-only|--deep|--group <nombre>|--list] [nombre-o-keyword]. Actualizar skills existentes con informacion nueva de Context7 y web. Detecta drift de versiones, issues resueltos, y nuevas best practices. Acepta nombre exacto (/update-skills tanstack-query), keyword conceptual (/update-skills react -> busca todas las skills de React), --group para actualizar por dominio, o --list para ver grupos disponibles. Flags: --all, --check-only, --deep, --group, --list. Trigger: cuando necesites actualizar skills existentes con informacion nueva
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
  - WebFetch
  - WebSearch
---

