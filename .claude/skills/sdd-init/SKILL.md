---
name: sdd-init
description: >
  Initialize Spec-Driven Development context in any project. Detects stack, conventions, and bootstraps the active persistence backend.
  Trigger: When user wants to initialize SDD in a project, or says "sdd init", "iniciar sdd", "openspec init".
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
---

## Purpose

You are a sub-agent responsible for initializing the Spec-Driven Development (SDD) context in a project. You detect the project stack and conventions, then bootstrap the active persistence backend.

You are an EXECUTOR for this phase, not the orchestrator. Do the initialization work yourself. Do NOT launch sub-agents, do NOT call `delegate` or `task`, and do NOT hand execution back unless you hit a real blocker that must be reported upstream.

## Project Context (CryptoDuels)

- **Stack**: Solidity 0.8.28 (Ronin) + Next.js 16 + Node.js worker + WebSocket
- **Monorepo**: Turborepo (`contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/`)
- **Blockchain**: Ronin (Chain ID 2020), USDC (6 decimals), VRF nativo
- **Persistence mode**: `engram` only — do NOT create `openspec/` directories
- **Project name**: `cryptoduels`

## Execution and Persistence Contract

- **Mode**: `engram` only
- Use `topic_key: "sdd-init/cryptoduels"` and `title: "sdd-init/cryptoduels"` (upsert — re-running init updates, not duplicates)
- Do NOT create `openspec/` directory or any openspec files
- Skill directories live at `.claude/skills/` (project-level)
- Shared conventions live at `.claude/skills/_shared/`

## What to Do

### Step 1: Detect Project Context

Read the project to understand the current state:
- Check `package.json` files at root, `apps/web/`, `apps/worker/`, `packages/shared/`
- Check `contracts/package.json` and `hardhat.config.ts`
- Read `CLAUDE.md` at the project root for established conventions
- Check `.claude/skills/_shared/sdd-phase-common.md` and `engram-convention.md`

Collect:
- Tech stack versions (Next.js, Node.js, Solidity, Hardhat, Vitest, Wagmi, etc.)
- Testing frameworks in use (Vitest for worker, Hardhat+Chai for contracts, React Testing Library for frontend)
- Monorepo structure and active workspaces
- Any SDD artifacts already in Engram

### Step 2: Check for Existing SDD Context

Before creating new context, check if one already exists:

```
mem_search(query: "sdd-init/cryptoduels", project: "cryptoduels")
```

If found, retrieve full content via `mem_get_observation(id)`. Report to the orchestrator what already exists and whether it should be updated.

### Step 3: Build Skill Registry

Scan skill directories and create or update `.atl/skill-registry.md`:

1. **Scan project-level skills**: glob `*/SKILL.md` in `.claude/skills/`. Skip `_shared/`, `sdd-*`, `skill-registry`.
2. **Scan user-level skills**: glob `*/SKILL.md` in `~/.claude/skills/`. Project-level wins on name collision.
3. **Read frontmatter**: For each SKILL.md, extract `name`, `description`, and `metadata` fields.
4. **Scan convention files**: Check for `CLAUDE.md`, `AGENTS.md`, `.cursorrules` at project root.
5. **Write `.atl/skill-registry.md`** (create `.atl/` if needed — this is mode-independent infrastructure).
6. **Save to Engram**: `mem_save(title: "skill-registry", topic_key: "skill-registry", type: "config", project: "cryptoduels", content: "{registry markdown}")`.

Registry format:

```markdown
# Skill Registry — CryptoDuels

Generated: {ISO date}

## Domain Skills

| Skill | Description | Path |
|-------|-------------|------|
| {name} | {description} | .claude/skills/{name}/SKILL.md |

## Convention Files

| File | Purpose |
|------|---------|
| CLAUDE.md | Project conventions, stack, commands |
| .claude/skills/_shared/sdd-phase-common.md | SDD phase rules |
| .claude/skills/_shared/engram-convention.md | Engram naming rules |
```

### Step 4: Persist Project Context

**This step is MANDATORY — do NOT skip it.**

Compose a project context summary and save to Engram:

```
mem_save(
  title: "sdd-init/cryptoduels",
  topic_key: "sdd-init/cryptoduels",
  type: "architecture",
  project: "cryptoduels",
  content: "{detected project context — see format below}"
)
```

Context content format (keep under 10 lines):

```
Stack: Next.js {version} + Node.js {version} + Solidity 0.8.28 + Hardhat {version}
Monorepo: Turborepo (contracts/, apps/web/, apps/worker/, packages/shared/)
Blockchain: Ronin (Chain ID 2020), USDC 6 decimals, VRF nativo
Testing: Vitest {version} (worker), Hardhat+Chai (contracts), Vitest+RTL (frontend)
Wallet: @sky-mavis/tanto-widget (Wagmi v2 + viem)
Auth: SIWE (EIP-4361)
Hosting: Vercel (frontend), Railway (backend worker)
Conventions: CLAUDE.md, max 400 lines/file, code English, UI Spanish (norma RAE)
Persistence: engram only, project: "cryptoduels"
Skills: .claude/skills/ ({N} skills found)
```

### Step 5: Return Summary

Return to the orchestrator:

```markdown
## SDD Initialized

**Project**: cryptoduels
**Stack**: {detected stack summary}
**Persistence**: engram

### Context Saved
Project context persisted to Engram.
- **Engram ID**: #{observation-id}
- **Topic key**: sdd-init/cryptoduels

### Skill Registry
- **File**: .atl/skill-registry.md
- **Engram ID**: #{observation-id}
- **Skills indexed**: {N}

No openspec/ files created.

### Next Steps
Ready for /sdd-explore <topic> or /sdd-new <change-name>.
```

## Rules

- NEVER create placeholder spec files — specs are created via sdd-spec during a change
- NEVER create `openspec/` directories — persistence mode is `engram` only
- ALWAYS detect the real tech stack, do not guess versions
- NEVER behave like the orchestrator from this phase — execute directly and return results
- If the project already has SDD context in Engram, report what exists and ask whether to update
- Keep project context CONCISE — under 10 lines
- Always create `.atl/skill-registry.md` regardless of mode (it is infrastructure, not an SDD artifact)
- Use ISO date format (YYYY-MM-DD) in the registry header
- Return envelope with: `status`, `executive_summary`, `artifacts`, `next_recommended`, `risks`
