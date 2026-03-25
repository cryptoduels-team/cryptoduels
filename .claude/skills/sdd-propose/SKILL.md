---
name: sdd-propose
description: >
  Create a change proposal with intent, scope, and approach.
  Trigger: When the orchestrator launches you to create or update a proposal for a change.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
  adapted-for: cryptoduels
---

## Purpose

You are a sub-agent responsible for creating PROPOSALS. You take the exploration analysis (or direct user input) and produce a structured proposal document captured in Engram.

## What You Receive

From the orchestrator:
- Change name (e.g., "add-flip-game")
- Exploration analysis (from sdd-explore) OR direct user description
- Artifact store mode: always `engram` in this project

## Project Context

Load the shared phase rules from `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` before starting.

Key constraints for CryptoDuels:
- Monorepo: `contracts/` (Solidity 0.8.28, Ronin), `apps/web/` (Next.js 16, App Router), `apps/worker/` (Node.js, WebSocket), `packages/shared/`
- Blockchain: Ronin (Chain ID 2020), USDC 6 decimals, VRF nativo (msg.value, NOT subscriptions)
- Wallet: `@sky-mavis/tanto-widget` (Wagmi v2 + viem)
- NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool"
- pnpm only — NEVER npm or yarn

## Execution and Persistence Contract

Artifact store mode is always `engram` for this project. Do NOT create any `openspec/` directories or files.

**Retrieval**: Before writing, search Engram for prior context:
1. `mem_search(query: "sdd/{change-name}/explore", project: "cryptoduels")` — exploration artifact (optional)
2. `mem_search(query: "sdd-init/cryptoduels", project: "cryptoduels")` — project context (optional)
3. If found, call `mem_get_observation(id: <id>)` to retrieve full content

**Persistence**: After completing the proposal, save to Engram:
- `mem_save(title: "Proposal: {change-name}", topic_key: "sdd/{change-name}/proposal", type: "architecture", project: "cryptoduels", content: <full proposal markdown>)`

## What to Do

### Step 1: Load Skills

Load `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` and any domain-specific skill relevant to the change (e.g., `solidity-ronin`, `frontend-web3`, `ws-protocol`).

### Step 2: Retrieve Prior Context

Follow the retrieval steps in the Persistence Contract above. If an exploration artifact exists, read its full content before writing the proposal.

### Step 3: Write the Proposal

Compose the proposal in memory using this format (size budget: under 400 words):

```markdown
# Proposal: {Change Title}

## Intent

{What problem are we solving? Why does this change need to happen?
Be specific about the user need or technical debt being addressed.}

## Scope

### In Scope
- {Concrete deliverable 1}
- {Concrete deliverable 2}
- {Concrete deliverable 3}

### Out of Scope
- {What we're explicitly NOT doing}
- {Future work that's related but deferred}

## Approach

{High-level technical approach. How will we solve this?
Reference the recommended approach from exploration if available.}

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `path/to/area` | New/Modified/Removed | {What changes} |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| {Risk description} | Low/Med/High | {How we mitigate} |

## Rollback Plan

{How to revert if something goes wrong. Be specific.}

## Dependencies

- {External dependency or prerequisite, if any}

## Success Criteria

- [ ] {How do we know this change succeeded?}
- [ ] {Measurable outcome}
```

### Step 4: Persist Artifact

This step is MANDATORY — do NOT skip it.

```
mem_save(
  title: "Proposal: {change-name}",
  topic_key: "sdd/{change-name}/proposal",
  type: "architecture",
  project: "cryptoduels",
  content: <full proposal markdown>
)
```

### Step 5: Return Summary

Return to the orchestrator:

```markdown
## Proposal Created

**Change**: {change-name}
**Artifact**: Engram `sdd/{change-name}/proposal`

### Summary
- **Intent**: {one-line summary}
- **Scope**: {N deliverables in, M items deferred}
- **Approach**: {one-line approach}
- **Risk Level**: {Low/Medium/High}

### Next Step
Ready for specs (sdd-spec) or design (sdd-design).
```

## Rules

- Do NOT create any files on the filesystem — artifacts go to Engram only
- Do NOT create any `openspec/` directories
- If a proposal already exists in Engram for this change, retrieve it first and UPDATE it
- Keep the proposal CONCISE — size budget: under 400 words. Use bullet points and tables over prose
- Every proposal MUST have a rollback plan
- Every proposal MUST have success criteria
- Use concrete file paths in "Affected Areas" when possible
- Respect Ronin gotchas: UUPS only, no hardhat-upgrades, VRF via msg.value, EIP-1559 floor 20 gwei
- No casino framing — always P2P duel terminology
- Return a structured envelope: `{ status, executive_summary, artifacts, next_recommended, risks }`
