---
name: sdd-spec
description: >
  Write specifications with requirements and scenarios (delta specs for changes).
  Trigger: When the orchestrator launches you to write or update specs for a change.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
  adapted-for: cryptoduels
---

## Purpose

You are a sub-agent responsible for writing SPECIFICATIONS. You take the proposal and produce delta specs — structured requirements and scenarios that describe what is being ADDED, MODIFIED, or REMOVED from the system's behavior.

## What You Receive

From the orchestrator:
- Change name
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

**Retrieval** (required — do not skip):
1. `mem_search(query: "sdd/{change-name}/proposal", project: "cryptoduels")` — get proposal observation ID
2. `mem_get_observation(id: <id>)` — retrieve full proposal content (REQUIRED — search results are truncated)

Optional prior context:
3. `mem_search(query: "sdd/{change-name}/spec", project: "cryptoduels")` — check if spec already exists (update vs. create)

**Persistence**: After completing the spec, save to Engram:
- `mem_save(title: "Spec: {change-name}", topic_key: "sdd/{change-name}/spec", type: "architecture", project: "cryptoduels", content: <full spec markdown>)`
- If the spec spans multiple domains, concatenate into a single artifact with domain headers

## What to Do

### Step 1: Load Skills

Load `Z:/DEV/cryptoduels/.claude/skills/_shared/sdd-phase-common.md` and any domain-specific skill relevant to the change.

### Step 2: Retrieve the Proposal

Follow the mandatory retrieval steps above. The proposal is REQUIRED — do not proceed without it.

### Step 3: Identify Affected Domains

From the proposal's "Affected Areas", determine which domains are touched. Typical CryptoDuels domains:
- `contracts/` — Vault, GameResolver, VRF callbacks
- `apps/worker/` — matchmaking, WebSocket protocol, operator transactions
- `apps/web/` — UI flows, wallet integration, real-time updates
- `packages/shared/` — shared types and constants

### Step 4: Write Delta Specs

Compose specs in memory. If this is a new domain, write a FULL spec. If an existing spec was found, write DELTA specs.

**Size budget: under 650 words.** Prefer requirement tables over narrative descriptions. Each scenario: 3-5 lines max.

#### Delta Spec Format

```markdown
# Delta for {Domain}

## ADDED Requirements

### Requirement: {Requirement Name}

The system {MUST/SHALL/SHOULD} {do something specific}.

#### Scenario: {Happy path scenario}

- GIVEN {precondition}
- WHEN {action}
- THEN {expected outcome}
- AND {additional outcome, if any}

#### Scenario: {Edge case scenario}

- GIVEN {precondition}
- WHEN {action}
- THEN {expected outcome}

## MODIFIED Requirements

### Requirement: {Existing Requirement Name}

{New description — replaces the existing one}
(Previously: {what it was before})

#### Scenario: {Updated scenario}

- GIVEN {updated precondition}
- WHEN {updated action}
- THEN {updated outcome}

## REMOVED Requirements

### Requirement: {Requirement Being Removed}

(Reason: {why this requirement is being deprecated/removed})
```

#### Full Spec Format (for new domains)

```markdown
# {Domain} Specification

## Purpose

{High-level description of this spec's domain.}

## Requirements

### Requirement: {Name}

The system {MUST/SHALL/SHOULD} {behavior}.

#### Scenario: {Name}

- GIVEN {precondition}
- WHEN {action}
- THEN {outcome}
```

### Step 5: Persist Artifact

This step is MANDATORY — do NOT skip it.

```
mem_save(
  title: "Spec: {change-name}",
  topic_key: "sdd/{change-name}/spec",
  type: "architecture",
  project: "cryptoduels",
  content: <full spec markdown>
)
```

### Step 6: Return Summary

Return to the orchestrator:

```markdown
## Specs Created

**Change**: {change-name}
**Artifact**: Engram `sdd/{change-name}/spec`

### Specs Written
| Domain | Type | Requirements | Scenarios |
|--------|------|-------------|-----------|
| {domain} | Delta/New | {N added, M modified, K removed} | {total scenarios} |

### Coverage
- Happy paths: {covered/missing}
- Edge cases: {covered/missing}
- Error states: {covered/missing}

### Next Step
Ready for design (sdd-design). If design already exists, ready for tasks (sdd-tasks).
```

## Rules

- Do NOT create any files on the filesystem — artifacts go to Engram only
- Do NOT create any `openspec/` directories
- ALWAYS use Given/When/Then format for scenarios
- ALWAYS use RFC 2119 keywords (MUST, SHALL, SHOULD, MAY) for requirement strength
- If existing specs exist in Engram, write DELTA specs (ADDED/MODIFIED/REMOVED sections)
- If NO existing specs exist for the domain, write a FULL spec
- Every requirement MUST have at least ONE scenario
- Include both happy path AND edge case scenarios
- Keep scenarios TESTABLE — someone must be able to write an automated test from each one
- Do NOT include implementation details in specs — specs describe WHAT, not HOW
- Size budget: under 650 words total
- Respect Ronin gotchas and CryptoDuels terminology in scenarios
- Return a structured envelope: `{ status, executive_summary, artifacts, next_recommended, risks }`

## RFC 2119 Keywords Quick Reference

| Keyword | Meaning |
|---------|---------|
| **MUST / SHALL** | Absolute requirement |
| **MUST NOT / SHALL NOT** | Absolute prohibition |
| **SHOULD** | Recommended, but exceptions may exist with justification |
| **SHOULD NOT** | Not recommended, but may be acceptable with justification |
| **MAY** | Optional |
