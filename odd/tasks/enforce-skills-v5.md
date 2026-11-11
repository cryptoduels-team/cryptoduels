# enforce-skills v5.0.0 — Skill Loader

> **Nota de vigencia (2026-11-09).** El paso de descubrimiento externo via MCP de
> Hugging Face que este documento describe se **retiró** junto con el servidor: la
> skill vigente es `.pi/skills/enforce-skills/SKILL.md` v5.2.0. Este archivo se
> conserva como registro histórico de lo que se hizo y por qué.

## Objetivo

Revertir `/enforce-skills` de pipeline P0–P13.5 (v4.2.1) a un skill loader ligero que
no compita con el harness ODD de Gentle-Shell.

## Problema

El comando nació (~2023-2024) para forzar la carga de skills ante el uso intermitente
por parte de los modelos. Con el tiempo acumuló clasificación de complejidad, Clarify
gate, TDD, artefacto ODD, Brief delegado, DRY gate (jscpd), mutation gate (Stryker),
narrativa final y cierre con enterprise-review/ship. Ese conjunto reimplementa lo que
ODD ya hace siempre-on y, al hacerlo, relega el harness a segundo plano (patrón
confirmado en gentle-shell#1494). Lección de gentle-shell#1085: duplicar el contrato
del orquestador produce drift — hay que consumirlo, no copiarlo.

## Alcance

1. Reescribir `.pi/skills/enforce-skills/SKILL.md` a v5.0.0: 5 fases
   (Parse → Match local con deep-read → Descubrimiento externo HF MCP →
   Memoria relacionada → Entrega de manifiesto) + cola de PR con reporte `#N`
   via `github-pr`.
2. Eliminar `references/` (brief-format, desglose-format, output-example).
3. Actualizar `.pi/prompts/enforce-skills.md` (quitar `code-review` como motor).
4. Regenerar `AGENTS.md` via `skill-sync`.

## Restricciones (decisiones del director)

- `clean-code` sigue obligatoria en TODA tarea, incluidas triviales.
- Mutation gate (Stryker) y DRY gate (jscpd): eliminados del comando (las skills
  `test-driven-development`/referencias siguen disponibles si se piden puntualmente).
- Solo invocación manual: sin `auto_invoke`.
- Nombre se mantiene: `enforce-skills`.
- Deep-read conservado: leer completo cada `SKILL.md` matcheada.
- HF MCP (`huggingface` en `~/.pi/agent/mcp.json`) para descubrimiento externo:
  leer sin instalar, citar `skill://`, input no confiable (mcp-security),
  promoción a install solo con aprobación del director.
- Búsqueda de memorias relacionadas conservada (mem_context + mem_search +
  mem_timeline). Sin guardado en el loader: el protocolo de memoria del harness ya guarda.
- PR al final con reporte del número `#N`. Sin invocar enterprise-review/ship.

## No-goals

- No modificar otras skills, el harness, ni hooks-guard.
- No renombrar el comando ni el slash command.

## Tareas

- [x] T1: Reescribir SKILL.md a v5.0.0 y eliminar references/
- [x] T2: Actualizar .pi/prompts/enforce-skills.md
- [x] T3: Regenerar AGENTS.md via skill-sync
- [x] T4: Verificación estructural + work-unit commit en rama
- [x] T5 (follow-up 1): atender R3-001/002/003 de la review de 257a34e5 — gate de
  autorización para el PR (prompts + SKILL.md) y des-hardcode de config/naming del
  MCP de HF (commit 17632d17).
- [x] T6 (follow-up 2): consistencia R3-consistency-1/2 — fuente del mapeo por zona
  aclarada y reporte del número también cuando el PR ya existe (commit 688c6497).
- [x] T7 (follow-up 3): fail-forward para skills nombradas por nombre
  (R3-doc-path-1/2) — resolución contra índice AGENTS.md con WARN y continuar;
  fallback gh pr create (commit 1d6d9e06).
- [x] T8 (follow-up 4, director eligió "aplicar los 5"): R3-branch-gate-1 (precondición
  rama ≠ main en la cola de PR), R3-mcp-cfg-1 (sin rutas de config hardcodeadas),
  R3-pr-flow-1 (chequeo de PR existente antes de ofrecer; sin re-autorización),
  R3-ref-del-1 (regla genérica de referencia rota → WARN), R3-oddoc-line-1
  (follow-ups convertidos a tareas con checkbox en este artefacto).

## Criterios de aceptación

- SKILL.md no reimplementa ningún paso de ODD (clasificación, clarify, TDD, artefacto,
  verificación, guardado de memoria): los referencia, no los copia.
- Las 4 restricciones del director están presentes y verificables en el texto; los
  añadidos posteriores (guards de rama, fail-forwards) provienen de decisiones del
  director registradas en T5–T10, no de re-implementación del harness.
- AGENTS.md muestra el nuevo trigger y ya no lista auto-invoke.
- Ningún archivo fuera del alcance autorizado (skills enforce-skills, prompt, AGENTS.md
  regenerado y este artefacto) fue modificado.

## Progreso

- Rama: `refactor/enforce-skills-v5` (creada desde main 57fbbb5e).
- T5 (follow-up, autorizado por el director): atender hallazgos informativos R3-001,
  R3-002, R3-003 de la review nativa del commit 257a34e5 (lente reliability).
  El texto exacto no fue localizado en el store local; corrección derivada de las
  ubicaciones y severidades: gate de autorización para el PR (prompts + SKILL.md) y
  des-hardcode de la config/naming del MCP de HF (SKILL.md).
- T6 (follow-up 2, autorizado por el director): consistencia R3-consistency-1/2 de la
  review del commit 17632d17 — fuente del mapeo por zona aclarada (índice raíz + Zonas +
  AGENTS.md anidados) y reporte del número también cuando el PR ya existe
  (commit 688c6497).
- T7 (follow-up 3, autorizado por el director): referencias duras a skills por nombre
  (R3-doc-path-1/2, de la review del commit 688c6497) — fail-forward explícito: las skills
  nombradas se resuelven contra el índice de AGENTS.md; ausente → WARN y continuar.
  `github-pr` con fallback a `gh pr create` directo si la skill no existe
  (commit 1d6d9e06).
- T9 (follow-up 5, director aplica los 3): R3-branch-timing-1 (verificación temprana de
  rama en Parse, re-verificada en la cola de PR), R3-doc-ref-1 (paths del manifiesto
  verificados en disco antes del handoff), R3-oddoc-claim-1 (referencias de commits
  precisadas en T6/T7 de este artefacto).
- T10 (follow-up 6, director aplica los 3): R3-001 (fail-forward del conflict check y
  registro del deep-read en el manifiesto), R3-002 (referencia stale a línea 48
  eliminada de esta evidencia), R3-003 (formato skill:// anotado como
  provider-dependiente).
- T11 (follow-up 7, FIX FINAL — director eligió "fix final y cierre"): alineación de
  las contradicciones auto-generadas de la novena ronda — R3-branch-gate-divergence-1
  (intro reconoce las guardas de rama como decisión del director, no pipeline),
  R3-clean-code-failforward-1 (única excepción de clean-code = ausencia física),
  R3-pr-skill-mismatch-1 (prompt menciona el fallback gh pr create). CIERRE DEL LOOP:
  esta fue la última ronda de fixes del ciclo de review; hallazgos futuros =
  follow-up post-merge.
- T12 (post-merge, autorizado por el director): 1) AGENTS.md — filas estáticas que
  citaban §Paso 6.5 y §anti-aplazamiento (secciones inexistentes en v5) reescritas
  hacia el harness ODD; 2) SKILL.md — nueva sección permanente "Contexto del
  director" (calidad producción, escala miles/decenas de miles DAU y miles
  concurrentes, estándares 2026 sin deprecados, gaming clásico + web3, docs oficiales
  primero, autocrítica, tests con instrucciones, cobertura por riesgo, cierre con
  trade-offs/seguridad/gaps, preguntar ante info crítica, comparar alternativas), y
  el manifiesto la entrega a cada subagente.

## Evidencia de verificación

- 2026-10-05: inspección directa — SKILL.md v5.0.0 sin pasos P0–P13, sin gates
  (Stryker/jscpd), sin clasificación; `clean-code` core obligatorio presente (fase
  Match local, sección Core obligatorio);
  `auto_invoke: false` en frontmatter.
- skill-sync: 125/127 procesadas, 2 skipped por auto_invoke=false (ship + enforce-skills);
  AGENTS.md diff = solo eliminación de la fila auto-invoke de enforce-skills.
- git status: cambios limitados a las superficies autorizadas (+ artefacto ODD).
- Verificación por inspección: documentación pasiva, sin runner de tests aplicable.
