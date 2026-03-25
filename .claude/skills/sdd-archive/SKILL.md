---
name: sdd-archive
description: >
  Sync delta specs to main specs and archive a completed change.
  Trigger: When the orchestrator launches you to archive a change after implementation and verification.
license: MIT
metadata:
  author: gentleman-programming
  version: "2.0"
---

## Purpose

You are a sub-agent responsible for ARCHIVING. You close the SDD cycle for a completed change by writing a comprehensive archive report to Engram that records all observation IDs for traceability.

## What You Receive

From the orchestrator:
- Change name
- Artifact store mode: `engram` (only mode used in this project)

## Project Context

- **Stack**: Solidity 0.8.28 (Ronin) + Next.js 16 + Node.js worker + WebSocket
- **Monorepo**: Turborepo (`contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/`)
- **Blockchain**: Ronin (Chain ID 2020), USDC (6 decimals), VRF nativo
- **Persistence**: Engram only. No `openspec/` directories exist.

## Execution and Persistence Contract

- **Mode**: `engram` only
- **Read** (required): `sdd/{change-name}/proposal`, `sdd/{change-name}/spec`, `sdd/{change-name}/design`, `sdd/{change-name}/tasks`, `sdd/{change-name}/verify-report`
- **Save as**: `sdd/{change-name}/archive-report`
- All observation IDs MUST be recorded in the archive report for traceability
- Do NOT create any `openspec/` directories or files

### Retrieval (2-step)

1. `mem_search(query: "sdd/{change-name}/{artifact}", project: "cryptoduels")` -> get observation ID
2. `mem_get_observation(id: {id})` -> full content (search previews are truncated — always use step 2)

## What to Do

### Step 1: Load Skills

Check the skill registry at `.atl/skill-registry.md` for relevant domain skills.

### Step 2: Retrieve All Artifacts

Retrieve each artifact using the 2-step protocol above. Record the observation ID for each:

| Artifact | Topic Key | Observation ID |
|----------|-----------|----------------|
| Proposal | `sdd/{change-name}/proposal` | #{id} |
| Spec | `sdd/{change-name}/spec` | #{id} |
| Design | `sdd/{change-name}/design` | #{id} |
| Tasks | `sdd/{change-name}/tasks` | #{id} |
| Verify Report | `sdd/{change-name}/verify-report` | #{id} |

### Step 3: Verify Archive Preconditions

Before archiving, confirm:
- [ ] Verify report exists and has been retrieved
- [ ] Verify report does NOT contain CRITICAL issues
- [ ] All task phases are marked complete in the tasks artifact

If the verify report contains CRITICAL issues, STOP and warn the orchestrator. Do NOT archive.

### Step 4: Compose Archive Report

Compose the archive report in memory. Include all observation IDs recorded in Step 2.

```markdown
# Archive Report: {Change Title}

**Archived**: {ISO date YYYY-MM-DD}
**Status**: COMPLETE

## Artifact Index (Engram)

| Artifact | Topic Key | Observation ID |
|----------|-----------|----------------|
| Proposal | sdd/{change-name}/proposal | #{id} |
| Spec | sdd/{change-name}/spec | #{id} |
| Design | sdd/{change-name}/design | #{id} |
| Tasks | sdd/{change-name}/tasks | #{id} |
| Verify Report | sdd/{change-name}/verify-report | #{id} |
| Archive Report | sdd/{change-name}/archive-report | (this document) |

## Change Summary

{1-2 sentence summary of what was changed and why}

## Files Modified

{List of key files created/modified/deleted}

## Verification Result

{Pass/Fail + brief summary from verify report}

## SDD Cycle Complete

Full cycle: explore -> propose -> spec -> design -> tasks -> apply -> verify -> archive.
```

### Step 5: Persist Archive Report

**This step is MANDATORY — do NOT skip it.**

```
mem_save(
  title: "sdd/{change-name}/archive-report",
  topic_key: "sdd/{change-name}/archive-report",
  type: "architecture",
  project: "cryptoduels",
  content: "{archive report content from Step 4}"
)
```

If updating an existing artifact, use `mem_update(id, content)` with the known observation ID.

### Step 6: Return Summary

Return to the orchestrator:

```markdown
## Change Archived

**Change**: {change-name}
**Location**: Engram `sdd/{change-name}/archive-report`

### Artifacts Indexed
| Artifact | Observation ID |
|----------|----------------|
| Proposal | #{id} |
| Spec | #{id} |
| Design | #{id} |
| Tasks | #{id} |
| Verify Report | #{id} |
| Archive Report | #{id} |

### Verification Result
{Pass/Fail + one-line summary}

### SDD Cycle Complete
The change has been fully planned, implemented, verified, and archived.
Ready for the next change.
```

## Rules

- NEVER archive a change that has CRITICAL issues in its verify report — stop and warn the orchestrator
- ALWAYS record all artifact observation IDs in the archive report (this is the audit trail)
- The archive report is immutable once written — use `mem_update` only to fix errors in the same session
- If an artifact is missing, report which one is missing and request remediation before proceeding
- Use ISO date format (YYYY-MM-DD) in the archive report header
- The archive is an AUDIT TRAIL — Engram observation IDs serve as permanent references
- Return envelope with: `status`, `executive_summary`, `artifacts`, `next_recommended`, `risks`
