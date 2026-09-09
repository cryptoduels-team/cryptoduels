# tools/

Scripts y utilidades transversales del proyecto — agnosticos al agente IA.

## Convencion multi-agente

CryptoDuels se desarrolla con asistencia de agentes IA (OpenCode, NaN y futuros).

### Ubicacion canonica

| Activo | Path canonico | Notas |
|--------|---------------|-------|
| Reglas tecnicas | `AGENTS.md` (raiz) + zona + `GGA-rules.md` | Multiples AGENTS.md por zona (Pi los carga nativamente) |
| Preferencias del director | `AGENTS.local.md` | Gitignored |
| Hooks (guardrails) | — | Los hooks-bridge de OpenCode se retiraron con su uninstall (2026-09-09); su cobertura vive en skills + settings |
| Skills | `.pi/skills/*/SKILL.md` | Source unico. Cargado por Pi via `.pi/settings.json` |
| MCPs | — | MCP retirados (incompatibles con Pi); los equivalentes viven como skills CLI (`better-icons-cli`, `code-review-graph-cli`) y CLIs de toolchain |

### Agentes soportados

| Agente | Config | Estado |
|--------|--------|--------|
| Pi | `.pi/skills/`, `.pi/settings.json` | Produccion (OpenCode retirado 2026-09-09; backup en Desktop/opencode-backup-20260909) |

### Anadir un agente futuro

1. Crear `<agente>/config-file` con su configuracion propia.
2. Si requiere transformacion de skills, anadir `tools/sync-<agente>-skills.mjs` que lea `.pi/skills/` y emita el formato esperado.
3. Documentar en este README, seccion "Agentes soportados".

**Principio P4**: anadir un agente NO debe modificar `AGENTS.md` ni `.pi/skills/*/SKILL.md`. Solo anadir archivos en la ubicacion del nuevo agente.

## Scripts disponibles

(Vacio — se iran anadiendo en proximas fases)

## Setup para OpenCode + NaN

### 1. Variables de entorno

Crear `.env.local` (gitignored) en la raiz con:

```bash
# NaN Builders — provider LLM para OpenCode
# Obtener API key en: https://cloud.nan.builders/settings
NAN_API_KEY=tu-key-aqui
```

Nota histórica: el routing NAN de OpenCode (`opencode.json`) se retiró con la desinstalación de OpenCode.

### 2. Instalacion de OpenCode

```bash
pnpm add -g opencode-ai
```

OpenCode lee `opencode.json` automaticamente cuando arranca desde la raiz del repo.

### 3. Verificacion

```bash
opencode
# En el TUI: /models → debe listar los modelos configurados
```