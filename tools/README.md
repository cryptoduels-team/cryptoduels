# tools/

Scripts y utilidades transversales del proyecto — agnosticos al agente IA.

## Convencion multi-agente

CryptoDuels se desarrolla con asistencia de agentes IA (OpenCode, NaN y futuros).

### Ubicacion canonica

| Activo | Path canonico | Notas |
|--------|---------------|-------|
| Reglas tecnicas | `AGENTS.md` (raiz) + zona + `GGA-rules.md` | Multiples AGENTS.md por zona cargados via `opencode.json` |
| Preferencias del director | `AGENTS.local.md` | Gitignored |
| Hooks (guardrails) | `.opencode/plugins/hooks-bridge/` | TypeScript hooks nativos |
| Skills | `.opencode/skills/*/SKILL.md` | Source unico. Cargados automaticamente por OpenCode |
| MCPs | `opencode.json` + `.mcp.json` | Abierto. Configuracion en raiz |

### Agentes soportados

| Agente | Config | Estado |
|--------|--------|--------|
| OpenCode + NaN | `.opencode/`, `opencode.json`, `AGENTS.local.md` | Produccion |

### Anadir un agente futuro

1. Crear `<agente>/config-file` con su configuracion propia.
2. Si requiere transformacion de skills, anadir `tools/sync-<agente>-skills.mjs` que lea `.opencode/skills/` y emita el formato esperado.
3. Documentar en este README, seccion "Agentes soportados".

**Principio P4**: anadir un agente NO debe modificar `AGENTS.md` ni `.opencode/skills/*/SKILL.md`. Solo anadir archivos en la ubicacion del nuevo agente.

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

OpenCode lee `{env:NAN_API_KEY}` desde `opencode.json` automaticamente al arrancar.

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