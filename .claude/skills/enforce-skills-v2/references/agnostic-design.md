# Diseno agnostico de enforce-skills-v2

## Por que v2

`enforce-skills` (v1) y `enterprise-review` (v1) funcionan en Claude Code, pero su capa de review depende de COMANDOS DE PLUGINS de Claude Code que NO migran a OpenCode/NaN via OMO:

- `/pr-review-toolkit:review-pr` — plugin pr-review-toolkit (4 agentes de review).
- `/simplify` — comando de simplificacion.

Estos NO viven en `.claude/skills/`, asi que la compat layer de OMO (que cubre skills/hooks/commands/MCP de `.claude/`) no los expone. En OpenCode el pipeline se romperia al invocarlos.

## Que cambia v2 (solo la capa no-agnostica)

| v1 (Claude Code) | v2 (agnostico) |
|---|---|
| `/pr-review-toolkit:review-pr` | skill `code-review` (4 dimensiones, inline-first) |
| `/simplify` | dimension D2 de `code-review` |
| sub-agente cross-model con `model` param | pasada adversarial: sub-agente del host si existe; si no, INLINE con framing de refutacion |
| Engram (`mem_save`/`mem_search`) | MCP portable (configurado en `opencode.json`); fallback: ficheros de artefacto |
| Context7 | MCP portable (configurado en `opencode.json`); fallback: busqueda web |
| Semgrep / Slither / `pnpm audit` | sin cambio — CLI/MCP ya agnosticos (semgrep MCP en `opencode.json`) |
| invocacion `Skill`/slash | mecanismo de skills del host (Skill en CC, activate_skill/skill en OpenCode) |

## Principio: inline-first

Toda capacidad de orquestacion (sub-agentes, paralelismo, seleccion de modelo) es una MEJORA OPCIONAL del host, NUNCA un requisito. v2 funciona completo en el host minimo (un agente, sin sub-agentes). El plan de migracion marca el soporte de sub-agentes en slash commands de OpenCode como incierto (riesgo Media/Alto), asi que inline es el contrato base.

## ASSUMPTION-TO-VERIFY (no verificado en el entorno destino)

Esta suite es DOCUMENTACION agnostica; NO se ha ejecutado en OpenCode/NaN. Verificar empiricamente (Fase 2.bis del plan de migracion) antes de confiar:

- [ ] OpenCode/OMO carga las skills de `.claude/skills/` (incl. `code-review`, `enterprise-review-v2`, `enforce-skills-v2`).
- [ ] Engram MCP responde (`mem_save`/`mem_search`) en OpenCode.
- [ ] Context7 MCP responde en OpenCode.
- [ ] Semgrep MCP/CLI corre en OpenCode.
- [ ] Si se usan sub-agentes: el host expone la capacidad; si no, el modo inline cubre todo.
- [ ] El modelo NaN (qwen3.6/gemma4) ejecuta las 4 dimensiones con calidad suficiente (si no, modo hibrido: Claude para arquitectura).

## Provisional

v2 es PROVISIONAL: convive con v1 mientras Claude Code siga en uso; cuando CC se retire, v1 se elimina y v2 pasa a ser el pipeline unico. Hasta validarse en OpenCode/NaN, tratar como diseno, no como sistema probado.

Referencia: `MIGRATION-CLAUDE-TO-OPENCODE.md`.
