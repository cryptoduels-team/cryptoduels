# tools/

Scripts y utilidades transversales del proyecto — agnósticos al agente IA.

## Convención multi-agente

CryptoDuels se desarrolla con asistencia de agentes IA (Claude Code, OpenCode + NaN, futuros). La disciplina de desarrollo (skills, hooks, slash commands) se diseña para ser portable entre agentes.

### Ubicación canónica (P2, P3 del plan de migración)

| Activo | Path canónico | Notas |
|---|---|---|
| Reglas técnicas | `AGENTS.md` (raíz) | Estándar abierto. Leído por OpenCode, Codex, Cursor, Pi y otros. Claude Code lo lee vía `CLAUDE.md` que apunta aquí (o directamente). |
| Preferencias del director | `AGENTS.local.md` + `CLAUDE.local.md` | Ambos gitignored. Mantener sincronizados manualmente. |
| Hooks (guardrails) | `.claude/hooks/*.sh` | Scripts bash agnósticos. La carpeta se llama `.claude/` por inercia histórica pero NO está atada a Claude Code — cualquier agente puede invocarlos. |
| Skills | `.claude/skills/*/SKILL.md` | Source único. OMO (en OpenCode) los consume vía compat layer. Futuros agentes pueden requerir un sync script en este directorio. |
| Slash commands | `.claude/commands/` (Claude) + `.opencode/commands/` (si OMO no los compat directo) | OMO declara compat directa con los de Claude Code; validar en Fase 2.bis. |
| MCPs | `.claude/settings.json` (Claude) + `opencode.json` (OpenCode) | Estándar abierto. La lista de MCPs debe estar en ambos para que cada agente los cargue. |

### Agentes soportados (hoy)

| Agente | Config | Estado |
|---|---|---|
| Claude Code | `.claude/`, `CLAUDE.md`, `CLAUDE.local.md` | Producción — no se toca |
| OpenCode + OMO + NaN | `.opencode/`, `opencode.json`, `AGENTS.local.md` | En migración (mayo 2026) |

### Añadir un agente futuro

1. Crear `<agente>/config-file` con su configuración propia.
2. Si requiere transformación de skills, añadir `tools/sync-<agente>-skills.mjs` que lea `.claude/skills/` y emita el formato esperado.
3. Si requiere transformación de hooks, añadir wrapper en `<agente>/...` que delegue a `.claude/hooks/*.sh`.
4. Documentar en este README, sección "Agentes soportados".

**Principio P4**: añadir un agente NO debe modificar `AGENTS.md`, `.claude/hooks/*.sh`, ni `.claude/skills/*/SKILL.md`. Solo añadir archivos en la ubicación del nuevo agente.

## Scripts disponibles

(vacío por ahora — se irán añadiendo en próximas fases)

## Setup para OpenCode + NaN

### 1. Variables de entorno

Crear `.env.local` (gitignored) en la raíz con:

```bash
# NaN Builders — provider LLM para OpenCode + OMO
# Obtener API key en: https://cloud.nan.builders/settings
NAN_API_KEY=tu-key-aqui
```

OpenCode lee `{env:NAN_API_KEY}` desde `opencode.json` automáticamente al arrancar.

### 2. Instalación de OpenCode y OMO

```bash
# Instalar OpenCode globalmente
pnpm add -g opencode-ai

# Instalar OMO (oh-my-opencode / oh-my-openagent)
# Verificar nombre actual del paquete en https://github.com/code-yeongyu/oh-my-openagent
npm install -g oh-my-opencode
```

OpenCode lee `opencode.json` automáticamente cuando arranca desde la raíz del repo.

### 3. Verificación

```bash
# Diagnóstico de OMO
bunx oh-my-opencode doctor

# Arrancar OpenCode y validar
opencode
# En el TUI: /models → debe listar `nan/qwen3.6` y `nan/gemma4`
```

### 4. Validación empírica (checklist V1-V10)

Ver `MIGRATION-CLAUDE-TO-OPENCODE.md` § Fase 2.bis. Decision gate: score ≥8/10 para continuar con OMO; <8/10 activa plan B (Apéndice D).
