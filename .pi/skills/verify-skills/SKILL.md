---
name: verify-skills
description: >-
  Verify skill content against actual project code. Detects violations (code contradicts skill),
  not-implemented patterns (skill documents something not yet coded), and drift (version mismatches).
  Reads references/rules.yaml from each skill. Supports llm-eval for semantic rules. In --group mode,
  uses sequential sub-agents via el mecanismo de sub-agentes del runtime. Pre-filters by directory existence to collapse noise in
  pre-implementation. Read-only — never modifies project code or skills.
  Triggers on verify-skills, verify, audit skills, check compliance, skill coverage.
trigger: "cuando se quiere verificar que el proyecto cumple lo documentado en las skills"
scope: all
auto_invoke:
  - "Verifying skill compliance against codebase"
  - "Auditing implementation coverage"
  - "Checking if code follows documented patterns"
allowed-tools: Read, Glob, Grep, Bash
metadata:
  priority: 80
---

# Verify Skills — Auditor de Coherencia Skills vs Proyecto

Verifica que el contenido de las skills se cumple en el codigo real del proyecto.
Complementa a `/update-skills` (que actualiza skills con info externa).

## Diferencia clave

| Aspecto | `/update-skills` | `/verify-skills` |
|---------|------------------|-------------------|
| Pregunta | "Esta skill actualizada?" | "El proyecto cumple lo que dice esta skill?" |
| Fuente de verdad | Docs externos (changelogs) | Codigo del proyecto (grep, read) |
| Output | Skill editada | Reporte de gaps |
| Accion | Edita SKILL.md | **NUNCA edita nada** — solo reporta |

## Formato de reglas (rules.yaml)

Cada skill puede tener `references/rules.yaml` — el contrato verificable entre la documentacion y el codigo real.

```yaml
# Reglas verificables — Skill: {skill-name}
# Formato: v1
# Mantenido por update-skills / learn. Consumido por verify-skills.

rules:
  - id: ws-01
    type: config
    target: "apps/worker/**"
    expect: "perMessageDeflate: false"
    description: "WebSocketServer debe tener compresion desactivada"

  - id: ws-02
    type: anti-pattern
    target: "**/package.json"
    expect: "socket.io"
    description: "No usar Socket.IO"

  - id: ws-03
    type: version
    target: "apps/worker/package.json"
    expect: "ws@^8.20.0"
    description: "ws debe estar en version 8.20+"

  - id: dp-01
    type: llm-eval
    target: "apps/web/src/"
    expect: "Los callbacks pesados deben memoizarse con useCallback"
    description: "Componentes deben memoizar callbacks"
    severity: warn
```

### Tipos de regla

| Tipo | Como verifica | VIOLATION? | Ejemplo |
|------|---------------|------------|---------|
| `config` | Extract key from `expect` (before `: `), grep key, compare value. Bare-value: grep presence | Si (contradictory value) | Buscar `perMessageDeflate: false` |
| `anti-pattern` | Grep expect (regex) in target. If found → VIOLATION. If not → OK | Si (pattern found) | Buscar `socket.io` |
| `version` | Leer package.json, extraer range de `expect`, comparar con semver.satisfies | No (DRIFT instead) | Comparar `ws@^8.20.1` |
| `pattern` | Grep expect (regex) in target. If exists → OK. If not → NOT_IMPL | No (NOT_IMPL if missing) | Buscar `safeParse` |
| `convention` | Glob target para verificar estructura de directorios | No (NOT_IMPL if missing) | Verificar que `apps/web/src/games/` existe |
| `llm-eval` | Evaluacion cualitativa via sub-agente (ver Fase B) | Si (≥3 instancias) | "Los callbacks deben memoizarse" |
| `n/a` | Regla que no aplica a este proyecto (por ejemplo, extensiones MCP en un proyecto sin servidores MCP) | No (informativo) | "CryptoDuels no implementa servidores MCP" |
| `note` | Regla informativa que no mapea a una verificacion mecanica en el codigo | No (informativo) | Hallazgo documentado sin grep verificable |
| `discovery` | Regla que captura un resultado de investigacion, aun no verificado mecanicamente | No (informativo) | Patron detectado en revision pendiente de confirmacion |

### Interpretacion de `expect`

El campo `expect` se trata como **regex** (expresion regular) en los tipos `anti-pattern` y `pattern`. El tipo `config` usa regex solo cuando `expect` no contiene `: ` (ver `references/type-verification.md`). El tipo `version` usa semver.satisfies, no regex. Los tipos `convention` y `llm-eval` no usan regex.

**Ejemplos**:
- `expect: "perMessageDeflate: false"` → config type: extrae key `perMessageDeflate`, compara valor `false`
- `expect: "SpeedInsights"` → config type (bare-value): grep literal `SpeedInsights`
- `expect: "socket\\.io"` → anti-pattern type: regex con punto escapado
- `expect: "ws@^8.20.1"` → version type: extrae range `^8.20.1`, usa semver.satisfies

**Error handling**: si `RegExp(expect)` lanza SyntaxError (regex invalido), marcar la regla como `[ERROR]` y continuar con las demas reglas de la skill. No abortar toda la skill.

### Campo severity (opcional)

| Valor | Default si se omite |
|-------|---------------------|
| `error` | `error` (default para todos los tipos) |
| `warn` | Regla informativa, no bloquea CI |
| `info` | Solo reporta, sin accion |

### Versionado del formato

El header `# Formato: v1` indica la version del esquema. Si el formato evoluciona, bump el version y verificar compatibilidad hacia atras en Fase A.

---

## Modos de invocacion

| Modo | Ejemplo | Comportamiento |
|------|---------|----------------|
| Individual | `/verify-skills solidity-ronin` | Verifica 1 skill contra el proyecto (inline, sin sub-agentes) |
| Grupo | `/verify-skills --group backend` | Verifica todas las skills del grupo secuencialmente via el mecanismo de sub-agentes del runtime |
| Listar | `/verify-skills --list` | Muestra tabla de grupos (misma que update-skills) |
| Resumen | `/verify-skills --summary` | Una fila por grupo, sin detalle por skill ni por regla |

---

## Modo --list

Leer `.pi/skills/update-skills/groups.yaml` y mostrar la misma tabla de grupos.

---

## Modo --group (verificacion por lotes)

### Flujo

1. **Parsear argumento**: extraer nombre del grupo
2. **Leer groups.yaml**: `.pi/skills/update-skills/groups.yaml` (compartido con update-skills)
3. **Validar grupo**: si no existe, mostrar error + tabla
4. **Filtrar skills existentes**: verificar que cada directorio `.pi/skills/<nombre>/` existe. Los nombres en groups.yaml son **nombres de directorio**, no frontmatter `name`
5. **Detectar huerfanas**: skills que existen como directorio pero no estan en ningun grupo → reportar como warning al final. **Excluir las skills de pipeline/procedimiento**: estan fuera del indice por diseno, no son huerfanas. Regla canonica y lista completa: cabecera de `.pi/skills/update-skills/groups.yaml` (fuente unica, no duplicar la lista aqui).
5b. **Dedup entre grupos**: si se procesan multiples grupos en un run, mantener un Set de skills ya verificadas. Si una skill ya fue verificada en un grupo anterior, skip y notificar "ya verificada en grupo X".
6. **Pre-filtrar por directorio**: para cada skill, verificar si su directorio principal existe (ver mapeo abajo). Si no → colapsar a un solo [SKIP]
7. **Procesar secuencialmente via el mecanismo de sub-agentes del runtime**: una skill a la vez (NO paralelo — secuencial por diseño: dedup entre grupos y resultados comparables entre corridas). Cada sub-agente ejecuta Fase A + B + C para su skill y devuelve SOLO la tabla markdown final
8. **Reporte consolidado**: tabla resumen con coverage por skill + totales por grupo

### Profundidad por defecto

- **Normal** (default): verifica todas las reglas del `rules.yaml`
- **`--deep`**: ademas de rules.yaml, extrae heuristicamente versiones y patrones del SKILL.md y los verifica. **Limitacion**: la extraccion es heuristica (basada en secciones y keywords del SKILL.md) y puede variar entre runs. Para resultados reproducibles, usar solo rules.yaml (modo normal).

### Pre-filtro de directorios (control de ruido)

Antes de ejecutar Fase A + B + C, verificar si el directorio principal de la skill existe:

1. Usar el mapeo `grupo → directorio` (ver tabla abajo)
2. Si el directorio **no existe** → colapsar TODAS las reglas en una sola linea:

```
[SKIP] ws-protocol — Target directory "apps/worker/" does not exist (Pre-implementation)
```

3. Solo si el directorio **existe** se procede a Fase A + B + C

Con `--include-missing-dirs`: saltar el pre-filtro y evaluar reglas individualmente aunque el target no exista.

Con `--violations-only`: los [SKIP] por directorio faltante se suprimen (no son violations).

---

## Metodologia de Verificacion (3 fases)

### Fase A: EXTRACCION DE REGLAS

1. Buscar `references/rules.yaml` en el directorio de la skill
2. Si **no existe** → `[SKIP] {skill} — No tiene references/rules.yaml (skill-no-rules)`
3. Si existe → leer y parsear el YAML
4. Si el YAML esta **malformado** → `[ERROR] {skill} — rules.yaml malformado: {detalle del error de parseo}`
5. Verificar el header `# Formato: v1`. Si no existe o es desconocido → `[ERROR] {skill} — Formato de rules.yaml no soportado`
6. Extraer la lista `rules:` del YAML

### Fase B: VERIFICACION

Para cada regla, ejecutar la verificacion segun `type`. Ver `references/type-verification.md` para el algoritmo detallado de cada tipo.

**Nota sobre determinismo**: los tipos `config`, `anti-pattern`, `version`, `pattern` y `convention` son deterministicos (mismo input → mismo output). El tipo `llm-eval` es no-deterministico por diseno (evaluacion cualitativa via sub-agente). UNKNOWN se excluye del denominador de coverage, lo que puede inflar el coverage si reglas deterministicas se mueven a `llm-eval`. Considerar esto al interpretar metricas de coverage.

### Fase C: CLASIFICACION Y REPORTE

Cada regla verificada cae en una de 6 categorias:

| Resultado | Significado | Icono |
|-----------|-------------|-------|
| `OK` | Codigo cumple la regla | [OK] |
| `VIOLATION` | Codigo contradice la regla | [VIOLATION] |
| `NOT_IMPL` | Patron documentado pero no implementado aun | [NOT_IMPL] |
| `DRIFT` | Version o config no coincide | [DRIFT] |
| `UNKNOWN` | llm-eval sin certeza suficiente | [UNKNOWN] |
| `[SKIP]` | Pre-verification skip (no rules.yaml, dir not found, skill not in group) | [SKIP] |

**NOT_IMPL no es un error** — el proyecto esta en pre-implementacion. Es informativo.

**UNKNOWN no es un error** — aparece solo en reglas `llm-eval`. No genera falsos positivos.

`[SKIP]` es un meta-estado de pre-verificacion, no un resultado de verificacion. No cuenta en la formula de coverage.

---

## Coverage y Estado

### Formula de coverage

```
coverage = OK / (OK + VIOLATION + NOT_IMPL + DRIFT)
```

UNKNOWN se excluye del denominador (no se puede verificar, no cuenta contra el coverage).

### Umbrales de Estado

| Coverage | Estado | Significado |
|----------|--------|--------------|
| 0-25% | `Pre-impl` | Mayoria no implementado |
| 26-75% | `Parcial` | Implementacion en progreso |
| 76-100% | `Completo` | Implementacion madura |

Si hay ≥1 VIOLATION → el Estado se muestra como `Violation!` sin importar el coverage.

---

## Output

### Por skill (modo verbose, default)

```
=== ws-protocol (8 reglas verificadas) ===
  [OK]         perMessageDeflate: false — encontrado en apps/worker/src/ws/server.ts:42
  [NOT_IMPL]   Heartbeat timer 30s — no hay implementacion
  [NOT_IMPL]   SIWE auth flow — no hay auth handler
  [VIOLATION]  Socket.IO banned — encontrado en apps/worker/package.json:15
  [DRIFT]      ws version: skill dice ^8.20.0, instalado ^8.18.0
  [UNKNOWN]    Rate limiting per connection — llm-eval sin certeza (1 instancia ambigua)

  Resultado: 1 OK | 1 Violation | 3 Not Impl | 1 Drift | 1 Unknown
  Coverage: 17% (1/6)
  Estado: Violation!
```

### Reporte consolidado (tabla)

```
| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|------|-------|-----|----------|--------|
| ws-protocol | 1 | 1 | 3 | 1 | 1 | 17% | Violation! |
| solidity-ronin | 5 | 0 | 3 | 0 | 0 | 62% | Parcial |
| security-hardening | 3 | 0 | 4 | 0 | 1 | 43% | Parcial |
```

### Reporte --summary (una fila por grupo)

```
| Grupo | Skills | Reglas | OK | Viol | NImpl | Drift | Unk | Coverage |
|-------|--------|--------|----|------|-------|-------|-----|----------|
| backend | 13 | 104 | 12 | 1 | 88 | 3 | 0 | 11% |
| blockchain | 11 | 87 | 45 | 0 | 35 | 7 | 0 | 52% |
```

### Skills huerfanas (al final del reporte)

```
=== Skills huerfanas (no en ningun grupo) ===
  (merged/deprecated skills have been deleted from the project)
```

---

## Mapeo grupo → directorio principal

| Grupo | Directorio(s) a verificar |
|-------|--------------------------|
| frontend | `apps/web/src/`, `apps/web/app/` |
| web3 | `apps/web/src/`, `apps/worker/src/` |
| blockchain | `contracts/`, `contracts/deploy/` |
| backend | `apps/worker/src/` |
| testing | `apps/worker/`, `apps/web/`, `contracts/test/` |
| security | Todo (cross-cutting) |
| devops | `turbo.json`, `.github/`, `vercel.json`, `railway.toml` |
| design | `apps/web/src/`, `apps/web/app/globals.css` |
| games | `apps/web/src/games/`, `contracts/contracts/` |
| patterns | Todo (cross-cutting) |

---

## Exit codes (CI)

| Exit code | Condicion |
|-----------|-----------|
| 0 | No hay VIOLATION con severity: error (puede haber NOT_IMPL, DRIFT, UNKNOWN, VIOLATION con severity: warn/info) |
| 1 | ≥1 VIOLATION con severity: error encontrada |
| 2 | Error de parseo YAML o formato no soportado |

**Severity y exit codes**: Solo `severity: error` causa exit 1. `severity: warn` e `info` se reportan pero no afectan el exit code. Si se omite `severity`, default es `error`.

**Exit code 2 en modo batch (--group)**: Si 1 de N skills tiene rules.yaml malformado, esa skill se marca [ERROR] y se continuan verificando las demas. El exit code final es el mayor encontrado: 2 si hubo parse errors, 1 si hubo violations, 0 si todo OK.

---

## Flags

| Flag | Efecto |
|------|--------|
| `--group <nombre>` | Verificar todas las skills del grupo secuencialmente via el mecanismo de sub-agentes del runtime |
| `--list` | Mostrar tabla de grupos |
| `--summary` | Una fila por grupo, sin detalle por skill ni por regla |
| `--deep` | Ademas de rules.yaml, extraer heuristicamente versiones y patrones del SKILL.md |
| `--violations-only` | Solo mostrar VIOLATION (suprime OK, NOT_IMPL, UNKNOWN, SKIP) |
| `--no-agents` | Forzar ejecucion inline (sin sub-agentes, incluso en --group) |
| `--include-missing-dirs` | Saltar el pre-filtro de directorios |

## Quality Gates

| Gate | Criterio | Accion si falla |
|------|----------|-----------------|
| G1 | Skill directorio existe | Warning y skip |
| G2 | Directorio target del grupo existe | Colapsar todas las reglas a [SKIP] |
| G3 | Skill tiene `references/rules.yaml` | [SKIP] skill-no-rules |
| G4 | rules.yaml parsea correctamente | [ERROR] con detalle del fallo |
| G5 | Header `# Formato: v1` presente | [ERROR] formato no soportado |
| G6 | ≥1 regla en el array `rules:` | Warning: "rules.yaml vacio" |
| G7 | llm-eval: certeza suficiente (≥3 instancias) | Marcar UNKNOWN, no VIOLATION |

## Anti-patrones del verificador

| Anti-patron | Correcto |
|-------------|----------|
| Reportar NOT_IMPL como error | NOT_IMPL es informativo, no error |
| Reportar UNKNOWN como VIOLATION | UNKNOWN significa "no tengo certeza" |
| Modificar codigo o skills | NUNCA — verify-skills es read-only |
| Verificar skills sin `references/rules.yaml` | [SKIP] skill-no-rules |
| Grep sin scope de directorio | Usar `target` del rules.yaml o mapeo grupo→directorio |
| Reportar VIOLATION sin evidencia | Mostrar la linea exacta y archivo donde se encontro |
| Desglosar NOT_IMPL cuando el directorio no existe | Colapsar a un solo [SKIP] |
| Buscar `## Verifiable Rules` inline en SKILL.md | El formato correcto es `references/rules.yaml` |

## Cross-references

| Skill | Relacion |
|-------|----------|
| `update-skills` | Comparte groups.yaml. verify-skills consume rules.yaml, update-skills lo mantiene |
| `learn` | Crea skills con rules.yaml inicial (puede estar vacio) |
| `skill-creator` | Documenta el formato rules.yaml en su template |
| `enforce-skills` | enforce-skills carga skills para ejecutar trabajo; verify-skills audita post-facto |
| `enterprise-review` | Puede invocar verify-skills como paso previo a review |
| `skill-sync` | Audita el indice de grupos (huerfanas/fantasmas). NO lo mantiene: groups.yaml se mantiene a mano |
