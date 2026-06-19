---
name: skill-sync
description: >
  Syncs skill metadata to AGENTS.md auto-invoke tables and audits the
  update-skills group index for orphaned or phantom skills.
  Trigger: After creating/modifying a skill, or to regenerate AGENTS.md tables.
trigger: "despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills, auditar grupos"
scope: root
auto_invoke:
  - "despues de crear o modificar una skill"
  - "regenerar tablas auto-invoke en AGENTS.md"
  - "sincronizar skills entre agentes"
  - "auditar grupos de update-skills"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Skill Sync — Auto-invoke Table Generator + Group Auditor

## Parte 1: Sincronizacion de AGENTS.md

### Purpose

Keeps AGENTS.md auto-invoke sections synchronized with skill metadata.

### How It Works

1. Read all `.claude/skills/*/SKILL.md` files
2. Extract `name`, `scope`, and `auto_invoke` from frontmatter
3. Group skills by scope
4. Generate auto-invoke tables in AGENTS.md (after the coding standards section)
5. Optionally copy AGENTS.md → CLAUDE.md sections

### Scope → File Mapping

| Scope | Updated File |
|-------|-------------|
| `root` | `AGENTS.md` (root) |
| `contracts` | `contracts/AGENTS.md` (future) |
| `frontend` | `apps/web/AGENTS.md` (future) |
| `backend` | `apps/worker/AGENTS.md` (future) |
| `shared` | `AGENTS.md` (root, shared section) |

### Usage

Run the sync script:
```bash
# Sync all scopes
./skills/sync.sh

# Preview changes without writing
./skills/sync.sh --dry-run

# Sync specific scope only
./skills/sync.sh --scope contracts
```

Or ask the agent: "sincroniza las skills" / "regenera AGENTS.md"

### Manual Sync Process

If the script is not available, the agent should:

1. `Glob: .claude/skills/*/SKILL.md` to find all skills
2. For each, read the first 15 lines to extract frontmatter
3. Group by `scope` field
4. Generate tables with format:
   ```
   | Accion | Skill | Trigger |
   |--------|-------|---------|
   | {auto_invoke[0]} | `{name}` | {trigger keywords} |
   ```
5. Replace the `## Skills — Auto-invocacion` section in AGENTS.md

### Checklist After Sync

- [ ] All skills have `scope` in frontmatter
- [ ] All skills have `auto_invoke` in frontmatter
- [ ] AGENTS.md tables match skill count
- [ ] No duplicate entries

---

## Parte 2: Auditoria de grupos de update-skills

### Purpose

Detecta skills huerfanas (sin grupo) y fantasma (en grupo pero no existen en disco)
para mantener el indice de grupos actualizado.

### When to Run

Ejecutar esta auditoria SIEMPRE despues de completar la Parte 1 (sync de AGENTS.md).

### How It Works

1. **Leer groups.yaml**: `.claude/skills/update-skills/groups.yaml`
   - Si no existe → mostrar aviso: "groups.yaml no encontrado. Ejecuta `/update-skills --list` para verificar." y saltar esta parte.

2. **Obtener skills en disco**: `Glob: .claude/skills/*/SKILL.md`
   - Extraer nombre de cada skill del path (el directorio padre)
   - **Excluir meta-skills**: `skill-creator`, `skill-sync`, `update-skills`, `learn`, `enforce-skills`, `output-skill`, `sprint-journal`
   - **Excluir skills de terceros**: directorios bajo `vendor/` o `_shared/`
   - **Excluir skills MERGED**: skills cuyo SKILL.md contenga "MERGED into" en las primeras 5 lineas

3. **Obtener skills en grupos**: parsear groups.yaml y recopilar TODAS las skills de todos los grupos (una skill puede estar en multiples grupos — esto es valido).

4. **Comparar**:
   - **Huerfanas**: skills en disco que NO aparecen en ningun grupo
   - **Fantasma**: skills en grupos que NO existen en disco

5. **Para skills huerfanas, sugerir grupo** usando heuristicas:
   - Nombre contiene "test", "testing", "fuzz", "vitest" → `testing`
   - Nombre contiene "security", "audit", "vulnerability" → `security`
   - Nombre contiene "deploy", "railway", "vercel", "sentry", "monitor" → `devops`
   - Nombre contiene "solidity", "contract", "uups", "proxy" → `blockchain`
   - Nombre contiene "ws", "websocket", "redis", "match", "operator" → `backend`
   - Nombre contiene "react", "next", "tailwind", "shadcn", "css", "pwa" → `frontend`
   - Nombre contiene "wallet", "usdc", "siwe", "web3", "ronin" → `web3`
   - Nombre contiene "game", "chess", "animation", "duel" → `games`
   - Nombre contiene "gsap", "scroll", "landing", "design", "seo", "a11y" → `design`
   - Default → `patterns`
   - Tambien leer `description` del frontmatter para refinar la sugerencia

6. **Reportar al usuario**:

```
## Auditoria de grupos

### Skills huerfanas (sin grupo asignado)
| Skill | Grupo sugerido | Razon |
|-------|----------------|-------|
| zod-4 | patterns | nombre contiene "validation" |
| next-upgrade | frontend | nombre contiene "next" |

### Skills fantasma (en grupo pero no existen)
| Skill | Grupo | Accion |
|-------|-------|--------|
| old-skill-removed | testing | Eliminar de groups.yaml |

### Resumen
- Skills en disco: 120
- Skills en grupos: 92 (unicas, sin contar duplicados entre grupos)
- Huerfanas: 28
- Fantasma: 0
```

7. **NUNCA modificar groups.yaml automaticamente**. Solo reportar y sugerir.
   El usuario decide si quiere aplicar las sugerencias.
