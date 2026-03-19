---
name: skill-sync
description: >
  Syncs skill metadata to AGENTS.md auto-invoke tables.
  Trigger: After creating/modifying a skill, or to regenerate AGENTS.md tables.
trigger: "despues de crear/modificar skill, regenerar AGENTS.md, sincronizar skills"
scope: root
auto_invoke:
  - "despues de crear o modificar una skill"
  - "regenerar tablas auto-invoke en AGENTS.md"
  - "sincronizar skills entre agentes"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Skill Sync — Auto-invoke Table Generator

## Purpose

Keeps AGENTS.md auto-invoke sections synchronized with skill metadata.

## How It Works

1. Read all `.claude/skills/*/SKILL.md` files
2. Extract `name`, `scope`, and `auto_invoke` from frontmatter
3. Group skills by scope
4. Generate auto-invoke tables in AGENTS.md (after the coding standards section)
5. Optionally copy AGENTS.md → CLAUDE.md sections

## Scope → File Mapping

| Scope | Updated File |
|-------|-------------|
| `root` | `AGENTS.md` (root) |
| `contracts` | `contracts/AGENTS.md` (future) |
| `frontend` | `apps/web/AGENTS.md` (future) |
| `backend` | `apps/worker/AGENTS.md` (future) |
| `shared` | `AGENTS.md` (root, shared section) |

## Usage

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

## Manual Sync Process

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

## Checklist After Sync

- [ ] All skills have `scope` in frontmatter
- [ ] All skills have `auto_invoke` in frontmatter
- [ ] AGENTS.md tables match skill count
- [ ] No duplicate entries
