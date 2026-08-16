# Spec: Hybrid Claude Code + OpenCode (hybrid-claude-opencode)

> **Phase**: spec
> **Date**: 2026-08-16
> **Branch**: feature/hybrid-claude-opencode
> **Artifact store**: Engram `sdd/hybrid-claude-opencode/spec` + this file
> **Followed from**: `openspec/changes/hybrid-claude-opencode/design.md`
> **Contracts validated by**: `.opencode/skills/skill-sync/assets/claude-sync.test.mjs` (25 tests, RED phase)
> **Next phase**: `sdd-tasks` → `sdd-apply`

---

## 0. Objective

Adaptar CryptoDuels para operar con **AMBOS harnesses** (OpenCode + Claude Code) simultaneamente:
- `.opencode/skills/` permanece como fuente de verdad
- `.claude/skills/` se genera automáticamente via conversor determinista
- Hooks de editor, CLAUDE.md, y settings.json para Claude Code
- Ningún cambio rompe el flujo Opencode existente

---

## 1. Change: `.opencode/skills/skill-sync/assets/claude-sync.mjs` (NEW)

Conversor determinista que transforma SKILL.md del formato OpenCode → Claude Code.

### 1.1 Contrato de funciones publicas

Las 6 funciones exportadas (contrato definido por `claude-sync.test.mjs`):

| Funcion | Args | Retorno | Proposito |
|---------|------|---------|-----------|
| `parseFrontmatter(content: string)` | string (raw SKILL.md) | `object | null` | Parsea YAML frontmatter entre `---...\n---`. Reutiliza patron de sync.mjs. Retorno: null si no hay frontmatter. |
| `convertFrontmatter(fm: object)` | object (frontmatter parsed) | `object` | Convierte campos OpenCode → Claude Code (ver §1.2). |
| `shouldInclude(dirPath: string, content: string, fm: object)` | string, string, object | `boolean` | Filtro de exclusion (ver §1.3). |
| `convertSkill(srcDir: string, destDir: string)` | string, string | `void` | Convierte + copia un skill individual (ver §1.4). |
| `updateClaudeCatalog(claudeMdContent: string, skillsMeta: object[])` | string, object[] | `string` | Reemplaza tabla entre sentinels en CLAUDE.md. Lanza error si sentinels ausentes. |
| `cliMain(argv: string[])` | string[] (estilo `process.argv`) | `Promise<number>` | CLI: `--dry-run`, `--check`, `--src`, `--dest`. Retorna exit code (0|1). |

### 1.2 Mapeo de frontmatter: OpenCode → Claude Code

| Campo OpenCode | Campo Claude Code | Conversion |
|----------------|-------------------|------------|
| `name` | `name` | Idem. Identificador unico. |
| `description` | `description` | Fusionada con trigger (append `Trigger: {trigger}`). Multi-line `>-` normaliza a single-line (join con espacios). |
| `trigger` | (eliminado) | Append a description: `Trigger: {value}`. |
| `scope` | (eliminado) | No relevante para Claude Code. |
| `auto_invoke` | (eliminado) | No existe en Claude Code. Descartado. |
| `allowed-tools` | `allowed_tools` | CSV (`String`) → array JSON (`string[]`). Separator: `,` comma whitespace-stripped. |
| `allowed-tools` ausente | (campo no incluido) | No se escribe `allowed_tools` en output YAML. |
| `disable_model_invocation` | `disable_model_invocation` | Default: `false` si no especificado. Se pasa por. |
| `argument-hint` | (append a description) | Prepend a description: `Hint: {value}. {description}`. |
| `description: >-` (multi-line YAML) | `description` (single-line) | Unir lineas con espacios, strip indentacion de continuacion. |
| `metadata` object | (eliminado) | Descartado (Claude no usa filePattern/bashPattern/priority). |

**Salida YAML ejemplo (skill basico):**

```yaml
name: ws-protocol
description: WebSocket protocol for CryptoDuels backend worker... Triggers on WebSocket, ws, backpressure. Trigger: cuando trabajes con WebSocket, ws, SIWE auth...
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
```

**Salida YAML ejemplo (sin allowed-tools):**

```yaml
name: ponytail
description: Forces the laziest solution. Use when deleting files or simplifying code. Triggers on ponytail, delete, simplify...
disable_model_invocation: false
```

### 1.3 Filtro de exclusion (`shouldInclude`)

`shouldInclude(dirPath, content, fm)` retorna `false` si:

| Condicion | Implementacion |
|-----------|----------------|
| Archivo MERGED | primeras 5 lineas de `content` contienen `"MERGED into"` (case-insensitive) |
| `auto_invoke: false` | `fm.auto_invoke === false` (boolean literal, no array vacio) |
| Directorio `vendor/` | `dirPath.includes('/vendor/')` o `dirPath.endsWith('/vendor')` |
| Directorio `_shared/` | `dirPath.includes('/_shared/')` o `dirPath.endsWith('/_shared')` |
| Sin frontmatter | `fm === null` (paso previo de parseFrontmatter devuelve null) |
| `name` vacio | `!fm.name || fm.name === ''` |

`shouldInclude` retorna `true` si no coincide ninguna condicion de exclusion y `fm.name` esta presente.

### 1.4 Flujo de conversion individual (`convertSkill`)

```
convertSkill(srcDir, destDir):
  1. readFileSync(srcDir/SKILL.md, 'utf-8') → raw string
  2. parseFrontmatter(raw) → fm (null → throw Error con detalle)
  3. shouldInclude(srcDir, raw, fm) → false → throw Error (filtro de exclusion)
  4. convertFrontmatter(fm) → claudeFm
  5. extraer body = todo texto DESPUES de la segunda ocurrencia de `---\n`
     - Regex: /---\n[\s\S]*\n---\n\n([\s\S]*)/
     - El body es el grupo de captura al final
  6. Escribir destDir/SKILL.md:
     ```
     ---\n
     {claudeFm como YAML lineas}
     ---\n\n
     {body — byte-identico, preserve CRLF/LF exacto}
     ```
  7. Si existsSync(srcDir/references/):
     recursive-copy(srcDir/references/, destDir/references/)
     - mkdirSync(destDir/references/, { recursive: true })
     - readdirSync + writeFileSync para cada archivo
  8. Si existsSync(srcDir/assets/):
     recursive-copy(srcDir/assets/, destDir/assets/)
     - igual patron que paso 7
```

### 1.5 Flujo CLI (`cliMain`)

```
cliMain(argv[]):
  -> parse flags:
       --dry-run  → skip writes, print summary
       --check    → compare generated output with existing dest, exit 0|1
       --src      → source dir (default: .opencode/skills)
       --dest     → dest dir (default: .claude/skills)
  -> leer SKILLS_DIR = readdirSync(src), filtrar dirs con SKILL.md
  -> for each dir:
       read SKILL.md → content
       parseFrontmatter → fm (null? skip)
       shouldInclude → false? skip
       convertFrontmatter → claudeFm
       extraer body
       ensamblar expected_output
       if check-mode:
           leer dest/SKILL.md (si existe) compararsync → diffs.push()
       else if not dry-run:
           convertSkill(dir, destDir)
  -> if check-mode:
       if diffs.length === 0: print "IN SYNC", return 0
       else: print "OUT OF SYNC: N diffs", return 1
  -> if dry-run:
       for each diff: print "WOULD UPDATE: <skill>"
       print "Total: N skills, K would update"
       return 0
  -> else:
       for each skill processed: convertSkill(dir, destDir)
       updateClaudeCatalog(claudeMdContent, allSkillsMeta)
       print "Synced N skills to <destDir>"
  -> return 0
```

### 1.6 Sentinels CLAUDE.md — `updateClaudeCatalog`

Sentinel markers exactos:
- Inicio: `<!-- claude-skill-sync:begin -->`
- Fin: `<!-- claude-skill-sync:end -->`

`updateClaudeCatalog(claudeMdContent, skillsMeta)`:
1. Buscar ambos sentinels en `claudeMdContent`
2. Si alguno ausente → `throw Error('Claude.md sentinel markers not found. Add <!-- claude-skill-sync:begin --> and <!-- claude-skill-sync:end --> around the skills table section.')`
3. Extraer indice de inicio (fin del primer sentinel) y final (inicio del segundo sentinel)
4. Generar nuevo contenido:
   ```
   <!-- claude-skill-sync:begin -->
   | Skill | Descripcion |
   | ------- | ----------- |
   | {name} | {description truncated 60 chars} |
   ...for each skill in skillsMeta (sorted by name)...
   <!-- claude-skill-sync:end -->
   ```
5. Reemplazar contenido entre sentinels EXCEPTO las lineas de marcadores
6. Retornar string con TODO el contenido exterior preservado

### 1.7 Edge cases y comportamiento

| Caso | Comportamiento |
|------|----------------|
| Skill con `description: >-` multi-linea YAML | Unir lineas con espacio simple, strip indentacion de continuacion (2 spaces) |
| `description` sin `trigger` | Solo description, sin append Trigger: |
| `allowed-tools` como string CSV `"Read, Edit, Bash"` | Split por `,` + trim → `["Read", "Edit", "Bash"]` |
| `allowed-tools` como string simple `"Bash"` | No es array → tratar como string: split por `,` → `["Bash"]` |
| Body con CRLF (`\r\n`) | Preserve EXACTO. Raw string copy del body original. |
| Skill sin `references/` ni `assets/` | No error. Solo se escribe SKILL.md en dest. |
| Skill con `--check` y archivo ya existe sincronizado | `expectedOutput === existing` → no diff, exit 0 |
| Skill con `--check` y archivo ya existe pero modificado manualmente | `expectedOutput !== existing` → diff reportado, exit 1 |
| `--check` sin archivo dest existente | Siempre diff (nuevo), exit 1 |
| Idempotencia: ejecutar `convertSkill` dos veces al mismo dest | Segunda ejecucion produce byte-identico al primero (no drift) |
| `--check` con CLAUDE.md actualizado pero skill SKILL.md sincronizado | CLAUDE.md no entra en check de skills individuales. Check es por SKILL.md. |
| CLAUDE.md sin sentinels (updateClaudeCatalog) | `throw Error("...sentinel...")` — anti-data-loss |
| CLAUDE.md inexistente (cliMain) | Crear desde cero con header + sentinels vacios + section Claude Code |

---

## 2. Change: `.claude/settings.json` (NEW)

Configuracion de hooks de editor para Claude Code.

### 2.1 Contrato

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "statusMessage": "Type checking...",
            "timeout": 120,
            "command": "pnpm",
            "args": ["type-check"]
          }
        ]
      }
    ]
  }
}
```

### 2.2 Reglas

| Regla | Detalle |
|-------|---------|
| Hook tipo | `PostToolUse` (NO `PreToolUse`). PostToolUse ocurre DESPUES de la edicion, cuando el diff ya existe para type-check. |
| matcher | `"Edit|Write|MultiEdit"` — filtra los 3 tool names que realizan cambios en archivos. |
| command | `"pnpm"` con args `["type-check"]` — ejecuta type-check del proyecto raiz. |
| timeout | `120` segundos — el type-check completo puede tardar. |
| statusMessage | `"Type checking..."` — feedback visual para el usuario. |
| Permisiones | No se establecen permisos denegados (no need para el hook de type-check). |
| MCP | `.mcp.json` leida desde raiz del repo. No se duplica. Claude Code soporta MCP via `claude mcp`. |
| Permisos | No se configuran permisos de lectura/escritura especificos. Claude Code ya tiene acceso al workspace. |
| Permiss | No se configuran permisos de lectura/escritura especificos. Claude Code ya tiene acceso al workspace. |
| Session Guard | NO se implementa como hook. No hay evento dedicado en Claude Code para interceptar escritura de sesion. Se documenta en CLAUDE.md que el USER debe evitar guardado manual de archivos de sesion. |

---

## 3. Change: `.claude/CLAUDE.md` (NEW)

Archivo raiz que importa las reglas del proyecto + seccion Claude Code.

### 3.1 Estructura (target <50 lineas)

```markdown
# CryptoDuels

@AGENTS.md
@GGA-rules.md

## Claude Code

### Comandos utiles

- `pnpm type-check` - verificacion tipos (tras cambios TS/TSX/SOL)
- `pnpm verify-skills` - verifica compliance skills contra codebase
- `pnpm verify-skills --check-only <skill>` - solo score, sin cambios

### Skills

`.opencode/skills/` es fuente de verdad. Version de Claude Code en `.claude/skills/` se genera automaticamente:

```bash
node .opencode/skills/skill-sync/assets/claude-sync.mjs
```

Correr tras crear/modificar cualquier skill en `.opencode/skills/`.

### MCP

`claude mcp` lee `.mcp.json` raiz — no duplicar.

### Seguridad on-chain

- NUNCA hardcodear private keys o mnemonics
- USDC: exact approval (NUNCA unlimited)
- on-chain results: verificar contra bloque vs optimista
```

### 3.2 Regla de sentinels

- Contenido entre `<!-- claude-skill-sync:begin -->` y `<!-- claude-skill-sync:end -->` es un catalogo generado automaticamente por `claude-sync.mjs` (tabla `| Skill | Descripcion |`).
- EL USUARIO NO EDITA MANUALMENTE el contenido entre sentinels.
- Si se ejecuta `updateClaudeCatalog` sin encontrar sentinels → ERROR (anti-data-loss).

### 3.3 Line count

El archivo entero debe ser <50 lineas (sin contar el code fence del bloque de commando, que es markdown).

---

## 4. Change: `.opencode/skills/skill-sync/SKILL.md` (MODIFY)

Anexar nueva seccion al final del archivo existente (NO reescribir).

### 4.1 Contenido de la nueva seccion

```markdown
---

## Dual-Harness Support (Claude Code)

### Purpose

`.opencode/skills/` es fuente de verdad. `.claude/skills/` se genera automaticamente via conversion determinista.

### How It Works

1. Source: .opencode/skills/<name>/SKILL.md (OpenCode layout)
2. Convert: node .opencode/skills/skill-sync/assets/claude-sync.mjs
3. Dest: .claude/skills/<name>/SKILL.md (Claude Code layout)

The converter reads SKILL.md frontmatter from `.opencode/`, converts OpenCode fields (name, description, allowed-tools, etc.), and writes to `.claude/skills/<name>/`.

### Usage

```
node .opencode/skills/skill-sync/assets/claude-sync.mjs           # Full sync
node .opencode/skills/skill-sync/assets/claude-sync.mjs --dry-run      # Preview
node .opencode/skills/skill-sync/assets/claude-sync.mjs --check        # CI check
```

### Exclusion

- MERGED skills (first 5 lines contain "MERGED into")
- auto_invoke: false
- vendor/ and _shared/ directories
- Missing frontmatter

### CLAUDE.md Catalog

The .claude/CLAUDE.md catalog between sentinels is auto-updated by the converter.
```

### 4.2 Impacto

- +40 lineas nuevas en skill-sync/SKILL.md
- Actualiza el archivo existente sin modificar Part 1 ni Part 2
- Total esperado ~205 lineas (below 400 line limit)

---

## 5. Change: `.opencode/skills/update-skills/SKILL.md` (MODIFY)

Anexar nuevo paso tras Step 8.

### 5.1 Nuevo paso — Step 9: Sync a Claude Code

Insertar tras Step 8 (Sincronizar AGENTS.md):

```markdown
#### Step 9: Sync a Claude Code (dual-harness)

Tras actualizar cualquier skill en `.opencode/skills/<nombre>/`, también actualizar la version de Claude Code:

```bash
node .opencode/skills/skill-sync/assets/claude-sync.mjs
```

**Quality Gate G9**: `.claude/skills/<nombre>/SKILL.md` debe existir y estar en sync tras el update. Verificar con `--check` mode.
```

### 5.2 Impacto

- +6 lineas (paso + quality gate)
- Total esperado ~466 lineas (below 400 + 800 buffer for update-skills)
- No modifica ningun paso existente

---

## 6. Change: `.gitignore` (MODIFY)

Reglas para evitar duplicar archivos de referencia Claude Code.

### 6.1 Reglas a agregar

```gitignore
# Claude Code - generated skills (source: .opencode/)
.claude/skills/*/references/**
.claude/skills/*/assets/**
```

### 6.2 Decision

| Path | Ignored? | Rationale |
|------|----------|-----------|
| `.claude/skills/*/references/**` | SI | ~600 archivos duplicados, no bloat repo |
| `.claude/skills/*/assets/**` | SI (optional pero recomendado) | Assets ya existen en `.opencode/`, no valor duplicando |
| `.claude/skills/*/SKILL.md` | NO | Pequenos, generados, proporcionan contexto a Claude Code |
| `.claude/settings.local.json` | YA IGNORED | Por Claude Code, ya en .gitignore actual |
| `.claude/CLAUDE.md` | NO | Fuente de contexto para Claude Code |

---

## 7. Change: `openspec/changes/hybrid-claude-opencode/proposal.md` (MODIFY)

Corregir referencia del path del conversor.

### 7.1 Cambio requerido

Reemplazar **todas** las ocurrencias de:
- `tools/convert-skills.mjs` → `.opencode/skills/skill-sync/assets/claude-sync.mjs`

Esta correccion se aplicara en el proposal.md para reflejar la decision del design phase.

---

## 8. Aceptacion verificable

| # | Criterio | Como verificar |
|---|----------|----------------|
| A1 | `claude-sync.mjs` existe en `.opencode/skills/skill-sync/assets/` | `ls .opencode/skills/skill-sync/assets/claude-sync.mjs` o `node -e "import('./.../claude-sync.mjs')"` |
| A2 | Las 6 funciones exportadas son importables | `import { convertFrontmatter, shouldInclude, convertSkill, updateClaudeCatalog, cliMain } from './claude-sync.mjs'` (parseFrontmatter es auxiliar) |
| A3 | Tests unitarios (25 tests) pasan todos | `node vitest run .opencode/skills/skill-sync/assets/claude-sync.test.mjs` → 25 passed |
| A4 | `convertFrontmatter` fusiona trigger en description | Test 1 — debe pasar |
| A5 | `convertFrontmatter` maneja multiline `description: >-` | Test 2 line 123 — debe pasar |
| A6 | `shouldInclude` excluye MERGED | Test 3 line 312 — debe pasar |
| A7 | `shouldInclude` excluye `auto_invoke: false` | Test 3 line 321 — debe pasar |
| A8 | `shouldInclude` excluye vendor/ y _shared/ | Test 3 line 327 — debe pasar |
| A9 | `shouldInclude` excluye sin frontmatter (null) | Test 3 line 334 — debe pasar |
| A10 | `convertSkill` copia body byte-identico | Test 2 line 232 (knownBody match) — debe pasar |
| A11 | `convertSkill` preserva CRLF | Test 2 line 272 — debe pasar |
| A12 | `convertSkill` copia references/ y assets/ | Test 4 — debe pasar |
| A13 | `convertSkill` no rompe con skill minimal | Test 4 minimal — debe pasar |
| A14 | Idempotencia: segunda ejecucion = byte-identica | Test 5 — debe pasar |
| A15 | `--dry-run` no escribe archivos | Test 6 line 527 — debe pasar |
| A16 | `--check` exit 0 cuando sync | Test 6 line 549 — debe pasar |
| A17 | `--check` exit 1 cuando out-of-sync | Test 6 line 583 — debe pasar |
| A18 | `updateClaudeCatalog` reemplaza contenido entre sentinels | Test 7 — debe pasar |
| A19 | `updateClaudeCatalog` lanza error sin sentinels | Test 7 line 662 — debe pasar |
| A20 | Sentinels CLAUDE.md generados correctamente | `--check` verifica tablas entre sentinels |
| A21 | `.claude/settings.json` existe con estructura `hooks.PostToolUse` | `cat .claude/settings.json` verifica schema |
| A22 | `.claude/settings.json` PostToolUse matcher = `"Edit\|Write\|MultiEdit"` | `cat .claude/settings.json` verifica matcher field |
| A23 | `.claude/settings.json` command = `"pnpm"`, args = `["type-check"]` | `cat .claude/settings.json` verifica command/args |
| A24 | `.claude/settings.json` timeout = 120 | `cat .claude/settings.json` verifica timeout |
| A25 | `.claude/CLAUDE.md` existe y tiene <50 lineas | `wc -l .claude/CLAUDE.md` → count < 50 |
| A26 | `.claude/CLAUDE.md` import `@AGENTS.md` | `grep '@AGENTS.md' .claude/CLAUDE.md` |
| A27 | `.claude/CLAUDE.md` import `@GGA-rules.md` | `grep '@GGA-rules.md' .claude/CLAUDE.md` |
| A28 | `.claude/CLAUDE.md` tiene seccion "## Claude Code" | `grep '## Claude Code' .claude/CLAUDE.md` |
| A29 | `skill-sync/SKILL.md` tiene seccion "Dual-Harness Support" | `grep 'Dual-Harness' .opencode/skills/skill-sync/SKILL.md` |
| A30 | `update-skills/SKILL.md` tiene Step 9 (sync a Claude Code) | `grep 'Step 9' .opencode/skills/update-skills/SKILL.md` |
| A31 | `.gitignore` tiene `.claude/skills/*/references/**` | `grep '.claude/skills' .gitignore` |
| A32 | `--check` con archivo ya sincronizado → exit 0 | Test 6 checkout — debe pasar |
| A33 | `cliMain` retorna Promise<number> (async) | Test 6 line 577 usa `await cliMain(...)` |
| A34 | Flujo Opencode INTACTO: `skill-sync/assets/sync.mjs --check` → exit 0 | `node .opencode/skills/skill-sync/assets/sync.mjs --check` → 0 |
| A35 | FLUJO OPENCODE INTACTO: `pnpm verify-skills --check-only tanstack-query` → scores correctos | `pnpm verify-skills --check-only tanstack-query` passes |

---

## 9. Escenarios alimentadores de tasks (test seams)

Cada scenario de abajo debe traducirse en una o mas tasks en el spec de tasks (sdd-tasks):

### Scenario T1 — Base conversion
- **Given**: Un skill OpenCode valido con frontmatter (name, description, trigger, scope, auto_invoke, allowed-tools) y body markdown
- **When**: `convertSkill(src, dest)` se ejecuta
- **Then**: SKILL.md en dest tiene: frontmatter Claude Code convertido, body byte-identico, sin cambios en estructura

### Scenario T2 — Exclusion MERGED
- **Given**: Skill whose first 5 lines contain "MERGED into another-skill"
- **When**: `cliMain(['node', 'claude-sync.mjs', '--src', PROJECT_ROOT, '--dest', DEST_DIR])`
- **Then**: Este skill NO aparece en `.claude/skills/<merg-ed>/SKILL.md`

### Scenario T3 — Exclusion auto_invoke: false
- **Given**: Skill (e.g., `ship`) with `auto_invoke: false`
- **When**: `cliMain('--src/--dest')`
- **Then**: Este skill NO aparece en `.claude/skills/`

### Scenario T4 — CRLF preservation
- **Given**: SKILL.md con CRLF en el body
- **When**: `convertSkill(src, dest)`
- **Then**: El body en el output tiene CRLF exacto (bytes coincidentes)

### Scenario T5 — Multi-line description YAML >-
- **Given**: SKILL.md with `description: >-` followed by indented continuation lines
- **When**: `convertFrontmatter(fm)` where `fm.description` has been parsed as multi-line string with newline chars
- **Then**: Output `description` is single-line with spaces between segments, no indent

### Scenario T6 — CLAUDE.md generation with sentinels
- **Given**: `.claude/CLAUDE.md` with intro text, sentinels, and outro text
- **When**: `updateClaudeCatalog(content, skillsMeta)` where skillsMeta has 2+ skills
- **Then**: Intro/outro preserved, table between sentinels updated with all skills sorted by name

### Scenario T7 — CLAUDE.md anti-data-loss (no sentinels)
- **Given**: `.claude/CLAUDE.md` that has no sentinel markers
- **When**: `updateClaudeCatalog(content, skillsMeta)`
- **Then**: Throws error with "sentinel" in message, does NOT write anything

### Scenario T8 — --check out of sync
- **Given**: src and dest SKILL.md for the same skill but with different content
- **When**: `cliMain([...cliMain(..., '--check', ...])`
- **Then**: Returns exit code 1, prints out-of-sync summary

### Scenario T9 — --check in sync
- **Given**: src and dest SKILL.md for the same skill with identical content
- **When**: `cliMain([...cliMain(, '--check', ...])`
- **Then**: Returns exit code 0, prints "IN SYNC"

### Scenario T10 — Idempotencia
- **Given**: Skill already converted to `.claude/skills/`
- **When**: `convertSkill(src, dest)` executes a second time
- **Then**: dest SKILL.md is byte-identical to first run (no drift, no append)

---

## 10. Rollback Plan

1. `rm -rf .claude/` — clean slate
2. Revert changes `.opencode/skills/skill-sync/SKILL.md` (remove dual-harness section)
3. Revert changes `.opencode/skills/update-skills/SKILL.md` (remove Step 9)
4. Revert changes `.gitignore` (remove `.claude/` rules)
5. Revert changes `openspec/changes/hybrid-claude-opencode/proposal.md` (fix path reference back if needed)
6. Result: project exactly as before change. Zero impact on Opencode workflow.

---

## 11. Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| `claude-sync.mjs` tiene bug → `.claude/` corrupto | Low (does not affect `.opencode/`) | `--check` mode, `--dry-run` preview, RED tests, G9 quality gate |
| Hooks bloquean flujo del usuario Claude Code | Medium (PostToolUse type-check puede ser lento) | Hook optional, usuario remueve de settings.json, timeout 120s |
| 125 skills × references (~600 archivos) I/O lento | Low (<5s en SSD) | `--dry-run` para preview, recursive copy es fast I/O |
| DIFERENCIA entre `.opencode/` y `.claude/` si sync se olvida | Low (CLAUDE.md documenta workflow; `--check` for CI) | update-skills Step 9, CLAUDE.md note |
| Conversion malinterpreta edge-case de frontmatter | Medium (Claude Code skill tiene informacion erronea) | RED tests cover all edge cases; `--check` detects drift |
| `.claude/` files added to git by mistake | Low (gitignore rules, `.claude/settings.local.json` already gitignored) | `.gitignore` explicit rules for `references/**` and `assets/**` |