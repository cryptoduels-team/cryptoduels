# ODD — External skill discovery en enforce-skills (SEP-2640)

**Feature**: `enforce-skills-external-discovery`
**Creado**: 2026-09-16 · **Estado**: retirado 2026-11-09 (el servidor MCP `huggingface` se eliminó; se conserva como registro histórico)
**Clasificación**: MODERADO (1 skill doc + 1 índice AGENTS.md; config de entorno fuera del repo)

## Objetivo

Complementar el match local de skills del pipeline `enforce-skills` (P2) con
descubrimiento de skills externas vía el server MCP oficial de Hugging Face
(impl v1 de la Skills extension `io.modelcontextprotocol/skills`, SEP-2640
Final 2026-09-13), cubriendo la cola larga que las ~100 skills del proyecto
no abarcan.

## Problema y por qué

El director identificó que el proyecto no puede autorar una skill de cada
concepto existente. El catálogo de skills de HF (servido sobre la extensión
SEP-2640) es creciente y buscable por descripción. El adapter `pi-mcp-adapter`
expone los recursos MCP como tools de Pi (`exposeResources: true`, default),
por lo que el discovery funciona sin código propio.

## Alcance

- Config de entorno (fuera del repo): server MCP `huggingface` en
  `~/.pi/agent/mcp.json` — `{"url": "https://huggingface.co/mcp"}` (anónimo).
- Repo: paso externo en P2 de `.pi/skills/enforce-skills/SKILL.md` +
  bump de versión + trigger de auto-invoke.
- Repo: fila de `enforce-skills` en `AGENTS.md` (skill-sync).

## Restricciones

- Ponytail: sin código propio (el peldaño 4 — tools existentes del server —
  resolvió discovery y lectura; el peldaño de bridge custom se descartó).
- Seguridad (SEP-2640 Security Considerations + mcp-security): el contenido
  externo es input NO confiable. Discovery/solo-lectura en el pipeline;
  la ADOPCIÓN de una skill externa es siempre install+review en `.pi/skills/`,
  decisión humana. Nunca carga silenciosa en contexto.
- Acceso anónimo a HF (rate limits). Si muerde: `bearerToken` en config.

## Checklist (IDs estables)

- [x] T1: instalar server MCP `huggingface` en Pi — EVIDENCIA: install OK,
      151 tools registradas (4 Hub + ~25 SKILL.mds + ~120 ficheros soporte).
- [x] T2: verificar discovery end-to-end — EVIDENCIA: `mcp({search:"fine-tune
      language model training"})` → 6 skills relevantes con descripción;
      `mcp({tool:"huggingface_read_hf_mem"})` → SKILL.md completo en contexto.
- [x] T3: paso externo en P2 de enforce-skills (item F) + version bump 4.1.0→4.2.0 — EVIDENCIA: grep item F + version OK
- [x] T4: sincronizar fila de enforce-skills en AGENTS.md — EVIDENCIA: fila L22 actualizada con trigger MCP SEP-2640
- [x] T5: verificación (grep + narrativa P12) + commit `feat(skills)` + PR — EVIDENCIA: commit 42392bac (+83/−5, TruffleHog 0, subject 65ch), PR #1236, verificador independiente 4/5 PASS (report completo en sesión).

## Criterios de aceptación

- El paso P2F referencia el server real y las reglas de adopción segura.
- Sin servidor/sin match → el pipeline continúa normal (fail-forward).
- Grep confirma: sin referencias a puente custom, versión bumped, fila AGENTS.md.
- commitlint pasa (subject ≤72ch, scope `skills`), PR abierto con narrativa.

## Verificación

- T1/T2: evidencia en vivo arriba (config en `~/.pi/agent/mcp.json`).
- T3-T5: pendiente de ejecución.

## Próximo paso

T3: editar `.pi/skills/enforce-skills/SKILL.md`.

## Notas de decisiones

- Bridge custom descartado: `resources/list` del server ya expone cada skill
  con name+description del frontmatter → el adapter las convierte en tools
  buscables. Cero mantenimiento propio.
- `protocolVersion` sin pin: el adapter negoció el protocolo stateless
  2026-07-28 automáticamente (conexión y 151 tools OK). No tocar lo que funciona.
- mcp-security SEP-2640 rules: follow-up separado, fuera de este scope.
