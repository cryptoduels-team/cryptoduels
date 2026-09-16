# ODD — Auditoría de normas GGA + norma anti-mojibake + pin qwen3.8-flash

## Objetivo

Auditar `GGA-rules.md` en busca de fallos, incorporar las recomendaciones relevantes del repo
upstream `gentleman-guardian-angel` v2.10.1, y añadir la norma de bloqueo de mojibake y derivados
(originada en el incidente real de ficheros con U+F03A filtrados en `main`, cerrado con PR #1232).

Además, por orden directa del director: el reviewer de GGA pasa de `qwen3.6` a la variante 3.8
declarada por el provider (`qwen3.8-flash` — es la única 3.8 disponible en models.json).

## Clasificación

MODERADO · TDD: aplicado vía el consumidor real de las normas (`gga run`) · Motor de revisión del
cierre: `code-review` inline-first (designación explícita del director).

## Evidencia del RED (doble capa — capturada en `/tmp/gga-red-run.txt` y `/tmp/gga-red-proper.txt`)

Fixture: `gga-smoke<U+F03A>mojibake.js` (5 líneas triviales, staged, matchea `FILE_PATTERNS`).

1. **Capa de visibilidad (nueva — hallazgo no previsto en el brief):** `gga run` sin override dice
   *"No matching files staged for commit"* y sale 0. Causa raíz verificada: `git diff --cached
   --name-only` escapa paths no-ASCII por `core.quotepath=true` (default) → gga recibe
   `"gga-smoke\357\200\272mojibake.js"` **con comillas** → el suffix-match de `get_staged_files`
   (bin/gga L1055-1090) compara terminar en `.js` y el string termina en `.js"` → sin match.
   **Todo fichero mojibake es estructuralmente invisible para el reviewer GGA**, no solo sin regla.
2. **Capa de reglas (A1 del brief):** con `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotepath
   GIT_CONFIG_VALUE_0=false gga run` → **STATUS: PASSED**. El reviewer *ve* el defecto (lo nombra
   en Notes: *"The filename contains U+F03A (a Private Use Area character)"*) pero no puede
   rechazarlo porque la norma no existe. RED confirmado: el comportamiento deseado no ocurre.

## Alcance aprobado (grill, opción "todo")

| Fichero | Cambio |
|---|---|
| `GGA-rules.md` | (1) 2 bullets REJECT de mojibake/encoding en General: filenames fuera de `[A-Za-z0-9._/-]` (U+F03A, U+FFFD, BOM, zero-width, bidi controls, homoglyphs) + identificadores/literales máquina con invisibles/homoglyphs (clase Trojan-Source), con exención explícita de prose español. (2) Correcciones de corrupción: `anadir`→`añadir` (L37), `caminhos fondos-adjacentes`→`rutas adyacentes a fondos` (L41), `title case`→`sentence case` (L13). (3) A11: el cap de 400 líneas pasa a citar `.ts/.tsx/.js/.jsx/.mjs/.sol`. (4) A3/A4: criterios medibles para YAGNI (consumidor en el diff) y comentarios (QUÉ vs POR QUÉ). |
| `.gga` | `PROVIDER="pi:nan/qwen3.6"` → `"pi:nan/qwen3.8-flash"` (smoke `GGA-38-SMOKE-OK` verificado). |
| `scripts/hooks/pre-commit.sh` | (1) Guard contra upstream #133: si `RULES_FILE` no existe, skip con warning en vez de dejar que `gga run` bloquee todo commit. (2) Inyección `core.quotepath=false` vía `GIT_CONFIG_*` env antes de `gga run` — cierra la capa de invisibilidad en producción y sobrevive a clones frescos. |

Descartado por evidencia: A5 (knip.json ya es el registro), A6 (PREFER = "note but won't fail"
según docs/rules-file.md upstream), A8 (gitignore ya excluye build outputs), A9 (FIRST LINE
compatible con STRICT_MODE=false), A10 (rules/ tiene los 16 ficheros), A12 (TODOs alinea con
clean-code). Correcciones honestas al subagente explorador: A2 no era inversión lógica sino
redacción corrupta; A6/A5/A8/A9/A10 se retiraron al verificar de primera mano.

## Recomendaciones upstream incorporadas (gh api, commit v2.10.1)

- **#126 (security)**: `.gga` se ejecuta como shell — nuestro `.gga` es assignments-only
  (verificado); se documenta la disciplina, el fix estructural es upstream.
- **#133 (bug)**: check de RULES_FILE antes del check de staged files → guard en el hook.
- **#84/#106 (anti-alucinación)**: reglas medibles y ancladas → refuerza A3/A4 en el alcance.
- **Nueva recomendación para upstream**: `get_staged_files` debería usar `git -c core.quotepath=false …`
  para no quedarse ciego ante nombres no-ASCII (se documenta en el PR).

## Criterio de aceptación (GREEN)

`gga run` (con quotepath env) sobre el fixture staged debe devolver **STATUS: FAILED** citando la
norma de mojibake. Tras la evidencia, se elimina el fixture (no entra en el PR).
