---
name: skill-sync
description: >-
  Audits the update-skills group index for orphaned and phantom skills.
  Trigger: After creating/modifying a skill, or to audit the skill groups.
trigger: "despues de crear/modificar skill, auditar grupos de skills, skills huerfanas, grupos fantasma"
scope: root
auto_invoke:
  - "despues de crear o modificar una skill"
  - "auditar grupos de update-skills"
  - "detectar skills huerfanas o entradas fantasma"
allowed-tools: Read, Glob, Grep, Bash
---

# Skill Sync — Group Auditor

> **Este skill ya NO escribe `AGENTS.md`.** El archivo raíz es curado a mano (decisión
> 2026-10-27, `odd/tasks/agents-md-consolidation.md`). Las tablas de auto-invoke se
> retiraron porque Pi ya inyecta nombre, descripción y ruta de cada skill en el system
> prompt (`docs/skills.md`), y el índice para delegadores vive en `.atl/skill-registry.md`.
> Si alguien te pide "sincronizar AGENTS.md", la respuesta es: no existe tal paso.

## Part: update-skills Group Audit

### Purpose

Detects orphaned skills (not in any group) and phantom skills (in groups but not on disk) to keep the group index up to date.

> **BOM guard**: 11 `SKILL.md` files arrived with a UTF-8 BOM and were silently skipped by
> frontmatter parsers that lacked a guard. Keep any BOM strip when you touch a parser.

### When to Run

After creating, renaming or removing a skill, and at the end of any `update-skills` run.

### How It Works

1. **Read groups.yaml**: `.pi/skills/update-skills/groups.yaml`
   - If not found → show warning: "groups.yaml not found. Run `/update-skills --list` to verify." and stop.

2. **Get skills on disk**: `Glob: .pi/skills/*/SKILL.md`
   - Extract skill name from the path (parent directory)
   - **Exclude meta-skills**: `skill-creator`, `skill-sync`, `update-skills`, `learn`, `enforce-skills`, `output-skill`, `sprint-journal`
   - **Exclude third-party skills**: directories under `vendor/` or `_shared/`
   - **Exclude MERGED skills**: skills whose SKILL.md contains "MERGED into" (case-insensitive) in the first 5 lines
   - **Exclude `auto_invoke: false`**: skills with that flag in frontmatter
   - **Exclude project-scope**: skills with `scope: project` (internal project management tools)

3. **Get skills in groups**: Parse groups.yaml and collect ALL skills from all groups (a skill can be in multiple groups — this is valid).

4. **Compare**:
   - **Orphaned**: skills on disk that do NOT appear in any group **and are not pipeline/procedure skills** (exclusion below)
   - **Phantom**: skills in groups that do NOT exist on disk

   **Exclusion — pipeline/procedure skills**: skills that describe *how to work* rather than knowledge about the stack are deliberately in no group. Never report them as orphaned and never suggest a group for them. The canonical rule and the full list live in the header of `.pi/skills/update-skills/groups.yaml` — read them there, never duplicate the list in tooling or docs.

5. **Suggest groups for orphaned knowledge skills** (never for the pipeline/procedure skills above) using heuristics:
   - Use the `scope` field from frontmatter as the primary hint
   - Name contains "test", "testing", "fuzz", "vitest" → `testing`
   - Name contains "security", "audit", "vulnerability" → `security`
   - Name contains "deploy", "railway", "vercel", "error-tracking", "monitor" → `devops`
   - Name contains "solidity", "contract", "uups", "proxy" → `blockchain`
   - Name contains "ws", "websocket", "redis", "match", "operator" → `backend`
   - Name contains "react", "next", "tailwind", "shadcn", "css", "pwa" → `frontend`
   - Name contains "wallet", "usdc", "siwe", "web3", "ronin" → `web3`
   - Name contains "game", "chess", "animation", "duel" → `games`
   - Name contains "gsap", "scroll", "landing", "design", "seo", "a11y" → `design`
   - Default → `patterns`
   - Also read `description` from frontmatter to refine the suggestion

6. **Report to user**:

```
## Group Audit

### Orphaned skills (no group assigned)
| Skill | Suggested Group | Reason |
|-------|----------------|--------|
| zod-4 | patterns | name contains "validation" |

### Phantom skills (in group but don't exist)
| Skill | Group | Action |
|-------|-------|--------|
| old-skill-removed | testing | Remove from groups.yaml |

### Summary
- Skills on disk: 120
- Skills in groups: 92 (unique, no duplicates across groups)
- Orphaned: 28
- Phantom: 0
```

7. **NEVER modify groups.yaml automatically**. Only report and suggest.
   The user decides whether to apply suggestions.

### Después de aplicar cambios en skills

- `pnpm run validate:skills` — frontmatter, `rules.yaml` y `groups.yaml`.
- `pnpm run test:skills` — tests de la capa.
- `.atl/skill-registry.md` se regenera solo al arrancar Pi; en caliente, `/skill-registry:refresh`.
- `AGENTS.md` **no** se toca en este flujo.