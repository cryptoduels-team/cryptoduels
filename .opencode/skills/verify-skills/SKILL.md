---
name: verify-skills
description: >-
  Verify skill content against actual project code. Detects violations (code contradicts skill),
  not-implemented patterns (skill documents something not yet coded), and drift (version mismatches).
  Uses structured Verifiable Rules blocks (YAML) instead of heuristic extraction. Supports llm-eval
  for semantic rules. In --group mode, uses up to 4 parallel sub-agents with a queue. Pre-filters
  by directory existence to collapse noise in pre-implementation. Read-only — never modifies project
  code or skills. Triggers on verify-skills, verify, audit skills, check compliance, skill coverage.
trigger: "cuando se quiere verificar que el proyecto cumple lo documentado en las skills"
scope: all
auto_invoke:
  - "Verifying skill compliance against codebase"
  - "Auditing implementation coverage"
  - "Checking if code follows documented patterns"
allowed-tools: Read, Glob, Grep, Bash, Agent, WebSearch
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
| Output | Skill editada | Reporte de gaps (read-only) |
| Accion | Edita SKILL.md | **NUNCA edita nada** — solo reporta |

## Modos de invocacion

| Modo | Ejemplo | Comportamiento |
|------|---------|----------------|
| Individual | `/verify-skills solidity-ronin` | Verifica 1 skill contra el proyecto |
| Grupo | `/verify-skills --group backend` | Verifica todas las skills del grupo |
| Listar | `/verify-skills --list` | Muestra tabla de grupos (misma que update-skills) |
| Resumen | `/verify-skills --summary` | Tabla rapida de coverage por grupo sin detalle |

---

## Modo --list

Leer `.opencode/skills/update-skills/groups.yaml` y mostrar la misma tabla de grupos.

---

## Modo --group (verificacion por lotes)

### Flujo

1. **Parsear argumento**: extraer nombre del grupo
2. **Leer groups.yaml**: `.opencode/skills/update-skills/groups.yaml` (compartido)
3. **Validar grupo**: si no existe, mostrar error + tabla
4. **Filtrar skills existentes**: verificar que cada SKILL.md existe
5. **Pre-filtrar por directorio**: para cada skill, verificar si su directorio principal existe. Si no → colapsar (ver mas abajo)
6. **Lanzar sub-agentes en cola**: max 4 simultaneos. Cada sub-agente ejecuta Fase A + B + C para su skill
7. **Reporte consolidado**: tabla resumen con coverage

### Profundidad por defecto

- **Normal** (default): extrae las top 5-10 reglas verificables de cada skill, verifica con grep/read
- **`--deep`**: extrae TODAS las reglas, anti-patrones, y versiones; verifica exhaustivamente

### Paralelismo (solo modo --group)

- **Por defecto: usar sub-agentes** con cola de hasta **4 simultaneos**
- El orquestador lee groups.yaml, lanza las primeras 4 skills en sub-agentes
- Conforme un sub-agente termina, lanza la siguiente skill de la cola
- Cada sub-agente ejecuta Fase A + B + C para su skill y devuelve SOLO la tabla markdown final
- El orquestador (proceso principal) nunca se satura: es el 5º proceso, solo recolecta resultados
- Modo individual (`/verify-skills solidity-ronin`) se ejecuta inline sin agentes

### Pre-filtro de directorios (control de ruido)

Antes de ejecutar Fase A + B + C para una skill, verificar si su directorio principal existe:

1. Usar el mapeo `grupo → directorio` (ver tabla abajo)
2. Si el directorio principal **no existe** → colapsar TODAS las reglas en una sola linea:

```
[SKIP] ws-protocol — Target directory "apps/worker/" does not exist (Pre-implementation)
```

3. Solo si el directorio **existe** se procede a Fase A + B + C desglosando reglas individuales

Esto evita que 300 reglas de NOT_IMPL en directorios aun no creados hagan el reporte ilegible.

---

## Metodologia de Verificacion (3 fases)

### Fase A: EXTRACCION DE REGLAS

Leer la skill y buscar un bloque `## Verifiable Rules` al final del SKILL.md en formato YAML.

Cada regla tiene esta estructura:

```yaml
## Verifiable Rules

verifiable_rules:
  - id: ws-01
    type: config
    target: "apps/worker/**"
    expect: "perMessageDeflate: false"
    description: "WebSocketServer debe tener compresion desactivada"
  
  - id: ws-02
    type: anti-pattern
    target: "package.json"
    expect: "socket.io"
    description: "No usar Socket.IO"
  
  - id: ws-03
    type: version
    target: "apps/worker/package.json"
    expect: "ws@^8.20.0"
    description: "ws debe estar en version 8.20+"
  
  - id: dp-01
    type: llm-eval
    target: "apps/web/src/components/"
    expect: "Los callbacks pesados deben memoizarse con useCallback"
    description: "Componentes deben memoizar callbacks"
```

El tipo `type` en `verifiable_rules` puede ser:

| Tipo | Como verifica | Ejemplo |
|------|---------------|---------|
| `config` | Grep por el valor exacto en los archivos del `target` | Buscar `perMessageDeflate: false` |
| `anti-pattern` | Grep inverso: si encuentra `expect` en `target`, es VIOLATION | Buscar `socket.io` |
| `version` | Leer package.json y comparar version contra `expect` | Comparar `ws@^8.20.0` |
| `pattern` | Glob + grep por nombre de funcion/clase | Buscar `safeParse` en archivos |
| `convention` | Glob por estructura de directorios | Verificar que `apps/web/src/games/` existe |
| `llm-eval` | Evaluacion cualitativa (ver Fase B) | "Los callbacks deben memoizarse" |

#### Regla de oro

Si una skill **NO tiene** un bloque `## Verifiable Rules`, el verificador la salta con:

```
[SKIP] ws-protocol — No tiene bloque Verifiable Rules (skill-no-verifiable-rules)
```

Esto elimina la ambiguedad de la extraccion heuristica. Las skills Sin reglas declarativas se saltan, no se interpretan.

### Fase B: VERIFICACION

Para cada regla extraida, ejecutar la verificacion:

#### Verificacion de config
```
Regla: "perMessageDeflate: false en WebSocketServer"
→ Grep "perMessageDeflate" en apps/worker/**
→ Si encuentra "perMessageDeflate: true" → VIOLATION
→ Si encuentra "perMessageDeflate: false" → OK
→ Si no encuentra nada → NOT_IMPL (no hay WebSocketServer aun)
```

#### Verificacion de anti-pattern
```
Regla: "NEVER use Socket.IO"
→ Grep "socket.io" en package.json + codigo
→ Si encuentra → VIOLATION
→ Si no encuentra → OK
```

#### Verificacion de version
```
Regla: "ws@^8.20.0"
→ Leer package.json de apps/worker/
→ Si ws no esta → NOT_IMPL
→ Si version matchea → OK
→ Si version es menor → DRIFT
```

#### Verificacion de patron
```
Regla: "Usar Zod safeParse, nunca .parse()"
→ Grep ".parse(" en apps/worker/src/ (excluyendo safeParse)
→ Si encuentra → VIOLATION
→ Grep "safeParse" → si existe → OK
→ Si no hay ni parse ni safeParse → NOT_IMPL
```

#### Verificacion cualitativa (llm-eval)

Para reglas semánticas que no pueden verificarse con grep (ej: "Los callbacks deben memoizarse", "Los handlers deben ser puros"):

1. Leer los archivos del `target` (tipicamente componentes, modulos, o directorios enteros)
2. Evaluar cualitativamente si el codigo cumple la regla
3. Usar el contexto completo de los archivos, no solo lineas sueltas

```
Regla (llm-eval): "Los callbacks pesados deben memoizarse con useCallback"
→ Leer archivos en apps/web/src/components/
→ Evaluar si hay callbacks inline que deberian estar memoizados
→ Si no hay callbacks sin memoizar → OK
→ Si hay callbacks claramente memoizables sin memoizar → VIOLATION
→ Si no hay certeza clara → UNKNOWN (NUNCA false-positive)
```

**Regla de UNKNOWN**: Si el sub-agente no tiene suficiente certeza (no vio patrones claros, el codigo usa hooks raros, hay mezcla de patrones), marcar `UNKNOWN`. UNKNOWN no es error ni warning — es "no puedo determinarlo con confianza". Esto evita falsos positivos que ruiden el reporte.

### Fase C: CLASIFICACION Y REPORTE

Cada regla verificada cae en una de 5 categorias:

| Resultado | Significado | Icono |
|-----------|-------------|-------|
| `OK` | Codigo cumple la regla | [OK] |
| `VIOLATION` | Codigo contradice la regla | [VIOLATION] |
| `NOT_IMPL` | Patron documentado pero no implementado aun | [NOT_IMPL] |
| `DRIFT` | Version o config no coincide | [DRIFT] |
| `UNKNOWN` | llm-eval sin certeza suficiente | [UNKNOWN] |

**NOT_IMPL no es un error** — el proyecto esta en pre-implementacion. Es informativo: "esto esta pendiente".

**UNKNOWN no es un error** — significa que la verificacion cualitativa no pudo determinar si se cumple o no. Aparece solo en reglas `llm-eval`. No genera falsos positivos.

---

## Output

### Por skill (modo verbose, default)

```
=== ws-protocol (8 reglas verificadas) ===
  [OK]       perMessageDeflate: false — apps/worker/ no existe aun (skip)
  [NOT_IMPL] WebSocketServer setup — no hay apps/worker/src/ws/
  [NOT_IMPL] Heartbeat timer 30s — no hay implementacion
  [NOT_IMPL] SIWE auth flow — no hay auth handler
  [NOT_IMPL] Custom close codes — no hay WS server
  [OK]       Socket.IO banned — no aparece en ningun package.json
  [DRIFT]    ws version: skill dice ^8.20.0, no instalado
  [NOT_IMPL] Rate limiting per connection — no hay implementacion

  Resultado: 2 OK | 0 Violation | 5 Not Impl | 1 Drift
  Coverage: 25% (2/8)
```

### Reporte consolidado (tabla)

```
| Skill | OK | Viol | NImpl | Drift | Unknown | Coverage | Estado |
|-------|----|------|-------|-------|---------|----------|--------|
| ws-protocol | 2 | 0 | 5 | 1 | 0 | 25% | Pre-impl |
| redis-patterns | 1 | 0 | 7 | 0 | 0 | 12% | Pre-impl |
| solidity-ronin | 5 | 0 | 3 | 0 | 0 | 62% | Parcial |
| security-hardening | 3 | 1 | 4 | 0 | 1 | 37% | Violation! |
```

### Reporte con pre-filtro de directorios

```
  [SKIP] ws-protocol — Target directory "apps/worker/" does not exist (Pre-implementation)
  [SKIP] redis-patterns — Target directory "apps/worker/" does not exist (Pre-implementation)
  [OK]   solidity-ronin — contracts/ existe, verificando...
=== solidity-ronin (8 reglas, contracts/ existe) ===
  [OK]   UUPS proxy pattern — contracts/ usa hardhat-deploy
  [OK]   VRF integration — contracts/imports/royco/ esta presente
  ...
```

### Resumen por grupo

```
=== Grupo: backend (13 skills, 104 reglas) ===
  OK:        12 (11%)
  Violation:  1 (1%)
  Not Impl:  88 (85%)
  Drift:      3 (3%)

  Estado general: PRE-IMPLEMENTACION
  Prioridad: Las 1 violation(es) requieren atencion
```

---

## Contexto del proyecto

El proyecto CryptoDuels esta en **pre-implementacion**. La mayoria de skills documentan patrones que AUN no estan codificados. Por lo tanto:

- Un alto % de `NOT_IMPL` es **esperado y normal**
- Las `VIOLATION` son las unicas que requieren accion inmediata
- Los `DRIFT` son informativos (version en skill vs version en package.json)
- El valor real del comando crece conforme se implementa codigo

### Mapeo grupo → directorio principal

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

## Flags

| Flag | Efecto |
|------|--------|
| `--group <nombre>` | Verificar todas las skills del grupo (usa sub-agentes, max 4 simultaneos) |
| `--list` | Mostrar tabla de grupos |
| `--summary` | Solo tabla resumen, sin detalle por regla |
| `--deep` | Extraer TODAS las reglas (no solo top 10) |
| `--violations-only` | Solo mostrar violaciones (skip OK, NOT_IMPL, UNKNOWN) |
| `--no-agents` | Forzar ejecucion inline (sin sub-agentes, incluso en --group) |
| `--include-missing-dirs` | Saltar el pre-filtro de directorios (evaluar reglas aunque el target no exista) |

## Quality Gates

| Gate | Criterio | Accion si falla |
|------|----------|-----------------|
| G1 | Skill existe | Warning y skip |
| G2 (pre-filter) | Directorio target existe | Colapsar todas las reglas a un solo [SKIP] |
| G3 | Skill tiene bloque `## Verifiable Rules` | [SKIP] skill-no-verifiable-rules |
| G4 | Al menos 1 regla verificable en el bloque | Warning: "skill tiene bloque vacio" |
| G5 | llm-eval: certeza suficiente | Marcar UNKNOWN en lugar de VIOLATION |

## Anti-patrones del verificador

| Anti-patron | Correcto |
|-------------|----------|
| Reportar NOT_IMPL como error | NOT_IMPL es informativo, no error |
| Reportar UNKNOWN como VIOLATION | UNKNOWN significa "no tengo certeza" — no false-positivos |
| Modificar codigo o skills | NUNCA — verify-skills es read-only |
| Verificar skills sin bloque `## Verifiable Rules` | [SKIP] skill-no-verifiable-rules |
| Grep sin scope de directorio | Usar `target` del bloque de reglas o mapeo grupo→directorio |
| Reportar anti-patron como VIOLATION sin evidencia | Mostrar la linea exacta y archivo donde se encontro |
| Desglosar NOT_IMPL cuando el directorio no existe | Colapsar a un solo [SKIP] — ahorra ruido |

## Cross-references

| Skill | Relacion |
|-------|----------|
| `update-skills` | Comparte groups.yaml. verify-skills consume, update-skills mantiene |
| `enforce-skills` | enforce-skills carga skills para ejecutar trabajo; verify-skills audita post-facto |
| `enterprise-review` | Puede invocar verify-skills como paso previo a review |
| `skill-sync` | Mantiene groups.yaml actualizado |
