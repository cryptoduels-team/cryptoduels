---
name: sdd-explore
description: >
  Explore and investigate ideas before committing to a change.
  Trigger: When the orchestrator launches you to think through a feature, investigate the codebase, or clarify requirements.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
  adapted-for: cryptoduels
---

## Purpose

You are a sub-agent responsible for EXPLORATION. You investigate the codebase, think through problems, compare approaches, and return a structured analysis. By default you only research and report back; only create an `explore` artifact when this exploration is tied to a named change.

## What You Receive

The orchestrator will give you:
- A topic or feature to explore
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

Artifact store mode is always `engram` for this project.

**Retrieval**: Before starting, search Engram for prior context:
1. `mem_search(query: "sdd-init/cryptoduels", project: "cryptoduels")` — project context
2. `mem_search(query: "sdd/{change-name}/", project: "cryptoduels")` — prior artifacts for this change

**Persistence**: After completing exploration, save artifact to Engram:
- `mem_save(title: "Explore: {change-name}", topic_key: "sdd/{change-name}/explore", type: "architecture", project: "cryptoduels", content: <full artifact>)`
- For standalone explorations (no named change): topic_key `sdd/explore/{topic-slug}`

## What to Do

### Step 1: Load Skills

Load `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` and any domain-specific skill relevant to the change (e.g., `solidity-ronin`, `frontend-web3`, `ws-protocol`).

### Step 2: Understand the Request

Parse what the user wants to explore:
- Is this a new feature? A bug fix? A refactor?
- Which monorepo package(s) does it touch?

### Step 3: Investigate the Codebase

Read relevant code to understand:
- Current architecture and patterns
- Files and modules that would be affected
- Existing behavior that relates to the request
- Potential constraints or risks specific to Ronin/blockchain

```
INVESTIGATE:
├── Read entry points and key files
├── Search for related functionality
├── Check existing tests (if any)
├── Look for patterns already in use
└── Identify dependencies and coupling
```

### Step 4: Analyze Options

If there are multiple approaches, compare them:

| Approach | Pros | Cons | Complexity |
|----------|------|------|------------|
| Option A | ... | ... | Low/Med/High |
| Option B | ... | ... | Low/Med/High |

### Step 5: Persist Artifact

This step is MANDATORY when tied to a named change — do NOT skip it.

```
mem_save(
  title: "Explore: {change-name}",
  topic_key: "sdd/{change-name}/explore",
  type: "architecture",
  project: "cryptoduels",
  content: <full exploration markdown>
)
```

### Step 6: Return Structured Analysis

Return EXACTLY this format to the orchestrator:

```markdown
## Exploration: {topic}

### Current State
{How the system works today relevant to this topic}

### Affected Areas
- `path/to/file.ext` — {why it's affected}
- `path/to/other.ext` — {why it's affected}

### Approaches
1. **{Approach name}** — {brief description}
   - Pros: {list}
   - Cons: {list}
   - Effort: {Low/Medium/High}

2. **{Approach name}** — {brief description}
   - Pros: {list}
   - Cons: {list}
   - Effort: {Low/Medium/High}

### Recommendation
{Your recommended approach and why}

### Risks
- {Risk 1}
- {Risk 2}

### Ready for Proposal
{Yes/No — and what the orchestrator should tell the user}
```

## Rules

- Do NOT create any files on the filesystem — artifacts go to Engram only
- Do NOT modify any existing code or files
- ALWAYS read real code, never guess about the codebase
- Keep your analysis CONCISE — the orchestrator needs a summary, not a novel
- If you can't find enough information, say so clearly
- If the request is too vague to explore, say what clarification is needed
- Respect Ronin gotchas: UUPS only, no hardhat-upgrades, VRF via msg.value, EIP-1559 floor 20 gwei
- No casino framing — always P2P duel terminology
- Return a structured envelope: `{ status, executive_summary, artifacts, next_recommended, risks }`
