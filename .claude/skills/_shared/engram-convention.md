# Engram Artifact Convention — CryptoDuels

## Naming Rules

All SDD artifacts saved to Engram follow deterministic naming:

- **title**: `sdd/{change-name}/{artifact-type}`
- **topic_key**: `sdd/{change-name}/{artifact-type}`
- **type**: `architecture`
- **project**: `cryptoduels`
- **scope**: `project`

## Artifact Types

| Type | Producer | Purpose |
|------|----------|---------|
| `explore` | sdd-explore | Exploration analysis |
| `proposal` | sdd-propose | Change proposal |
| `spec` | sdd-spec | Delta specifications |
| `design` | sdd-design | Technical design |
| `tasks` | sdd-tasks | Task breakdown |
| `apply-progress` | sdd-apply | Implementation progress per batch |
| `verify-report` | sdd-verify | Verification report |
| `archive-report` | sdd-archive | Archive closure |
| `state` | orchestrator | DAG state for compaction recovery |

Exception: `sdd-init` uses `sdd-init/cryptoduels` as topic_key.

## Recovery Protocol (2 Steps)

1. `mem_search(query: "sdd/{change-name}/{artifact-type}", project: "cryptoduels")` -> get observation ID
2. `mem_get_observation(id: {observation-id})` -> get full content

Always use `mem_get_observation` for full content — search previews are truncated (300 chars).

## Writing Artifacts

- **New**: `mem_save(title, topic_key, type: "architecture", project: "cryptoduels", content)`
- **Update**: `mem_update(id, content)` when observation ID is known
- Same `topic_key` -> Engram deduplicates (upsert)

## State Artifact

Orchestrator saves DAG state after each phase for recovery:
```
change: {change-name}
phase: {last-phase}
artifacts:
  proposal: true/false
  specs: true/false
  design: true/false
tasks_progress:
  completed: []
  pending: []
```
