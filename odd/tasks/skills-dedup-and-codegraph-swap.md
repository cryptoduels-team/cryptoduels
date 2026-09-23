# Feature: skills-dedup-and-codegraph-swap

## Objetivo
Dos trabajos autorizados por el director (2026-09-22) en **un solo cambio coherente**:

1. Eliminar del proyecto la familia `ponytail` (5 skills) y `grill-with-docs`
   "en su totalidad", incluyendo su refactor de referencias en el pipeline ODD.
2. Sustituir el grafo externo `code-review-graph` por el **`codegraph` que sí usa
   Gentle Shell**, reconstruyendo con herramientas propias las señales que el CLI
   externo aportaba y el nuevo no cubre.

Van juntos porque comparten archivos (`enforce-skills`, `enterprise-review`):
separarlos obligaría a tocar dos veces los mismos puntos de anclaje.

## Contexto verificado antes de escribir (hechos, no supuestos)
1. **La premisa de duplicación NO se sostiene.** `gentle-pi 3.5.0` no contiene nada
   equivalente: 0 menciones de `YAGNI`, `over-engineer`, `laziest`, `grill` o
   `interview` en todo el paquete. Sus 13 skills son PR hygiene, docs, comments,
   `judgment-day`, `rdd-defect-workflow` y tooling de skills.
2. **Ambas son load-bearing en ODD.** `ponytail` es "Core obligatorio… leídas
   completas en TODA tarea, incluida TRIVIAL" (`enforce-skills` ×6 líneas) y su
   regla anti-aplazamiento se llama literalmente `ponytail: tueste al tocarlo`
   (`enforce-skills`, `enterprise-review` ×2, `ship`). `grill-with-docs` es el paso
   **P6.5 grill gate** (el orquestador lo lee como guía interna) y está en
   `AGENTS.md`, `brief-format.md`, `desglose-format.md`. Además hay **5 slash
   commands** `/ponytail*` en `.pi/prompts/`.
3. **`code-review-graph` sí estaba instalado**: CLI v2.3.8 vía `uv tool`
   (+ `crg-daemon`), grafo derivado de 174 MB, y 5 skills + ADR 0010 + `tools/README`
   + excludes lo referencian.
4. **`codegraph` lo provee gentle-pi**, no el runtime base: extensión
   `extensions/codegraph-tools.ts`, envoltura de `@colbymchenry/codegraph` (npm,
   v1.6.0, MIT) con `init`/`query`/`explore`, y declarado en las allowlists de
   `gentle-ai-explore.md` y `sdd-explore.md` con instrucción de usarlo **antes** que
   read/grep/find (fallback solo si falla).
5. **Cobertura medida en este repo**: `codegraph init` indexó 1854 archivos /
   15.939 nodos / 65.513 aristas en 2,6 s (DB 79,5 MB). `query`, `callers`,
   `impact` y `affected` devuelven resultados correctos.
6. **Gap de cobertura**: `code-review-graph` aporta `communities`,
   `architecture`, `refactor dead_code`, `large-functions` y
   `detect-changes --brief`; `codegraph` no los expone.
7. `.codegraph/` **no estaba ignorado** en `.gitignore` ni en los excludes de
   TruffleHog. El repo usa **Biome** (no ESLint en raíz), tiene `jscpd` y **tgrep
   1.0.8** disponible con el gap documentado de directorios ocultos.

## Decisiones del director
1. **Borrar todo y refactorizar ODD ahora** (no mover a ámbito global, no frenar,
   no conservar ponytail).
2. **Swap completo del grafo** + **reconstruir señales con lo nuestro**: no híbrido,
   no conservar el CLI para arquitectura.
3. Reconstrucción sin dependencia externa nueva: `codegraph` para lo estructural,
   tgrep para lo textual, Biome para complejidad/tamaño, `jscpd` para duplicación.
4. ADR 0010 **no se reescribe**: se supersede su cláusula con **ADR 0011**.

## Mapa de reconstrucción de señales
| Señal perdida | Reconstrucción propia |
|---|---|
| `query callers_of` / `tests_for` / `impact` / `flows` | `codegraph callers` / `affected` / `impact` / `explore` |
| `refactor dead_code` | `codegraph callers <sym>` con 0 resultados + Biome `noUnusedVariables`/`noUnusedImports` (preset recommended) |
| `large-functions --min-lines` | Biome `complexity/noExcessiveCognitiveComplexity` (proxy de complejidad, no LOC) |
| `detect-changes --brief` (risk score) | `codegraph affected` (tests por archivo) + revisión del diff; sin score numérico |
| `communities` / `architecture` (coupling, drift) | `codegraph callers` por símbolo de dominio para verificar la Dependency Rule + `codegraph impact` para radio de impacto; **la señal de comunidades queda degradada y se declara como tal en ADR 0011** |
| marcadores TODO/FIXME | tgrep con exclusión de `.git` (verificado: `--hidden` entra a `.git/gentle-ai/`) |

## Tareas
- [x] **T1 — Borrar las skills y sus comandos**: `.pi/skills/ponytail{,-audit,-debt,-help,-review}/`, `.pi/skills/grill-with-docs/` (SKILL.md + 2 references), `.pi/prompts/ponytail*.md` (5).
  - Check: ningún directorio/archivo de esos existe; `ls` no los lista.
- [x] **T2 — Refactorizar las referencias de ODD**: `enforce-skills/SKILL.md` (Core obligatorio = `clean-code`; P6.5 grill gate = clarify nativo del harness) + sus 3 references, `enterprise-review/SKILL.md`, `ship/SKILL.md`, `.pi/agents/code-reviewer.md`, `.pi/agents/code-simplifier.md`, `.pi/skills/skill-sync/**`, `scripts/skills/validate-skills.mjs` (PIPELINE_SKILLS) y `.pi/skills/update-skills/groups.yaml` (header en prosa).
  - Check: `pipeline-list-drift` en verde (set y prosa sincronizados) + 0 referencias residuales.
- [x] **T3 — Swap del grafo en la documentación viva**: `clean-architecture/**`, `analyze-new-repo/SKILL.md`, `mcp-security/**`, `enforce-skills` (repunte), `enterprise-review` (Paso 0.6), `tools/README.md`, `scripts/setup-hooks.sh`, `scripts/security-sbom.sh`.
  - Check: 0 referencias a `code-review-graph` fuera de ADR 0010 y del ADR nuevo.
- [x] **T4 — Reconstruir señales**: documentar en las skills el mapa de arriba. Desviación: no se tocó `biome.json` porque `complexity/noExcessiveCognitiveComplexity` ya está activa en el preset `recommended` (la señal se consulta on-demand, ver Hallazgo 6).
  - Check: `codigo` = `pnpm exec biome check .` sin errores nuevos; regla visible.
- [x] **T5 — Ignorar el índice derivado**: `.codegraph/` en `.gitignore`, `.trufflehogignore` y `scripts/hooks/trufflehog-excludes.txt`; retirar `.code-review-graph` de los excludes que se van.
  - Check: `git status --porcelain` no muestra `.codegraph/`.
- [x] **T6 — ADR 0011** en `docs/adr/0011-codegraph-replaces-code-review-graph.md` que supersede la cláusula de ADR 0010 (decisión, consecuencias, gap declarado) + entrada en `docs/README.md`.
  - Check: índice actualizado; ADR 0010 intacto (no se reescribe).
- [x] **T7 — Desinstalar el CLI y borrar el grafo viejo**: `uv tool uninstall code-review-graph` + `rm -rf .code-review-graph` (174 MB). Operación de máquina: sin commit.
  - Check: `command -v code-review-graph` vacío; `code-review-graph` y `crg-daemon` ausentes de `uv tool list`.
- [x] **T8 — Regenerar artefactos**: `.atl/skill-registry.md`, tablas de `AGENTS.md` (skill-sync), reindexado de tgrep.
  - Check: registry sin las 6 skills; `AGENTS.md` sin filas ponytail/grill.
- [x] **T9 — Verificación final**: suite de `scripts/skills/validate-skills.test.mjs`, `biome check`, `tsc` de paquetes tocados, y barrido de referencias residuales = 0 (excluyendo artefactos derivados `.tgrep/`, `.git/`, `.stryker-tmp/`).
  - Check: todo en verde; evidencia registrada abajo.

## Evidencia de verificación

| Comando | Resultado |
|---|---|
| `pnpm run validate:skills` | `OK — skills layer is consistent` (128 skills · 115 rules.yaml files · 1561 rules) |
| `pnpm run test:skills` | 49 tests · 14 suites · 49 pass · 0 fail |
| `pnpm exec biome check scripts/skills skills` | limpio, sin errores |
| `node .pi/skills/skill-sync/assets/sync.mjs --check` | sincronizado tras regenerar AGENTS.md (fallaba antes; esa fue la prueba de que el artefacto generado estaba obsoleto) |
| Suites de bulkhead (muestreo) | 2 archivos · 10 tests · 10 pass |
| `pnpm exec tsc --noEmit -p apps/worker/tsconfig.json` | limpio, sin errores |

## Hallazgos y desviaciones

1. **La premisa de duplicación no se sostuvo.** `gentle-shell` no contiene contenido equivalente YAGNI / over-engineer / `grill`; se informó antes de borrar y el director confirmó la eliminación.
2. **Resúmenes incompletos de tres writers delegados.** El primero dejó 10+ referencias a `grill` en `enforce-skills` (incluyendo un rename a medio camino: `clarify:` en un archivo, `grill:` en otro). El segundo dejó `enterprise-review` Paso 0.6, `rag-security` (4 archivos) y `tgrep-exploration` intactos. Ninguno tocó `skills/update-skills.mjs`. Todas las lagunas fueron detectadas por el barrido independiente del orquestador padre, nunca por los resúmenes de los writers.
3. **`skills/update-skills.mjs` aún contenía lógica muerta de la familia ponytail** a pesar de que CI la lintea.
4. **ADR 0011 primera versión:** contenía una comparativa de velocidad no medida y presentaba la instalación de npm sin pin de versión como un beneficio (ambos corregidos); se añadió la cláusula de supersesión de ADR 0010 que faltaba.
5. **El pre-commit reviewer bloqueó el primer commit** por un `console.warn` preexistente en `bulkhead.ts`, ahora abonado con el logger estructurado.
6. **`biome.json` no se tocó deliberadamente** porque `complexity/noExcessiveCognitiveComplexity` ya está activa en el preset `recommended`.

## No-alcance
- No se reescribe ADR 0010 (solo se supersede su cláusula del grafo).
- No se toca `tgrep` ni su ADR: el gap de directorios ocultos es preexistente.
- No se agregan dependencias nuevas (la reconstrucción usa lo ya presente).
- No se borra `.tgrep/` ni `.stryker-tmp/` (derivados, ya ignorados).
