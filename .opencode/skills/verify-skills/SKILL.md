---
name: verify-skills
description: >-
  Verify skill content against actual project code. Detects violations (code contradicts skill),
  not-implemented patterns (skill documents something not yet coded), and drift (version mismatches).
  Reuses groups.yaml from update-skills. Read-only — never modifies project code or skills.
  Triggers on verify-skills, verify, audit skills, check compliance, skill coverage.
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

Leer `.claude/skills/update-skills/groups.yaml` y mostrar la misma tabla de grupos.

---

## Modo --group (verificacion por lotes)

### Flujo

1. **Parsear argumento**: extraer nombre del grupo
2. **Leer groups.yaml**: `.claude/skills/update-skills/groups.yaml` (compartido)
3. **Validar grupo**: si no existe, mostrar error + tabla
4. **Filtrar skills existentes**: verificar que cada SKILL.md existe
5. **Para cada skill**: ejecutar Fase A + B + C (ver abajo)
6. **Reporte consolidado**: tabla resumen con coverage

### Profundidad por defecto

- **Normal** (default): extrae las top 5-10 reglas verificables de cada skill, verifica con grep/read
- **`--deep`**: extrae TODAS las reglas, anti-patrones, y versiones; verifica exhaustivamente

### Paralelismo

- **NO usar agentes** por defecto (el usuario ha indicado preferencia por ejecucion individual)
- Si el usuario pide agentes: max 5 simultaneos, misma logica que update-skills
- Flag `--agents` para forzar agentes

---

## Metodologia de Verificacion (3 fases)

### Fase A: EXTRACCION DE REGLAS

Leer la skill y extraer items verificables. Cada item es una **regla** con:

```typescript
interface VerifiableRule {
  id: string;           // "ws-01", "ws-02", etc.
  category: 'config' | 'pattern' | 'anti-pattern' | 'version' | 'convention';
  description: string;  // "perMessageDeflate: false en WebSocketServer"
  verification: {
    type: 'grep' | 'read' | 'glob' | 'package-json' | 'config-file';
    target: string;     // path pattern o package name
    expect: string;     // que buscar
  };
}
```

#### Que extraer de cada skill

| Seccion de la skill | Tipo de regla | Como verificar |
|---------------------|---------------|----------------|
| Codigo de ejemplo con valores especificos | `config` | Grep por el valor en archivos del proyecto |
| "NEVER do X" / Anti-patrones | `anti-pattern` | Grep inverso — si lo encuentra, es violacion |
| "Required deps: X@^Y" | `version` | Leer package.json, comparar |
| Patrones con nombre de funcion/clase | `pattern` | Glob + grep por nombre |
| Convenciones (naming, estructura) | `convention` | Glob por estructura de directorios |

#### Heuristica de extraccion

1. Buscar lineas con: `NEVER`, `ALWAYS`, `MUST`, `required`, `mandatory`, `CRITICAL`
2. Buscar bloques de codigo con valores hardcodeados (puertos, timeouts, flags)
3. Buscar tablas de anti-patrones (columna "Anti-pattern" vs "Correct")
4. Buscar menciones de paquetes con version (`@^X.Y.Z`)
5. Buscar `metadata.filePattern` del frontmatter para saber DONDE verificar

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

### Fase C: CLASIFICACION Y REPORTE

Cada regla verificada cae en una de 4 categorias:

| Resultado | Significado | Icono |
|-----------|-------------|-------|
| `OK` | Codigo cumple la regla | [OK] |
| `VIOLATION` | Codigo contradice la regla | [VIOLATION] |
| `NOT_IMPL` | Patron documentado pero no implementado aun | [NOT_IMPL] |
| `DRIFT` | Version o config no coincide | [DRIFT] |

**NOT_IMPL no es un error** — el proyecto esta en pre-implementacion. Es informativo: "esto esta pendiente".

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
| Skill | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|----|------|-------|-------|----------|--------|
| ws-protocol | 2 | 0 | 5 | 1 | 25% | Pre-impl |
| redis-patterns | 1 | 0 | 7 | 0 | 12% | Pre-impl |
| solidity-ronin | 5 | 0 | 3 | 0 | 62% | Parcial |
| security-hardening | 3 | 1 | 4 | 0 | 37% | Violation! |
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
| `--group <nombre>` | Verificar todas las skills del grupo |
| `--list` | Mostrar tabla de grupos |
| `--summary` | Solo tabla resumen, sin detalle por regla |
| `--deep` | Extraer TODAS las reglas (no solo top 10) |
| `--violations-only` | Solo mostrar violaciones (skip OK y NOT_IMPL) |
| `--agents` | Forzar uso de agentes en paralelo |

## Quality Gates

| Gate | Criterio | Accion si falla |
|------|----------|-----------------|
| G1 | Skill existe | Warning y skip |
| G2 | Directorio target existe | Reportar NOT_IMPL para toda la skill |
| G3 | Al menos 1 regla extraible | Warning: "skill no tiene reglas verificables" |

## Anti-patrones del verificador

| Anti-patron | Correcto |
|-------------|----------|
| Reportar NOT_IMPL como error | NOT_IMPL es informativo, no error |
| Modificar codigo o skills | NUNCA — verify-skills es read-only |
| Verificar skills de principios genericos (clean-code) | Skip — no tienen reglas verificables contra codigo |
| Grep sin scope de directorio | Siempre usar `metadata.filePattern` o mapeo grupo→directorio |
| Reportar anti-patron como VIOLATION sin evidencia | Mostrar la linea exacta y archivo donde se encontro |

## Cross-references

| Skill | Relacion |
|-------|----------|
| `update-skills` | Comparte groups.yaml. verify-skills consume, update-skills mantiene |
| `enforce-skills` | enforce-skills carga skills para ejecutar trabajo; verify-skills audita post-facto |
| `enterprise-review` | Puede invocar verify-skills como paso previo a review |
| `skill-sync` | Mantiene groups.yaml actualizado |
