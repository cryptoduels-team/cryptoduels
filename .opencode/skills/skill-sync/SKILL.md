---
name: skill-sync
description: >-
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

## Part 1: AGENTS.md Sync

### Purpose

Keeps AGENTS.md auto-invoke sections synchronized with skill metadata.

### How It Works

1. Read all `.opencode/skills/*/SKILL.md` files
2. Extract `name`, `scope`, and `auto_invoke` from frontmatter
3. Group skills by scope
4. Generate auto-invoke tables wrapped in `<!-- skill-sync:begin -->` / `<!-- skill-sync:end -->` sentinels
5. The "Zonas" section is STATIC content outside the sentinels — never touched by the script

### Scope → File Mapping

| Scope | Updated File |
|-------|-------------|
| `root` | `AGENTS.md` (root) |
| `contracts` | `contracts/AGENTS.md` |
| `frontend` | `apps/web/AGENTS.md` |
| `backend` | `apps/worker/AGENTS.md` |
| `shared` | `AGENTS.md` (root, shared section) |
| `web3` | `AGENTS.md` (root, other/web3 section) |
| `design` | `AGENTS.md` (root, other/design section) |

**Note:** The sync script currently only updates the ROOT `AGENTS.md`. The nested AGENTS.md files (`contracts/AGENTS.md`, `apps/web/AGENTS.md`, `apps/worker/AGENTS.md`, `packages/shared/AGENTS.md`) are managed manually.

### Usage

Run the sync script:

```bash
# Full sync
node .opencode/skills/skill-sync/assets/sync.mjs

# Preview changes without writing
node .opencode/skills/skill-sync/assets/sync.mjs --dry-run

# Sync specific scope only
node .opencode/skills/skill-sync/assets/sync.mjs --scope contracts

# CI mode: exit 0 if in sync, 1 if not
node .opencode/skills/skill-sync/assets/sync.mjs --check
```

Or ask the agent: "sincroniza las skills" / "regenera AGENTS.md"

### Manual Sync Process

If the script is not available, the agent should:

1. `Glob: .opencode/skills/*/SKILL.md` to find all skills
2. For each, read the first 15 lines to extract frontmatter
3. Group by `scope` field
4. Generate tables with format:
   ```
   | Accion | Skill | Trigger |
   |--------|-------|---------|
   | {auto_invoke[0]} | `{name}` | {trigger keywords} |
   ```
5. Replace the content between `<!-- skill-sync:begin -->` and `<!-- skill-sync:end -->` in AGENTS.md

### Exclusion Rules

- **MERGED skills**: Exclude skills whose SKILL.md contains "MERGED into" (case-insensitive) in the first 5 lines
- **auto_invoke: false**: Exclude skills with `auto_invoke: false` in frontmatter (e.g., `ship`)
- **Missing metadata**: Skip skills without `name` or `scope`

### Checklist After Sync

- [ ] All skills have `scope` in frontmatter
- [ ] All skills have `auto_invoke` in frontmatter
- [ ] AGENTS.md tables match skill count
- [ ] No duplicate entries
- [ ] "Zonas" section is preserved (static content)

---

## Part 2: update-skills Group Audit

### Purpose

Detects orphaned skills (not in any group) and phantom skills (in groups but not on disk) to keep the group index up to date.

### When to Run

Always run this audit AFTER completing Part 1 (AGENTS.md sync).

### How It Works

1. **Read groups.yaml**: `.opencode/skills/update-skills/groups.yaml`
   - If not found → show warning: "groups.yaml not found. Run `/update-skills --list` to verify." and skip this part.

2. **Get skills on disk**: `Glob: .opencode/skills/*/SKILL.md`
   - Extract skill name from the path (parent directory)
   - **Exclude meta-skills**: `skill-creator`, `skill-sync`, `update-skills`, `learn`, `enforce-skills`, `output-skill`, `sprint-journal`
   - **Exclude third-party skills**: directories under `vendor/` or `_shared/`
   - **Exclude MERGED skills**: skills whose SKILL.md contains "MERGED into" (case-insensitive) in the first 5 lines
   - **Exclude auto_invoke: false**: skills with `auto_invoke: false` in frontmatter
   - **Exclude project-scope**: skills with `scope: project` (internal project management tools like grilling, domain-modeling, grill-with-docs)

3. **Get skills in groups**: Parse groups.yaml and collect ALL skills from all groups (a skill can be in multiple groups — this is valid).

4. **Compare**:
   - **Orphaned**: skills on disk that do NOT appear in any group
   - **Phantom**: skills in groups that do NOT exist on disk

5. **Suggest groups for orphaned skills** using heuristics:
   - Use the `scope` field from frontmatter as the primary hint
   - Name contains "test", "testing", "fuzz", "vitest" → `testing`
   - Name contains "security", "audit", "vulnerability" → `security`
   - Name contains "deploy", "railway", "vercel", "sentry", "monitor" → `devops`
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
| next-upgrade | frontend | name contains "next" |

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

---

## Dual-Harness Support (Claude Code)

### Purpose

`.opencode/skills/` es fuente de verdad. `.claude/skills/` se genera automáticamente via conversion determinista.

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
