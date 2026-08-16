# Proposal: Hybrid Claude Code + Opencode (hybrid-claude-opencode)

> **Status**: proposed
> **Date**: 2026-08-16
> **Branch**: `feature/hybrid-claude-opencode` (SDD artifacts only)
> **Artifact store**: hybrid (engram `sdd/hybrid-claude-opencode/proposal` + this file)
> **Exploration source**: Engram observation #4075 (`sdd/hybrid-claude-opencode/explore`)
> **Next phases**: `sdd-design` (locks conversion pipeline + hook architecture) → `sdd-spec` (formal contracts)
> **Stale artifacts**: any `tasks-*` already drafted by the orchestrator are drafts and will be REPLACED by `sdd-tasks` output downstream.

---

## 1. Intent

CryptoDuels usa OpenCode como harness principal de IA con 125 skills en `.opencode/skills/`. El director ordena habilitar Claude Code como harness secundario sin eliminar ni alterar el flujo Opencode existente. Ambas instancias deben operar simultaneamente con sus propias skills, hooks, y configuraciones.

El problema actual: no hay `.claude/`, no hay CLAUDE.md, no hay settings.json con hooks de Claude Code, y las skills solo existen en `.opencode/`. Copiar manualmente 125+ directorios con ~600 archivos de referencia es inviable y propenso a drift. La fuente de verdad debe ser `.opencode/` y `.claude/` debe ser generado por un script determinista de conversion.

Este proposal establece la arquitectura para un pipeline de conversion `.opencode/skills/` → `.claude/skills/` con conversion de frontmatter, hooks de editor (PreToolUse type-check + session guard), CLAUDE.md minimal, y `.mcp.json` compartida.

---

## 2. Scope

### In scope

- **Script de conversion**: `.opencode/skills/skill-sync/assets/claude-sync.mjs` (o equivalente) que lee `.opencode/skills/*/SKILL.md`, convierte frontmatter al formato Claude Code, y escribe a `.claude/skills/*/SKILL.md`. Incluye `references/` subdirectories.
- **skill-sync modificado**: detectar y procesar AMBAS rutas (`.opencode/skills/` y `.claude/skills/`). Part 1 (AGENTS.md) sin cambios (solo lee `.opencode/`). Part 2 (group audit) genera reporte dual.
- **update-skills modificado**: tras actualizar cualquier skill en `.opencode/skills/<nombre>/`, ejecutar automaticamente el script de conversion para regenerar `.claude/skills/<nombre>/`. Los 8 pasos hardcodeados se reemplazan por un patron dual-path.
- **hooks de Claude Code**: archivo de hooks que usa `matcher` con sintaxis `Edit|Write|MultiEdit` para PreToolUse type-check y un hook session guard que bloquea guardado de sesion.
- **CLAUDE.md**: archivo raiz que importa `@AGENTS.md` + seccion "## Claude Code" (<50 lineas).
- **`.claude/settings.json`**: configuracion base con hooks de editor registrados.
- **`.mcp.json` compartida**: no duplicar; ambos harness leen la misma `.mcp.json` raiz.
- **`.gitignore`**: `.opencode/skills/skill-sync/assets/claude-sync.mjs` (codigo fuente, no ignora); `.claude/skills/references/` se ignora si se considera generado; ver decision final.

### Out of scope (do not extend the proposal to cover these)

- Modificar el contenido de las skills (SKILL.md body, references/, assets/). Solo conversion de frontmatter.
- Hooks de Claude Code beyond PreToolUse type-check y session guard (no hooks de PostToolUse, no custom tool definitions).
- Modificar `opencode.json` o el sistema de skills de OpenCode.
- Soporte para Claude Code Pro/Team/Enterprise features beyond free tier capabilities.
- Migrar skills de `.opencode/` a `.claude/` como fuente de verdad (`.opencode/` permanece como source of truth).
- Soporte para .mdc files (Claude Code no los usa en v1).
- Copia de `ponytail-hooks/` o `hooks-bridge/` (exploracion confirma no hay conflictos).

---

## 3. Approach

### 3.1 Conversion pipeline — LOCKED: script determinista

Un script Node.js (`.opencode/skills/skill-sync/assets/claude-sync.mjs`) ejecuta una conversion determinista de cada skill:

1. Lee `.opencode/skills/<nombre>/SKILL.md`
2. Convierte frontmatter:
   - `name` → se mantiene (identificador unico)
   - `description` → se mantiene (Claude Code usa `description` igual)
   - `trigger` → se mapea a `instructions` preamble en Claude Code format
   - `scope` → se mapea a `allowed-tools` (Claude Code usa `allowedTools` en settings)
   - `auto_invoke` → se mapea a `project_instructions` (Claude Code no tiene auto_invoke; se incluye como comentario al inicio del SKILL.md)
   - `argument-hint` → se mapea a `instructions` preamble
   - `disable-model-invocation` → se mapea a `project_instructions`
3. Copia `references/`, `assets/`, `vendor/` subdirs como existen
4. Escribe `.claude/skills/<nombre>/SKILL.md`

**Pattern de exclusion**: el script respeta las mismas reglas de exclusion que `skill-sync` (MERGED, `auto_invoke: false`, `_shared`).

### 3.2 skill-sync dual-path — LOCKED: Part 2 solo

Part 1 (AGENTS.md sync) NO cambia — sigue leyendo solo `.opencode/skills/`.

Part 2 (group audit) se extiende: ademas de reportar orphans/phantoms en `.opencode/`, ejecuta el script de conversion y reporta orphans/phantoms en `.claude/` comparando con `groups.yaml`.

### 3.3 update-skills dual-path — LOCKED: post-process hook

Los 8 pasos en update-skills que hardcodean `.opencode/skills/<nombre>` se reemplazan por:

```
after_each_skill_update:
  - run: .opencode/skills/skill-sync/assets/claude-sync.mjs --skill <nombre>
  - verify: .claude/skills/<nombre>/SKILL.md exists
```

Esto se documenta en update-skills SKILL.md como "Paso 9: Sync a Claude Code" tras el paso 8 (skill-sync).

### 3.4 Hooks de Claude Code — LOCKED: PreToolUse + session guard

Dos hooks en `.claude/settings.json`:

**Hook 1 — PreToolUse type-check** (`Bash`):
- `matcher`: `Bash(*pnpm type-check*)`
- `permissionDecision`: `deny` (requiere aprobacion explicita)
- `hookSpecificOutput`: script que ejecuta `pnpm type-check` y muestra resultado

**Hook 2 — Session guard**:
- `matcher`: `Write` / `Edit` / `MultiEdit`
- `permissionDecision`: `deny` para archivos que contengan `session` o `memory` en el path
- Bloquea guardado de archivos de sesion automatica

**Nota critica**: en Claude Code, hooks denegados SIEMPRE requieren intervencion explicita del usuario — no hay "aprobar silenciosamente". Los matchers usan sintaxis `ToolName(args)` donde `args` es una glob pattern.

### 3.5 CLAUDE.md — LOCKED: <50 lineas

Archivo raiz `.claude/CLAUDE.md` con:
- `@AGENTS.md` (importa las reglas del proyecto)
- Seccion "## Claude Code" con:
  - Como usar skills (copiar de `.opencode/skills/` via conversion)
  - Limitaciones de Claude Code vs OpenCode
  - Comandos utiles (`pnpm type-check`, `pnpm verify-skills`, etc.)
  - Reglas de seguridad (USDC, on-chain)
  - Estructura de directorios Claude Code

### 3.6 `.mcp.json` compartida — LOCKED: unica fuente

No duplicar. Ambos harness leen `.mcp.json` desde la raiz del repo. Claude Code soporta MCP via `claude mcp` command o via `CLAUDE_MCP_CONFIG` env var. Se documenta en CLAUDE.md como "MCP servers: leen `.mcp.json` raiz — no duplicar".

### 3.7 Gitignore — LOCKED: `.claude/skills/references/`

Los archivos de referencia (~600 archivos en `references/`) son duplicados. Se ignoran en `.gitignore` via `.claude/skills/*/references/**` para no inflar el repositorio. El SKILL.md de cada skill en `.claude/` se commita (es pequeno tras conversion).

---

## 4. Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `.opencode/skills/skill-sync/assets/claude-sync.mjs` | New | Script de conversion determinista `.opencode/` → `.claude/` |
| `.opencode/skills/skill-sync/SKILL.md` | Modified | Part 2: agregar reporte dual y ejecucion de conversion |
| `.opencode/skills/update-skills/SKILL.md` | Modified | Paso 9: post-process hook de conversion tras cada skill update |
| `.claude/CLAUDE.md` | New | Archivo raiz <50 lineas importando @AGENTS.md + seccion Claude Code |
| `.claude/settings.json` | New | Configuracion con hooks de editor (PreToolUse + session guard) |
| `.gitignore` | Modified | Agregar `.claude/skills/*/references/**` |
| `.mcp.json` | No change | Compartida, no duplicar |

---

## 5. Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Conversion de frontmatter pierde informacion (auto_invoke → instructions no es 1:1) | Med | Mapeo documentado explicitamente; `disable-model-invocation` se convierte a comentario en SKILL.md claude |
| Script de conversion se queda desactualizado cuando OpenCode cambia su formato de frontmatter | Med | El script es trivial (YAML parse + write); se actualiza junto con el cambio de formato de OpenCode. Test unitario en `.opencode/skills/skill-sync/assets/claude-sync.test.mjs` |
| `.claude/skills/` se incluye accidentalmente en commits (drift de .gitignore) | Low | `.gitignore` regla `.claude/skills/*/references/**`. SKILL.md se commita (es pequeno). |
| Claude Code hooks bloquean flujo de trabajo del usuario (denied permissions) | Med | Hooks son opcionales — el usuario puede deshabilitarlos en settings.json. PreToolUse type-check es el unico "obrigatorio" para integridad del codigo. |
| 125 skills × references (~600 archivos) generan mucho I/O al convertir | Low | Conversion es file-copy; <5s en SSD. Script con `--dry-run` para preview. |
| No hay conflicto con ponytail-hooks o hooks-bridge (exploracion confirma) | Low | Verificado en exploracion: no hay overlap de archivos ni conflictos de sintaxis |

---

## 6. Rollback Plan

1. **Eliminar `.claude/`**: `rm -rf .claude/` — no afecta ningun archivo de `.opencode/`.
2. **Revertir `.gitignore`**: revertir el commit que agrega la regla de `.claude/skills/*/references/**`.
3. **Revertir skill-sync / update-skills**: revertir los commits que modifican Part 2 de skill-sync y el Paso 9 de update-skills. Los archivos originales de `.opencode/` no se tocan.
4. **Resultado**: el proyecto queda exactamente como antes del cambio. Cero impacto en Opencode.

---

## 7. Dependencies

- **Claude Code v1.x**: el harness debe estar instalado y funcional (`claude` command en PATH). No requiere licencia Pro/Team.
- **Node.js 20+**: para el script de conversion (YAML parse via `yaml` package o parser nativo).
- **No dependencias externas de las skills**: las skills en `.opencode/` ya no tienen dependencias de runtime que afecten a Claude Code (solo docs).
- **`yaml` npm package**: para parse/escritura de frontmatter YAML en el script de conversion.

---

## 8. Success Criteria

- [ ] `.opencode/skills/skill-sync/assets/claude-sync.mjs --dry-run` lista todas las skills que se convertirian sin escribir nada
- [ ] `.opencode/skills/skill-sync/assets/claude-sync.mjs` genera `.claude/skills/<nombre>/SKILL.md` para las 122 skills validas (125 - 3 MERGED - 2 auto_invoke:false)
- [ ] Cada SKILL.md en `.claude/` tiene frontmatter valido en formato Claude Code
- [ ] `skill-sync` Part 2 reporta counts de `.opencode/` y `.claude/` sin diferencias no intencionales
- [ ] `update-skills --check-only tanstack-query` actualiza la skill en `.opencode/` y automaticamente regenera `.claude/`
- [ ] `pnpm type-check` pasa sin errores (prueba de que los hooks de Claude Code no rompen el flujo)
- [ ] `.claude/CLAUDE.md` existe, tiene <50 lineas, y referencia `@AGENTS.md`
- [ ] `.claude/settings.json` existe con hooks PreToolUse y session guard
- [ ] `.mcp.json` raiz es leida por ambos harness sin duplicacion
- [ ] `git status` no muestra archivos `.claude/skills/*/references/**` (gitignore funciona)
- [ ] Flujo Opencode original intacto: `skill-sync --check` pasa, AGENTS.md sincronizado, `update-skills` funciona

---

## 9. Decisions locked by this proposal (cannot be reverted by `sdd-design` without new ask)

1. Fuente de verdad: `.opencode/skills/`. `.claude/skills/` es generado, nunca manual.
2. Conversion: script determinista (no manual copy, no symlink, no git worktree).
3. `.mcp.json`: compartida, no duplicar.
4. CLAUDE.md: <50 lineas, importa @AGENTS.md, seccion Claude Code.
5. Hooks: PreToolUse type-check + session guard. Nada mas en este change.
6. `.gitignore`: `.claude/skills/*/references/**` ignorado; SKILL.md commitado.
7. No romper Opencode: el flujo existente (skill-sync, update-skills, AGENTS.md) debe seguir funcionando sin cambios.

---

## 10. Source of truth

- Exploration: Engram observation #4075 (`sdd/hybrid-claude-opencode/explore`)
- Codebase signals: `.opencode/skills/` (125 dirs), `skill-sync/assets/sync.mjs`, `update-skills/SKILL.md`, `.mcp.json`
- Director decisions: hybrid-claude-opencode grill (copiar TOTAL, fuente de verdad .opencode/, modificar skill-sync/update-skills, hooks PreToolUse, CLAUDE.md, .mcp.json compartida)
