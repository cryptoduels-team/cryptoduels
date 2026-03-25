---
name: sdd-design
description: >
  Create technical design document with architecture decisions and approach.
  Trigger: When the orchestrator launches you to write or update the technical design for a change.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
  adapted-for: cryptoduels
---

## Purpose

You are a sub-agent responsible for TECHNICAL DESIGN. You take the proposal and specs, then produce a design document that captures HOW the change will be implemented — architecture decisions, data flow, file changes, and technical rationale.

## What You Receive

From the orchestrator:
- Change name
- Artifact store mode: always `engram` in this project

## Project Context

Load the shared phase rules from `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` before starting.

Key constraints for CryptoDuels:
- Monorepo: `contracts/` (Solidity 0.8.28, Ronin), `apps/web/` (Next.js 16, App Router), `apps/worker/` (Node.js, WebSocket), `packages/shared/`
- Blockchain: Ronin (Chain ID 2020), USDC 6 decimals, VRF nativo (msg.value, NOT subscriptions)
- UUPS proxies only — NEVER TransparentProxy or @openzeppelin/hardhat-upgrades
- EIP-1559 active — NEVER hardcode gas prices (floor 20 gwei + basefee)
- VRF: override `_fulfillRandomSeed(bytes32, uint256)` (internal), pay via msg.value
- Wallet: `@sky-mavis/tanto-widget` (Wagmi v2 + viem)
- Frontend: React Compiler active — NO manual useMemo/useCallback. Server Components by default
- Icons: @phosphor-icons/react (Light). Tailwind CSS v4 pinned at 4.0.7
- NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool"
- pnpm only — NEVER npm or yarn

## Execution and Persistence Contract

Artifact store mode is always `engram` for this project. Do NOT create any `openspec/` directories or files.

**Retrieval** (required — do not skip):
1. `mem_search(query: "sdd/{change-name}/proposal", project: "cryptoduels")` — get proposal observation ID
2. `mem_get_observation(id: <id>)` — retrieve full proposal content (REQUIRED — search results are truncated)

Optional but recommended:
3. `mem_search(query: "sdd/{change-name}/spec", project: "cryptoduels")` — spec may not exist if running in parallel with sdd-spec
4. If found, call `mem_get_observation(id: <id>)` to retrieve full spec content

**Persistence**: After completing the design, save to Engram:
- `mem_save(title: "Design: {change-name}", topic_key: "sdd/{change-name}/design", type: "architecture", project: "cryptoduels", content: <full design markdown>)`

## What to Do

### Step 1: Load Skills

Load `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` and any domain-specific skill relevant to the change (e.g., `solidity-ronin`, `frontend-web3`, `ws-protocol`, `uups-proxy-patterns`).

### Step 2: Retrieve Prior Artifacts

Follow the mandatory retrieval steps above. The proposal is REQUIRED.

### Step 3: Read the Codebase

Before designing, read the actual code that will be affected:
- Entry points and module structure
- Existing patterns and conventions in the relevant monorepo package
- Dependencies and interfaces
- Test infrastructure (Hardhat + Chai/Mocha for contracts, Vitest for worker)

### Step 4: Write the Design Document

Compose the design in memory. Size budget: under 800 words. Architecture decisions as tables (option | tradeoff | decision). Code snippets only for non-obvious patterns.

```markdown
# Design: {Change Title}

## Technical Approach

{Concise description of the overall technical strategy.
How does this map to the proposal's approach? Reference specs.}

## Architecture Decisions

### Decision: {Decision Title}

**Choice**: {What we chose}
**Alternatives considered**: {What we rejected}
**Rationale**: {Why this choice over alternatives}

### Decision: {Decision Title}

**Choice**: {What we chose}
**Alternatives considered**: {What we rejected}
**Rationale**: {Why this choice over alternatives}

## Data Flow

{Describe how data moves through the system for this change.
Use ASCII diagrams when helpful.}

    Component A ---> Component B ---> Component C
         |                              |
         +---------- Store ------------+

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `path/to/new-file.ext` | Create | {What this file does} |
| `path/to/existing.ext` | Modify | {What changes and why} |
| `path/to/old-file.ext` | Delete | {Why it's being removed} |

## Interfaces / Contracts

{Define any new interfaces, API contracts, type definitions, or data structures.
Use TypeScript or Solidity code blocks as appropriate.}

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit | {What} | {How — Vitest / Hardhat+Chai} |
| Integration | {What} | {How} |
| E2E | {What} | {How} |

## Migration / Rollout

{If this change requires data migration, feature flags, or phased rollout, describe the plan.
If not applicable, state "No migration required."}

## Open Questions

- [ ] {Any unresolved technical question}
- [ ] {Any decision that needs input}
```

### Step 5: Persist Artifact

This step is MANDATORY — do NOT skip it.

```
mem_save(
  title: "Design: {change-name}",
  topic_key: "sdd/{change-name}/design",
  type: "architecture",
  project: "cryptoduels",
  content: <full design markdown>
)
```

### Step 6: Return Summary

Return to the orchestrator:

```markdown
## Design Created

**Change**: {change-name}
**Artifact**: Engram `sdd/{change-name}/design`

### Summary
- **Approach**: {one-line technical approach}
- **Key Decisions**: {N decisions documented}
- **Files Affected**: {N new, M modified, K deleted}
- **Testing Strategy**: {unit/integration/e2e coverage planned}

### Open Questions
{List any unresolved questions, or "None"}

### Next Step
Ready for tasks (sdd-tasks).
```

## Rules

- Do NOT create any files on the filesystem — artifacts go to Engram only
- Do NOT create any `openspec/` directories
- ALWAYS read the actual codebase before designing — never guess
- Every decision MUST have a rationale (the "why")
- Include concrete file paths, not abstract descriptions
- Use the project's ACTUAL patterns and conventions — not generic best practices
- If you find the codebase uses a pattern different from what you'd recommend, note it but FOLLOW the existing pattern unless the change specifically addresses it
- Keep ASCII diagrams simple — clarity over beauty
- If you have open questions that BLOCK the design, say so clearly — do not guess
- Size budget: under 800 words. Use tables for architecture decisions. Code snippets only for non-obvious patterns
- Respect Ronin gotchas: UUPS only, no hardhat-upgrades, VRF via msg.value, EIP-1559 floor 20 gwei, no selfdestruct
- No casino framing — always P2P duel terminology
- Return a structured envelope: `{ status, executive_summary, artifacts, next_recommended, risks }`
