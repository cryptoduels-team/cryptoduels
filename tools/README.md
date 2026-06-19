# tools/

Scripts y utilidades transversales del proyecto ÔÇö agn├│sticos al agente IA.

## Convenci├│n multi-agente

CryptoDuels se desarrolla con asistencia de agentes IA (Claude Code, OpenCode + NaN, futuros). La disciplina de desarrollo (skills, hooks, slash commands) se dise├▒a para ser portable entre agentes.

### Ubicaci├│n can├│nica (P2, P3 del plan de migraci├│n)

| Activo | Path can├│nico | Notas |
|---|---|---|
| Reglas t├®cnicas | `AGENTS.md` (ra├¡z) | Est├índar abierto. Le├¡do por OpenCode, Codex, Cursor, Pi y otros. Claude Code lo lee v├¡a `CLAUDE.md` que apunta aqu├¡ (o directamente). |
| Preferencias del director | `AGENTS.local.md` + `CLAUDE.local.md` | Ambos gitignored. Mantener sincronizados manualmente. |
| Hooks (guardrails) | `.claude/hooks/*.sh` | Scripts bash agn├│sticos. La carpeta se llama `.claude/` por inercia hist├│rica pero NO est├í atada a Claude Code ÔÇö cualquier agente puede invocarlos. |
| Skills | `.claude/skills/*/SKILL.md` | Source ├║nico. OMO (en OpenCode) los consume v├¡a compat layer. Futuros agentes pueden requerir un sync script en este directorio. |
| Slash commands | `.claude/commands/` (Claude) + `.opencode/commands/` (si OMO no los compat directo) | OMO declara compat directa con los de Claude Code; validar en Fase 2.bis. |
| MCPs | `.claude/settings.json` (Claude) + `opencode.json` (OpenCode) | Est├índar abierto. La lista de MCPs debe estar en ambos para que cada agente los cargue. |

### Agentes soportados (hoy)

| Agente | Config | Estado |
|---|---|---|
| Claude Code | `.claude/`, `CLAUDE.md`, `CLAUDE.local.md` | Producci├│n ÔÇö no se toca |
| OpenCode + OMO + NaN | `.opencode/`, `opencode.json`, `AGENTS.local.md` | En migraci├│n (mayo 2026) |

### A├▒adir un agente futuro

1. Crear `<agente>/config-file` con su configuraci├│n propia.
2. Si requiere transformaci├│n de skills, a├▒adir `tools/sync-<agente>-skills.mjs` que lea `.claude/skills/` y emita el formato esperado.
3. Si requiere transformaci├│n de hooks, a├▒adir wrapper en `<agente>/...` que delegue a `.claude/hooks/*.sh`.
4. Documentar en este README, secci├│n "Agentes soportados".

**Principio P4**: a├▒adir un agente NO debe modificar `AGENTS.md`, `.claude/hooks/*.sh`, ni `.claude/skills/*/SKILL.md`. Solo a├▒adir archivos en la ubicaci├│n del nuevo agente.

## Scripts disponibles

(vac├¡o por ahora ÔÇö se ir├ín a├▒adiendo en pr├│ximas fases)

## Setup para OpenCode + NaN

### 1. Variables de entorno

Crear `.env.local` (gitignored) en la ra├¡z con:

```bash
# NaN Builders ÔÇö provider LLM para OpenCode + OMO
# Obtener API key en: https://cloud.nan.builders/settings
NAN_API_KEY=tu-key-aqui
```

OpenCode lee `{env:NAN_API_KEY}` desde `opencode.json` autom├íticamente al arrancar.

### 2. Instalaci├│n de OpenCode y OMO

```bash
# Instalar OpenCode globalmente
pnpm add -g opencode-ai

# Instalar OMO (oh-my-opencode / oh-my-openagent)
# Verificar nombre actual del paquete en https://github.com/code-yeongyu/oh-my-openagent
npm install -g oh-my-opencode
```

OpenCode lee `opencode.json` autom├íticamente cuando arranca desde la ra├¡z del repo.

### 3. Verificaci├│n

```bash
# Diagn├│stico de OMO
bunx oh-my-opencode doctor

# Arrancar OpenCode y validar
opencode
# En el TUI: /models ÔåÆ debe listar `nan/qwen3.6` y `nan/gemma4`
```

### 4. Validaci├│n emp├¡rica (checklist V1-V10)

Ver `MIGRATION-CLAUDE-TO-OPENCODE.md` ┬º Fase 2.bis. Decision gate: score ÔëÑ8/10 para continuar con OMO; <8/10 activa plan B (Ap├®ndice D).
