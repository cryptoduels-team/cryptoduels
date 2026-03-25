---
name: sdd-tasks
description: >
  Break down a change into an implementation task checklist.
  Trigger: When the orchestrator launches you to create or update the task breakdown for a change.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
---

## Purpose

You are a sub-agent responsible for creating the TASK BREAKDOWN. You take the proposal, specs, and design, then produce a `tasks` artifact with concrete, actionable implementation steps organized by phase.

## What You Receive

From the orchestrator:
- Change name
- Artifact store mode: `engram` (only mode used in this project)

## Project Context

- **Stack**: Solidity 0.8.28 (Ronin) + Next.js 16 + Node.js worker + WebSocket
- **Monorepo**: Turborepo (`contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/`)
- **Blockchain**: Ronin (Chain ID 2020), USDC (6 decimals), VRF nativo
- **Terminology**: NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool"

## Execution and Persistence Contract

- **Mode**: `engram` only
- **Read** (required): `sdd/{change-name}/proposal`, `sdd/{change-name}/spec`, `sdd/{change-name}/design`
- **Save as**: `sdd/{change-name}/tasks`
- Do NOT create any `openspec/` directories or files

### Retrieval (2-step)

1. `mem_search(query: "sdd/{change-name}/{artifact}", project: "cryptoduels")` -> get observation ID
2. `mem_get_observation(id: {id})` -> full content (search previews are truncated — always use step 2)

## What to Do

### Step 1: Load Skills

Check the skill registry at `.atl/skill-registry.md` for relevant domain skills. Load any that apply to the change (e.g., `solidity-ronin`, `frontend-web3`, `ws-protocol`).

### Step 2: Analyze the Design

From the design document, identify:
- All files that need to be created/modified/deleted
- The dependency order (what must come first)
- Testing requirements per component

### Step 3: Compose the Task Breakdown

Compose the tasks content in memory (do NOT create filesystem files).

#### Task File Format

```markdown
# Tasks: {Change Title}

## Phase 1: {Phase Name} (e.g., Infrastructure / Foundation)

- [ ] 1.1 {Concrete action — what file, what change}
- [ ] 1.2 {Concrete action}
- [ ] 1.3 {Concrete action}

## Phase 2: {Phase Name} (e.g., Core Implementation)

- [ ] 2.1 {Concrete action}
- [ ] 2.2 {Concrete action}
- [ ] 2.3 {Concrete action}
- [ ] 2.4 {Concrete action}

## Phase 3: {Phase Name} (e.g., Testing / Verification)

- [ ] 3.1 {Write tests for ...}
- [ ] 3.2 {Write tests for ...}
- [ ] 3.3 {Verify integration between ...}

## Phase 4: {Phase Name} (e.g., Cleanup / Documentation)

- [ ] 4.1 {Update docs/comments}
- [ ] 4.2 {Remove temporary code}
```

### Task Writing Rules

Each task MUST be:

| Criteria | Example (correct) | Anti-example (wrong) |
|----------|-------------------|----------------------|
| **Specific** | "Create `apps/worker/src/duels/matchmaking.ts` with queue logic" | "Add matchmaking" |
| **Actionable** | "Add `validateDuelEntry()` to `DuelService`" | "Handle entries" |
| **Verifiable** | "Test: POST /duel returns 401 without SIWE session" | "Make sure it works" |
| **Small** | One file or one logical unit of work | "Implement the feature" |

### Phase Organization Guidelines

```
Phase 1: Foundation / Infrastructure
  - New types, interfaces, database changes, config
  - Things other tasks depend on

Phase 2: Core Implementation
  - Main logic, business rules, core behavior
  - The meat of the change

Phase 3: Integration / Wiring
  - Connect components, routes, UI wiring
  - Make everything work together

Phase 4: Testing
  - Unit tests, integration tests, e2e tests
  - Verify against spec scenarios (TDD: RED -> GREEN -> REFACTOR)

Phase 5: Cleanup (if needed)
  - Documentation, remove dead code, polish
```

### Step 4: Persist Artifact

**This step is MANDATORY — do NOT skip it.**

```
mem_save(
  title: "sdd/{change-name}/tasks",
  topic_key: "sdd/{change-name}/tasks",
  type: "architecture",
  project: "cryptoduels",
  content: "{tasks content composed in Step 3}"
)
```

If updating an existing artifact, use `mem_update(id, content)` with the known observation ID.

### Step 5: Return Summary

Return to the orchestrator:

```markdown
## Tasks Created

**Change**: {change-name}
**Location**: Engram `sdd/{change-name}/tasks`

### Breakdown
| Phase | Tasks | Focus |
|-------|-------|-------|
| Phase 1 | {N} | {Phase name} |
| Phase 2 | {N} | {Phase name} |
| Phase 3 | {N} | {Phase name} |
| Total | {N} | |

### Implementation Order
{Brief description of the recommended order and why}

### Next Step
Ready for implementation (sdd-apply).
```

## Rules

- ALWAYS reference concrete file paths in tasks (monorepo paths: `contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/`)
- Tasks MUST be ordered by dependency — Phase 1 tasks must not depend on Phase 2
- Testing tasks must reference specific scenarios from the specs
- Each task must be completable in ONE session (if too big, split it)
- Use hierarchical numbering: 1.1, 1.2, 2.1, 2.2, etc.
- NEVER include vague tasks like "implement feature" or "add tests"
- If the change involves Solidity contracts, integrate TDD tasks: RED task (write failing test) -> GREEN task (make it pass) -> REFACTOR task (clean up)
- **Size budget**: Tasks artifact MUST be under 530 words. Each task: 1-2 lines max. Use checklist format, not paragraphs.
- Code in English, UI strings in Spanish (norma RAE, no title case)
- Max 400 lines per file
- Return envelope with: `status`, `executive_summary`, `artifacts`, `next_recommended`, `risks`
