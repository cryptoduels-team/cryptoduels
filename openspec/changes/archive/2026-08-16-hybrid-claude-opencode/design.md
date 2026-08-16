# Design: Hybrid Claude Code + OpenCode (hybrid-claude-opencode)

> **Phase**: design
> **Date**: 2026-08-16
> **Branch**: feature/hybrid-claude-opencode
> **Source of truth**: Engram sdd/hybrid-claude-opencode/design + this file
> **Followed by**: sdd-spec (formal contracts, exact formats)

---

## 0. Executive Summary

CryptoDuels usa OpenCode como harness principal con ~125 skills en `.opencode/skills/`. Se habilita **Claude Code como harness secundario** operando en paralelo sin romper el flujo Opencode. La fuente de verdad es `.opencode/`, y `.claude/` se genera via script determinista de conversion. Hooks de editor (type-check post-edicion), CLAUDE.md <50 lineas, y adaptacion de skill-sync / update-skills.

---

## 1. Decision de ubicacion del conversor (RESUELVE CONFLICTO PROPOSAL)

### Contexto

- Tests RED (`claude-sync.test.mjs`) importan desde:
  ```js
  var modulePath = join(ASSETS_DIR, 'claude-sync.mjs');
  // ASSETS_DIR = .opencode/skills/skill-sync/assets/
  ```
- Proposal (sub-agente anterior) menciona `tools/convert-skills.mjs`.
- Ya existe `tools/sync-claude-to-opencode.mjs` (conversion Claude -> OpenCode, opuesta a la necesaria).

### Decision: `skill-sync/assets/claude-sync.mjs`

**Ponytail rationale**: el menor camino posible para que tests pasen sin reescribirlos. `assets/` ya contiene `sync.mjs`. Colocar `claude-sync.mjs` como el **segundo script del skill-sync** es:

- Cero breaking change en tests (paths relativos respetados)
- Consistencia con sync.mjs (mismo directorio `assets/`)
- Cero necesidad de mover tests ni reescribir import paths
- Actualiza proposal: `tools/convert-skills.mjs` -> `.opencode/skills/skill-sync/assets/claude-sync.mjs`

El proposal (proxima fase) debe ser actualizado para reflejar esta ubicacion.

### Estructura resultante

```
skill-sync/
├── SKILL.md          (modified - documenta dual-flow)
└── assets/
   ├── sync.mjs       (NO changes - sigue generando AGENTS.md)
   ├── claude-sync.mjs (NEW - conversor OpenCode->Claude)
   └── claude-sync.test.mjs (NO changes - definicion del contrato)
```

`tools/` permanece intacto. `tools/sync-claude-to-opencode.mjs` hace conversion opuesta y se documenta pero no se toca.

---

## 2. Arquitectura del conversor `claude-sync.mjs`

### 2.1 Funciones publicas (contrato RED)

| Funcion | Args | Retorno | Proposito |
|---------|------|---------|-----------|
| `parseFrontmatter(content)` | string | object \| null | Parsea YAML frontmatter (reutilizado de sync.mjs) |
| `convertFrontmatter(fm)` | object | object | Convierte campos OpenCode -> Claude Code |
| `shouldInclude(dirPath, content, fm)` | string, string, object | boolean | Filtro de exclusion |
| `convertSkill(srcDir, destDir)` | string, string | void | Convierte + copia un skill |
| `updateClaudeCatalog(content, skillsMeta)` | string, object[] | string | Reemplaza tabla entre sentinels en CLAUDE.md |
| `cliMain(argv)` | string[] | Promise\<number\> | CLI (--dry-run, --check, --src, --dest) |

### 2.2 Flujo general (cliMain)

```
cliMain(argv[])
  -> parse flags: --dry-run, --check, --src, --dest
  -> leer SKILLS_DIR: readdirSync, filtrar dirs con SKILL.md
  -> for each dir:
       -> read SKILL.md content
       -> parse frontmatter -> null? skip
       -> shouldInclude -> false? skip
       -> if not dry-run: convertSkill(dir, destDir)
       -> if not dry-run: update CLAUDE.md sentinels
  -> if check-mode: compare generated with dest -> exit 0|1
  -> if dry-run: print diff summary
  -> else: write SKILL.md files, print counts
```

### 2.3 Conversor individual (convertSkill)

```
convertSkill(srcDir, destDir):
  1. read SKILL.md from srcDir (raw byte string, preserve encoding)
  2. parse frontmatter -> fm (null -> throw/error)
  3. shouldInclude check (defensive second pass)
  4. convert frontmatter -> claude-fm
  5. extract body = everything after second '---' line in original content
  6. write SKILL.md to destDir:
       ---\n
       {claude-fm formatted as YAML}
       ---\n\n
       {body - byte-identical, preserve CRLF/LF}
  7. recursive-copy srcDir/references/ -> destDir/references/ (if exists)
  8. recursive-copy srcDir/assets/ -> destDir/assets/ (if exists)
```

### 2.4 Flags CLI

| Flag | Tipo | Default | Efecto |
|------|------|---------|--------|
| `--dry-run` | boolean | false | Imprimir what-would-change, no escribir |
| `--check` | boolean | false | Exit 0 si en sync, exit 1 si no (CI mode) |
| `--src` | string | `.opencode/skills` | Directorio origen |
| `--dest` | string | `.claude/skills` | Directorio destino |

### 2.5 Sentinels CLAUDE.md

Sentinel markers: `<!-- claude-skill-sync:begin -->` y `<!-- claude-skill-sync:end -->`.

`updateClaudeCatalog(claudeMdContent, skillsMeta)`:
- Busca ambos sentinels
- Reemplaza contenido entre ellos con nueva tabla `| Skill | Descripcion |`
- Preserva TODO contenido FUERA de sentinels
- Lanza error si sentinels no encontrados

---

## 3. Mapeo de conversion frontmatter campo por campo

### 3.1 Tabla completa

| Campo OpenCode | Campo Claude Code | Conversion |
|----------------|-------------------|------------|
| `name` | `name` | No-change. Identificador unico. |
| `description` | `description` | Append: `Trigger: {trigger}`. Multi-line `>-` normaliza a single-line (join espacios). |
| `trigger: "..."` | (eliminado) | Fusionado en description. |
| `scope` | (eliminado) | No relevante para Claude Code. |
| `auto_invoke: [...]` | (eliminado) | No existe en Claude Code. Descartado. |
| `auto_invoke: false` | (excluido) | `shouldInclude` = false. |
| `allowed-tools: "A, B"` | `allowed_tools: ["A", "B"]` | String CSV -> array JSON. Separator: `,` comma. |
| `allowed-tools` ausente | (no incluido) | No se incluye `allowed_tools`. |
| `disable_model_invocation` | `disable_model_invocation` | Default: `false` si no especificado. Se pase por. |
| `argument-hint` | (append a description) | Prepend: `Hint: {value}. {description}` |
| `metadata: {filePattern, bashPattern, priority}` | (eliminado) | Descartado. |
| `references/` subdir | `references/` subdir | Copia recursiva byte-identica. |
| `assets/` subdir | `assets/` subdir | Copia recursiva byte-identica. |

### 3.2 Ejemplos output YAML

**Ejemplo 1 — Skill basico:**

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

**Ejemplo 2 — Skill sin `allowed-tools`:**

```yaml
name: ponytail
description: Forces the laziest solution. Use when deleting files or simplifying code. Triggers on ponytail, delete, simplify...
disable_model_invocation: false
```

### 3.3 Edge cases

| Caso | Tratamiento |
|------|-------------|
| Multi-line `description: >-` YAML | Unir con espacios, strip indentacion |
| `description` sin `trigger` | Solo description, sin append |
| `auto_invoke: false` | shouldInclude = false. Never converted. |
| `name: ""` (empty) | shouldInclude = false. Excluded. |
| `MERGED into` en primeras 5 lineas | shouldInclude = false. Excluded. |
| Directory `vendor/` | shouldInclude = false. Third-party. |
| Directory `_shared/` | shouldInclude = false. Shared, non-auto-invocable. |
| No frontmatter (parseFrontmatter -> null) | shouldInclude = false. |
| Body con CRLF | Preserve CRLF exactly. Raw string copy. |
| Skill sin `references/` or `assets/` | No error. SKILL.md only. |
| `argument-hint` present | Prepend to description: `Hint: {value}. {description}` |

---

## 4. `.claude/settings.json` - Hooks

### Fuentes consultadas

Documentacion oficial Claude Code Hooks: https://code.claude.com/docs/en/hooks
- `hooks.*.matcher` filters on tool names (`Bash`, `Edit, Write`) or patterns
- `hooks.*.if` uses permission rule syntax for filtering tool names + args
- `PostToolUse` fires after a tool executes successfully
- No `SessionWrite` or `SessionSave` event available

### 4.1 PostToolUse type-check (chosen over PreToolUse)

**Decision**: usar `PostToolUse` in lugar de `PreToolUse` para type-check.

- `PreToolUse` happens BEFORE the edit is applied. No diff to type-check.
- `PostToolUse` happens AFTER the edit is applied. Diff is ready.
- A PreToolUse that denies the tool provides no utility: the user wants the edit.
- PostToolUse is the only sensible option.

```jsonc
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

### 4.2 Session Guard - decision

**Documentacion**: No hay evento dedicado para interceptar escritura de archivos de sesion. `SessionEnd` solo informa por que termino la sesion, no filtra por contenido de escritura.

**Decision**: NO se incluye session guard como hook. No hay evento dedicado. En su lugar:
- Se documenta en CLAUDE.md que el USER debe evitar guardar archivos de session manualmente
- PostToolUse + type-check es la unica proteccion automatizada
- Si en el futuro Claude Code expone un evento, se puede anadir

### 4.3 Settings.json final

See §4.1 above. Hooks definidos a nivel project (`.`). USER puede sobre-escribir con `.claude/settings.local.json` si necesita desactivar.

---

## 5. `.claude/CLAUDE.md`

### Estructura (target <50 lineas)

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

`claude mcp` lee `.mcp.json` raiz - no duplicar.

### Seguridad on-chain

- NUNCA hardcodear private keys o mnemonics
- USDC: exact approval (NUNCA unlimited)
- on-chain results: verificar contra bloque vs optimista
```

**Line count**: ~35 lineas (sin code fence del code block). Well under 50 lineas.

---

## 6. Modificacion de `skill-sync/SKILL.md`

### Cambio: nuevo seccion "Dual-Harness Support"

NO se reescribe el archivo existente. Se anexa una nueva seccion al final.

```markdown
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

**Impacto esperado**: ~40 lineas nuevas. Total ~205 lineas (below 400 line limit).

---

## 7. Modificacion de `update-skills/SKILL.md`

### Cambio: Step 9 (sync a Claude Code) tras Step 8 (AGENTS.md sync)

**Paso existente (Step 8)**:
```
Sincronizar AGENTS.md (skill-sync)
node .opencode/skills/skill-sync/assets/sync.mjs
```

**Nuevo paso (Step 9)**:
```
Sync a Claude Code (dual-harness)
node .opencode/skills/skill-sync/assets/claude-sync.mjs
```

Anade una nueva sub-seccion `#### Step 9: Sync a Claude Code` (3 lineas) + nueva Quality Gate G9.

**Impacto**: ~6 lineas anadidas. Total ~466 lineas.

---

## 8. Verificacion runtime

### Post-implementacion, verificar:

1. **Tests unitarios** (RED -> GREEN -> VERIFIED):
   - `node .../vitest run .opencode/skills/skill-sync/assets/claude-sync.test.mjs`
   - Los 25 tests definidos deben pasar.

2. **Dry-run**:
   - `node .opencode/skills/skill-sync/assets/claude-sync.mjs --dry-run`
   - Debe listar skills que se convirtieron sin escribir.

3. **Sync completo**:
   - `node .opencode/skills/skill-sync/assets/claude-sync.mjs`
   - Debe generar `.claude/skills/<name>/SKILL.md` para cada skill valida.

4. **Check mode CI**:
   - `node .opencode/skills/skill-sync/assets/claude-sync.mjs --check`
   - Exit 0 si `.claude/` esta en sync, exit 1 si no.

5. **Claude Code ve las skills**:
   - `claude /skills` (en terminal Claude Code)
   - Debe listar las ~122 skills convertidas.

6. **Integridad Opencode (no romper)**:
   - `node .opencode/skills/skill-sync/assets/sync.mjs --check` -> exit 0
   - `pnpm verify-skills --check-only <skill>` -> scores correctos

7. **Line count CLAUDE.md**:
   - `wc -l .claude/CLAUDE.md` -> debe ser < 50.

---

## 9. .gitignore

| Path | Rule | Rationale |
|------|------|-----------|
| `.claude/skills/*/references/**` | ignore | ~600 duplicate reference files, don't bloat repo |
| `.claude/skills/*/assets/**` | ignore (optional) | Assets already exist in `.opencode/`, no value duplicating |
| `.claude/settings.local.json` | ignore | Already gitignored by Claude Code |
| `.claude/skills/*/SKILL.md` | COMMIT | Small, generated, provides Claude Code skill context |

**Exact rules for root `.gitignore`**:
```gitignore
# Claude Code - generated skills (source: .opencode/)
.claude/skills/*/references/**
.claude/skills/*/assets/**
```

---

## 10. Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| claude-sync.mjs has bug -> `.claude/` corrupto | Low (does not affect `.opencode/`) | `--check` mode, `--dry-run` preview, RED tests |
| Hooks block Claude Code user workflow | Medium (PostToolUse type-check can be slow) | Hooks optional, user removes from settings.json, uses 120s timeout |
| 125 skills + references (~600 files) I/O slow | Low (<5s on SSD) | `--dry-run` for preview |
| DRIFT between `.opencode/` and `.claude/` if sync forgotten | Low (CLAUDE.md documents workflow; `--check` for CI) | update-skills Step 9, CLAUDE.md note |
| Conversion misinterprets frontmatter edge-case | Medium (Claude Code skill has wrong info) | RED tests cover edge cases; `--check` detects drift |

---

## 11. Rollback Plan

1. `rm -rf .claude/` -> clean
2. Revert changes `.opencode/skills/skill-sync/SKILL.md` (remove dual-harness section)
3. Revert changes `.opencode/skills/update-skills/SKILL.md` (remove Step 9)
4. Revert changes `.gitignore` (remove `.claude/` rules)
5. Result: project exactly as before change. Zero impact on Opencode.

---

## 12. Files affected (summary)

| File | Action | Change |
|------|--------|--------|
| `.opencode/skills/skill-sync/assets/claude-sync.mjs` | **NEW** | Converter determinista, ~300-400 lines |
| `.opencode/skills/skill-sync/SKILL.md` | **MODIFY** | +40 lines (dual-harness section) |
| `.opencode/skills/update-skills/SKILL.md` | **MODIFY** | +6 lines (Step 9) |
| `.claude/settings.json` | **NEW** | Hooks config (PostToolUse type-check) |
| `.claude/CLAUDE.md` | **NEW** | Project doc, <50 lines |
| `.gitignore` (root) | **MODIFY** | Add `.claude/skills/*/*` ignore rules |

---

## 13. Next: sdd-spec

Next phase: `sdd-spec` (formal contracts, exact formats, test scenarios).
The spec should define:
- Exact input/output schemas for all 6 public functions
- File-by-file change specification
- Test scenarios (happy path, all edge cases, error paths)
- Integration test plan (how to verify dual-harness works end-to-end)