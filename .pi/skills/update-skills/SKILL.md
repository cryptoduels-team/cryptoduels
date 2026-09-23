---
name: update-skills
description: >-
  Actualizar skills existentes con informacion nueva de Context7 y web.
  Detecta drift de versiones, issues resueltos, y nuevas best practices.
  Acepta nombre exacto (/update-skills tanstack-query), keyword conceptual
  (/update-skills react -> busca todas las skills de React), --group para
  actualizar por dominio, o --list para ver grupos disponibles.
  Flags: --all, --check-only, --deep, --group, --list.
argument-hint: "[--all|--check-only|--deep|--group <nombre>|--list] [nombre-o-keyword]"
trigger: "cuando necesites actualizar skills existentes con informacion nueva"
scope: root
auto_invoke:
  - "actualizar skill existente"
  - "detectar drift de versiones"
  - "sincronizar best practices"
  - "actualizar grupo de skills"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/drift-detection.md` — load only when implementing or reviewing version drift detection logic
> - `references/merge-strategy.md` — load only when deciding how to merge new information into an existing skill
> - `groups.yaml` — load only when processing --group or --list flags
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Update Skills — Actualizador de Skills Existentes

Actualizar skills existentes detectando drift de versiones, issues resueltos y nuevas
best practices. Complementa a `/learn` (que crea skills nuevas).

## Modos de invocacion

| Modo | Ejemplo | Comportamiento |
|------|---------|----------------|
| Individual | `/update-skills tanstack-query` | Actualiza 1 skill por nombre exacto |
| Keyword | `/update-skills react` | Busca y actualiza skills que matcheen keyword |
| Grupo | `/update-skills --group security` | Actualiza todas las skills del grupo secuencialmente |
| Listar | `/update-skills --list` | Muestra tabla de grupos disponibles |
| Todas | `/update-skills --all` | Procesa todas las skills |
| Solo check | `/update-skills --check-only tanstack-query` | Solo score de frescura, sin modificar |

---

## Modo --list (rapido, sin investigacion)

1. Leer `.pi/skills/update-skills/groups.yaml`
2. Generar tabla dinamicamente desde el YAML (NO hardcodear):

```
Para cada grupo en groups.yaml:
  | {grupo} | {count(skills)} | {descripcion} |
```

3. Mostrar tabla al usuario
4. Nota: algunas skills aparecen en multiples grupos (ej: `solidity-testing` en blockchain y testing). Esto es intencional.

---

## Modo --group (actualizacion por lotes)

### Flujo

1. **Parsear argumento**: extraer nombre del grupo de `--group <nombre>`
2. **Leer groups.yaml**: `.pi/skills/update-skills/groups.yaml`
3. **Validar grupo**: si no existe, mostrar error + tabla de grupos disponibles (como --list)
4. **Filtrar skills existentes**: para cada skill del grupo, verificar que `.pi/skills/<nombre>/SKILL.md` existe. Skills que no existen → warning y skip.
5. **Dedup entre grupos**: la invariant del registry (una skill en un grupo) lo garantiza ahora. Este skip es red de seguridad solo por si un duplicate se cuela (lo detecta `validate-skills.mjs` con `skill-in-multiple-groups`), en cuyo caso skip y reportar en el resumen del PR.
6. **Entrevista de alcance (simplificada)**: preguntar al usuario:
   - "¿Que motiva la actualizacion del grupo?" (version bump, refresh general, bug encontrado)
   - "¿Refresh rapido o profundo?" (normal vs --deep)
7. **Checkpoint**: antes de procesar, hacer `git stash` o commit del estado actual para rollback.
8. **Research compartida por familia**: antes de procesar skill por skill, identificar familias de skills que cubren la misma libreria/framework (ej: las 6 skills GSAP, las 3 skills TanStack). Para cada familia:
   - Resolver Context7 + WebSearch UNA vez para la libreria compartida
   - Distribuir el delta a todas las skills de la familia
   - Evita duplicar 18 queries Context7 + 24 WebSearch para 6 skills que cubren la misma libreria
9. **Procesar skills secuencialmente inline**: ejecutar el flujo completo de Fase A + B + C para cada skill, una a la vez. NO delegar a `sdd-apply` — ese sub-agente esta disenado para implementar tasks de SDD (specs → codigo), no para merge de documentacion. Ejecutar inline preserva el contexto acumulado entre skills de la misma familia.
    - Si una skill falla, registrar en lista de fallidas con tipo de fallo (ver #10) y continuar con la siguiente.
10. **Retry condicional de fallidas**: al terminar el batch, re-ejecutar las skills que fallaron (max 1 retry) solo si el fallo fue por red/servicio externo (Context7 down, WebSearch timeout). Si el fallo fue por complejidad de la skill (merge conflict, contenido ambiguo), NO reintentar — reportar al usuario para decision manual.

### Prompt para cada skill (ejecucion inline)

Cada skill se procesa inline (no delegada a sub-agente). El flujo por skill:

```
Actualiza la skill "{nombre}" en .pi/skills/{nombre}/.

Contexto: el usuario quiere actualizar el grupo "{grupo}" ({descripcion}).
Motivacion: {respuesta del usuario a la entrevista}.
Profundidad: {normal|deep}.

Sigue estas fases:

FASE A — DIAGNOSTICO:
1. Lee .pi/skills/{nombre}/SKILL.md y sus references/ si existen
2. Extrae versiones mencionadas, fecha ultima modificacion (git log)
3. Calcula score de frescura (0-100) con formula de drift-detection.md

FASE B — INVESTIGACION DELTA (si score < 80 o --deep):
4. Context7: resolve-library-id + query-docs para deltas
5. WebSearch: site:github.com releases, CHANGELOG.md, nuevas features, breaking changes
5b. Cross-check: verifica cada claim contra fuente primaria (GitHub releases, RFC, docs)
6. Si no hay deltas significativos → reportar "al dia" y terminar

FASE C — MERGE:
7. Merge incremental: preservar estructura, no borrar sin razon, aditivo
7b. verify-skills --check-only para score independiente
8. Quality gate: SKILL.md < 800 lineas post-merge (exceso → references/)
9. Adaptar al contexto CryptoDuels (stack, convenciones, espanol)

Reportar: skill | lineas | delta | score antes/despues (auto + independiente) | highlights

Guardar descubrimientos importantes en engram con project: 'cryptoduels'.
```

### Reporte consolidado

Al terminar todos los sub-agentes, mostrar tabla resumen:

```
| Skill | Estado | Score | Highlights |
|-------|--------|-------|------------|
| defi-security | Actualizada | 45→92 | +2 CVEs, +Ronin OP Stack notes |
| blockchain-game-security | Al dia | 88 | Sin cambios |
| security-hardening-app | Actualizada | 62→90 | +rate limiting Redis update |
| ... | ... | ... | ... |
```

Y totales: N actualizadas, N al dia, N con error, N skipped.

---

## Modo --all (procesar todas las skills)

### Flujo

1. **Listar todas las skills**: `Glob: .pi/skills/*/SKILL.md`
2. **Ordenar por volatilidad**: priorizar skills que cubren librerias con version pinned en `package.json` (mayor drift potencial). Luego por fecha de ultima modificacion (mas viejas primero).
3. **Branch automatica**: crear rama `chore/update-skills-<fecha>` antes de empezar. Esto aísla los cambios del trabajo en curso.
4. **Checkpoint de progreso**: escribir `.pi/skills/update-skills/.checkpoint.json` con la lista de skills procesadas y su estado. Esto permite resume si el proceso se interrumpe.
   ```json
   {
     "started_at": "2026-07-11T10:00:00Z",
     "branch": "chore/update-skills-2026-07-11",
     "skills": {
       "tanstack-query": { "status": "completed", "score_before": 45, "score_after": 92 },
       "gsap-core": { "status": "completed", "score_before": 78, "score_after": 95 },
       "ws-protocol": { "status": "in_progress" },
       "matchmaking-engine": { "status": "pending" }
     }
   }
   ```
5. **Resume**: si `.checkpoint.json` existe al iniciar, preguntar: "Checkpoint encontrado (N completadas, M pendientes). ¿Continuar desde donde quedo o empezar de nuevo?"
6. **Entrevista de alcance (simplificada)**: igual que --group.
7. **Research compartida por familia**: igual que --group (identificar familias, resolver una vez, distribuir).
8. **Procesar secuencialmente inline**: una skill a la vez, mismo flujo que --group. Actualizar `.checkpoint.json` tras cada skill.
9. **Dedup**: si ya procesada en este run, skip.
10. **Retry condicional de fallidas**: max 1 retry (solo fallos de red/servicio). Si siguen fallando, reportar al usuario.
11. **Reporte consolidado**: igual que --group.
12. **Cleanup**: al terminar, eliminar `.checkpoint.json` y mergear la rama `chore/update-skills-<fecha>` a la rama de trabajo.

> Nota: con 100+ skills, --all puede tomar mucho tiempo. El checkpoint + resume permite interrumpir y continuar. Considerar --group para lotes focales.

---

## Metodologia Individual/Keyword (4 fases, 9 pasos)

### Fase 0: PLANIFICACION (obligatoria)

> Antes de diagnosticar, entender que motiva la actualizacion y que espera el usuario.

#### Step 0: Entrevista de alcance

1. Hacer las siguientes preguntas al usuario (adaptar segun contexto):

| # | Pregunta | Proposito |
|---|----------|-----------|
| 1 | **¿Que motiva esta actualizacion?** (ej: "subimos de version", "encontre un bug documentado mal", "la skill contradice lo que descubri") | Entender el *trigger* — enfoca la investigacion |
| 2 | **¿Que secciones necesitan atencion?** (ej: "solo versiones", "los anti-patrones estan desactualizados", "falta documentar X patron") | Acotar scope — evita reescrituras innecesarias |
| 3 | **¿Hay info concreta que ya tienes?** (changelog, link a release, gotcha descubierto, snippet de codigo) | Capturar conocimiento del usuario — no investigar lo que ya sabe |
| 4 | **¿Refresh rapido o overhaul profundo?** (equivale a normal vs `--deep`) | Calibrar profundidad |

3. Con las respuestas, sintetizar un **brief de actualizacion**
4. Presentar el brief al usuario y pedir confirmacion
5. Proceder a Fase A con el brief como guia

---

### Fase A: DIAGNOSTICO

#### Step 1: Parseo y seleccion

Parsear argumento y detectar flags: `--all`, `--check-only`, `--deep`.

**Modo A — Nombre exacto**: `/update-skills solidity-ronin`
- Match directo con `.pi/skills/<nombre>/SKILL.md`
- Si no existe → sugerir usar `/learn` en su lugar

**Modo B — Concepto/keyword**: `/update-skills ronin` o `/update-skills contracts`
- Buscar en AGENTS.md todas las skills que matcheen el keyword
- Si matchea 2+ skills → presentar lista al usuario

**Modo C — Todas**: `/update-skills --all`
- Listar todas las skills ordenadas por volatilidad

#### Step 2: Analisis de la skill actual

Leer la skill completa y extraer metricas:

```
Read: .pi/skills/<nombre>/SKILL.md
Read: .pi/skills/<nombre>/references/*  (si existen)
```

Extraer:
- Lineas totales del SKILL.md
- Versiones mencionadas
- Secciones con contenido volatil ("Known Issues", "Upcoming", "Beta", "Experimental")
- Fecha de ultima modificacion: `git log -1 --format=%ci .pi/skills/<nombre>/SKILL.md`

#### Step 3: Score de frescura

Calcular un score 0-100. La formula completa y factores de penalizacion viven en `references/drift-detection.md` (unica fuente — no duplicar aqui).

| Score | Estado | Accion |
|-------|--------|--------|
| 80-100 | Fresca | Solo verificar links |
| 50-79 | Envejeciendo | Investigar deltas |
| 0-49 | Obsoleta | Investigacion profunda |

Con `--check-only`: reportar score y detenerse. No modificar nada.

Para mas detalle, ver `references/drift-detection.md`.

---

### Fase B: INVESTIGACION DELTA

> Solo ejecutar si score < 80 (o `--deep` fuerza investigacion siempre).

#### Step 4: Documentacion oficial (Context7 HTTP API)

**Fail-closed**: Si `CONTEXT7_API_KEY` no esta definido, STOP y pedir al usuario crear una key gratuita en https://context7.com/dashboard. Nunca llamar la API sin key (limites bajos + bloqueo mensual).

Usar la API HTTP de Context7:

```bash
AUTH="Authorization: Bearer $CONTEXT7_API_KEY"

# 1. Resolver library ID
curl -s -H "$AUTH" \
  "https://context7.com/api/v2/libs/search?libraryName=<libreria>"

# 2. Obtener docs (enfocado en DELTAS)
curl -s -H "$AUTH" \
  "https://context7.com/api/v2/context?libraryId=/owner/repo&query=Whats+new+in+<libreria>+since+<version-en-skill>"

curl -s -H "$AUTH" \
  "https://context7.com/api/v2/context?libraryId=/owner/repo&query=Breaking+changes+<libreria>+<version-actual>"
```

Con `--deep`: anadir query: "Migration guide <libreria> <version>" (total: 3 queries Context7). Ademas, --deep activa verificacion contra source code del repo y/o correr la tool real para validar ejemplos.

**Nota**: `npx ctx7 setup` solo instala el servidor MCP (eliminado de esta guia). No lo references como metodo de consulta.

#### Step 5: Busqueda complementaria

```
WebSearch: "site:github.com <org>/<repo> releases <año>"
WebSearch: "<libreria> CHANGELOG.md <version-actual>"
```

Con `--deep`: anadir 2 busquedas mas (total: 4 WebSearch):
```
WebSearch: "<libreria> deprecations <version-actual>"
WebSearch: "<libreria> breaking changes migration guide"
```

> **Quality Gate G2a**: Priorizar fuentes primarias (GitHub releases, CHANGELOG.md, RFCs, docs oficiales). Los blogs de terceros son complementarios, nunca fuente unica para claims que afectan el merge.

#### Step 5b: Cross-check de claims contra source oficial

> Antes de mergear, validar que la informacion obtenida de Context7/WebSearch es correcta. No confiar ciegamente en output de LLM-harvested docs.

Para cada claim significativo (nueva version, breaking change, nuevo patron, deprecation):

1. **Identificar la fuente primaria**: GitHub release notes, RFC, CHANGELOG.md raw, docs oficiales — NO un blog de terceros
2. **Cross-check**: comparar el claim contra la fuente primaria via `WebFetch` o la API HTTP de Context7 (`curl` a `api/v2/context`)
3. **Marcar verificacion**: cada claim que entra al merge debe tener `[verified: <fuente>]` o `[unverified: <razon>]`

```
[VERIFY] Claim: "Wagmi v2.14 anade useSimulateContract"
[VERIFY] Source: site:github.com wevm/wagmi releases v2.14
[VERIFY] Resultado: confirmado en release notes ✓

[VERIFY] Claim: "Zod 4.4 corrige prototype pollution"
[VERIFY] Source: site:github.com colinhacks/zod CHANGELOG.md
[VERIFY] Resultado: confirmado en v4.4.0 ✓
```

**Quality Gate G2b**: Si un claim no puede verificarse contra fuente primaria → marcar como `[unverified]` en el merge y notificar al usuario. NO bloquear, pero SI ser transparente sobre la certidumbre.

**Quality Gate G2**: Si no hay deltas significativos tras Steps 4-5b → reportar "Skill al dia" y terminar.

---

### Fase C: MERGE Y VALIDACION

#### Step 6: Merge incremental

Principios de merge (detallados en `references/merge-strategy.md`):

- **Preservar estructura**: mantener las mismas secciones y headings. No reorganizar.
- **No borrar sin razon**: cada eliminacion con justificacion explicita.
- **Aditivo por defecto**: anadir info nueva, no reescribir lo existente.
- **Evergreen intocable**: no modificar conceptos core o principios.

**Quality Gate G3 — Limite 800 lineas**: Si > 800 tras merge, mover exceso a references/. Las skills son documentos de referencia, no codigo de produccion — 800 es el limite apropiado (el doble que codigo).

#### Step 6b: Sincronizar rules.yaml (CONTRATO VERIFICABLE — solo si existe)

> **Condicional**: este paso SOLO ejecuta si el skill tiene `references/rules.yaml`. Si no existe, skip este paso. Excepcion: las skills de pipeline/procedimiento (ver lista canonica en la cabecera de groups.yaml) nunca llevan rules.yaml — describen *como trabajar*, no conocimiento verificable del stack.

Tras actualizar el SKILL.md, el contrato de verificacion (`references/rules.yaml`) debe reflejar los mismos cambios. Sin esto, `verify-skills` detecta DRIFT entre lo documentado y lo verificado.

**Formato del archivo** (schema v1 — ver `verify-skills` SKILL.md seccion "Formato de reglas"):

```yaml
# Reglas verificables — Skill: {skill-name}
# Formato: v1
# Mantenido por update-skills / learn. Consumido por verify-skills.

rules:
  - id: {skill-name}/{rule-id}
    type: config | anti-pattern | version | pattern | convention | llm-eval
    target: "{glob pattern}"
    expect: "{expected value or pattern}"
    description: "{what this rule checks}"
    severity: error | warn | info
```

**I. Version Sync** — Si el merge modifico una version de libreria:

1. Leer `references/rules.yaml` si existe
2. Buscar reglas con `type: version` donde `expect` coincida con la libreria actualizada
3. Por cada match, actualizar `expect` a la nueva version
4. Si no existe regla de version para esa libreria pero es una dependencia core del proyecto, anadirla al array `rules:`

**II. Rule Evolution** — Tras el merge, evaluar cada delta significativo:

> Pregunta: "Esta nueva informacion es verificable mecanicamente via grep/AST?"

Si es SI → anadir entrada al array `rules:` en `references/rules.yaml`:

| Si el delta contiene... | Tipo de regla a crear |
|---|---|
| Nueva version minima / breaking change | `type: version` con `expect` actualizado |
| Nuevo anti-patron documentado | `type: anti-pattern` con `expect` extraido del texto |
| Nueva convencion / best practice | `type: convention` con `expect` y `severity` |
| Nueva restriccion de seguridad | `type: anti-pattern` con `expect` y `severity: error` |

Usar el formato array `rules:` del schema v1. Asignar `id` como `{skill-name}/{topic}`.

Si no existe `references/rules.yaml`, skip este paso. Las skills de pipeline/procedimiento nunca llevan rules.yaml (ver cabecera de groups.yaml).

### Anti-patrones del refresh (verificados en el port del 2026-09-10)

Un refresh profundo puede escribir contenido dañado que **pasa los parsers**. Verificar SIEMPRE
antes de aprobar el diff, no leerlo a ojo:

| anti-patron | sintoma | deteccion |
|-------------|---------|-----------|
| **Frontmatter soldado** | `description:` seguido de una linea sin indentar, o de texto del cuerpo pegado al final de la descripcion | parsear el bloque `---` con un YAML parser real; a ojo parece correcto |
| **Reindentacion estructural** | el YAML sigue siendo valido pero una clave cambia de padre (ej. `trusted_types` sale de `versions:` y pasa a hermano suyo) | comparar la estructura **parseada** contra el commit base, no solo que parsee: la validez no es equivalencia estructural |
| **Ruta muerta tras migracion** | `target:` / `filePattern:` apuntando a un arbol que ya no existe (`.opencode/**` cuando el registro vive en `.pi/skills`) | buscar el prefijo del arbol en todo `rules.yaml` y contrastarlo con el arbol real; una regla cuyo target no matchea nada nunca dispara |

El mojibake CP1252 (`â€”`, `Ã³n`, `Â§`) es un cuarto defecto observado, pero es cosmetico: se
repara con un decodificador reversible, nunca con una tabla de sustitucion a ciegas.

#### Step 6c: Diff approval gate

> Antes de escribir cambios al disco, mostrar el diff propuesto al usuario para aprobacion. El usuario aprobo el PLAN en Step 0, pero no ha visto QUE se va a cambiar especificamente.

1. Compilar lista de cambios propuestos (secciones afectadas, lineas a anadir/modificar/eliminar)
2. Presentar resumen estructurado:

```
Cambios propuestos para {skill-name}:
  [+] Anadir seccion "Known Issues": 2 entradas nuevas
  [~] Modificar version: v5.88 → v5.90.19
  [-] Eliminar workaround: issue #123 resuelto
  [+] rules.yaml: nueva regla {skill}/{id}
```

3. Preguntar: "Aplicar estos cambios? (y/n)"
4. Si "n" → preguntar que ajustar, volver a Step 6 con feedback
5. Si "y" → proceder a escribir

**Quality Gate G3b**: NO escribir al disco sin approval explicito del diff. Excepcion: `--auto` mode (el usuario ya delego confianza).

#### Step 7: Validar y reportar

**Reporte al usuario:**

```
Skill actualizada: .pi/skills/<nombre>/
  SKILL.md (XXX lineas, delta: +/-N)
  rules.yaml (Y reglas, delta: +/-N)

Cambios:
- [+] Seccion "Known Issues": 2 resueltos, 1 nuevo
- [~] Version bumped: v5.88 → v5.90.19
- [+] Nuevo patron: <descripcion breve>
- [~] rules.yaml: version expect actualizado (v5.88→v5.90.19)
- [+] rules.yaml: nueva regla <skill>/<id> (convention: <descripcion>)

Fuentes:
- Context7: <libreria> (X queries)
- WebSearch: X resultados relevantes

Score de frescura: 45/100 → 92/100
Score de contrato: rules.yaml sincronizado
```

#### Step 7b: Verificacion independiente (verify-skills)

> El score "despues" es auto-reportado — el mismo agente que hizo el update lo calcula. Para evitar sesgo, correr verificacion independiente.

Tras el merge, ejecutar `verify-skills --check-only <skill-name>` para obtener un score independiente basado en rules.yaml y contenido del SKILL.md.

```
[VERIFY] verify-skills --check-only {skill-name}
[VERIFY] Score independiente: 89/100 (vs auto-reportado 92/100)
[VERIFY] Delta: -3 puntos (margen aceptable)
```

Si el delta entre auto-reportado y independiente es > 10 puntos → investigar discrepancia y ajustar. Incluir ambos scores en el reporte final.

#### Step 8: Sincronizar AGENTS.md (skill-sync)

Tras actualizar cualquier skill, ejecutar `skill-sync` para regenerar las tablas de auto-invocacion en `AGENTS.md`. Sin esto, AGENTS.md queda desincronizado con el contenido actualizado.

```bash
node .pi/skills/skill-sync/assets/sync.mjs
```

**Quality Gate G8**: AGENTS.md debe estar sincronizado tras el update. Verificar con `--check` mode.

## Flags

| Flag | Efecto |
|------|--------|
| `--all` | Procesar todas las skills |
| `--check-only` | Solo calcular score de frescura, no modificar nada |
| `--deep` | 3 Context7 + 4 WebSearch + verificacion contra source code. Fuerza investigacion aunque score >= 80. --deep no es solo mas busquedas — es verificacion mas profunda: cross-check claims contra source code del repo, correr la tool real si es posible, validar ejemplos contra comportamiento actual. |
| `--group <nombre>` | Actualizar todas las skills del grupo secuencialmente inline |
| `--list` | Mostrar tabla de grupos disponibles |

## Quality Gates

| Gate | Punto | Criterio | Si falla |
|------|-------|----------|----------|
| G0 | Step 0 | Brief aprobado por usuario | Refinar preguntas o cancelar |
| G1 | Step 1 | Skill existe | Sugerir `/learn` |
| G2 | Steps 4-5b | Hay deltas significativos | Reportar "al dia", terminar |
| G2a | Step 5 | Priorizar fuentes primarias sobre blogs | Marcar claim como unverified |
| G2b | Step 5b | Claims verificados contra source primaria | Marcar [unverified], notificar |
| G3 | Step 6 | SKILL.md < 800 lineas post-merge (skills son docs de referencia, no codigo) | Mover exceso a references/ |
| G3b | Step 6c | Diff aprobado por usuario antes de escribir | Volver a Step 6 con feedback |
| G4 | --group | Grupo existe en groups.yaml | Mostrar grupos disponibles |
| G5 | --group | Skill del grupo existe en disco | Warning y skip |
| G6 | Step 6b | Version sync: rules.yaml actualizado si hay `type: version` | Incluir en reporte como "sin cambios" si no hay reglas de version |
| G7 | Step 6b | Rule evolution: no perder reglas existentes. Siempre ADDITIVO, nunca borrar sin justificacion | Anadir, nunca eliminar del rules.yaml |
| G8 | Step 8 | AGENTS.md sincronizado via skill-sync | Ejecutar skill-sync |
| G9 | Step 7b | Score independiente (verify-skills) dentro de 10 pts del auto-reportado | Investigar discrepancia |

## Gate antes del PR (obligatorio)

Nunca abras un PR rojo. Antes de abrirlo, ejecuta **todas** estas verificaciones
y espera a que pasen. Si alguna falla, repara y repite hasta que todo pase.

### Verificaciones

1. `node scripts/skills/validate-skills.mjs` — debe terminar con `OK — skills layer is consistent.`
2. `pnpm test:skills` — cada test debe pasar (contar pass/fail al final).
3. `node .pi/skills/skill-sync/assets/sync.mjs` — regenera `AGENTS.md`. Luego `node .pi/skills/skill-sync/assets/sync.mjs --check` debe decir `AGENTS.md is in sync.`

Si alguna falla: no abras el PR. Repara la causa raiz y repite las verificaciones.

### Reglas de redaccion

- **Cita fuente, nunca memoria**: toda version o claim de pin debe venir del repo (`package.json`, `pnpm-lock.yaml`, `contracts/package.json`, los `uses:` en `.github/workflows/*.yml`, o commit SHA remoto de un repositorio oficial). Si una dependencia esta pinneada por SHA, no inventes un version release para ella.
- **`Verificado:` es la fecha de hoy**: usa `date +%F`. Una fecha futura es un defecto.
- **`rules.yaml` solo tipos y severidades validadas**: en la seccion `type` solo valores del spec (`config`, `anti-pattern`, `version`, `pattern`, `convention`, `llm-eval`, `n/a`, `note`, `discovery`). En `severity` solo `error`, `warn`, `info`.
- **`description` en frontmatter max 1024 chars**: `validate-skills.mjs` lo verifica.

### Reglas de scope

- **Solo las skills de tu grupo**: nunca edites `AGENTS.md` a mano (regenera con skill-sync), nunca toques una skill de otro grupo, nunca edites `groups.yaml`.
- **Una skill, un grupo**: si el registry la asigna a otro grupo, saltala y reportalo en el resumen del PR.
- **Fail closed**: si un hecho no puede verificarse, mantén el texto existente y marcalo como pending (no inventes).

## References

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/drift-detection.md` | Patrones para detectar desactualizacion | Step 2-3, calcular score |
| `references/merge-strategy.md` | Como hacer merge sin romper estructura | Step 6, antes de editar |
| `groups.yaml` | Indice de skills por dominio | --group, --list |
