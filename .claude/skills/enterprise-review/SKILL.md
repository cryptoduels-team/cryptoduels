---
name: enterprise-review
description: Review PR enterprise en rondas adaptativas (R0 pre-flight + R1..RN until-clean): Discovery, Hardening, Polish. MODERATE y SUBSTANTIAL usan native facade gentle-ai (el CLI asigna 0/1/4 lenses según riesgo; los lenses se ejecutan con binding nativo GENTLE_AI_REVIEW_BINDING). TRIVIAL usa code-review inline (4 dim D1-D4). Paths críticos → judgment-day (jd-judge-a, jd-judge-b, jd-fix-agent). Sin dependencia de plugins, con diff incremental, Semgrep Pro como gate de entrada (R0), rollback protocol entre rondas, AUTO-FIX con dry-run + ASK checkpoint sincrónico, métricas objetivas por capa (coverage, complexity, mutation, bundle), senior gate final. Mandato enterprise: Google/Microsoft/Apple — sin parches, production-ready. Usar como /enterprise-review [PR-number o branch].  **Auto-discovery**: al invocarse sin args, busca PRs abiertos en la rama actual creados por enforce-skills (mismo branch, título conventional). Usa el primero encontrado. Si no encuentra → ASK al usuario. Trigger: cuando hagas review de PR enterprise o necesites validacion production-ready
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
  - Task
---

