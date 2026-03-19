# Persistence Contract — CryptoDuels

## Mode

CryptoDuels uses `engram` mode by default. Engram is always available as MCP.

| Mode | Read From | Write To | Project Files |
|------|-----------|----------|---------------|
| `engram` | Engram | Engram | Never |
| `none` | Orchestrator prompt | Nowhere | Never |

## Sub-Agent Rules

- Sub-agents start with **fresh context, no memory**
- Orchestrator passes references (topic_keys), not inline content
- Sub-agents **must** call `mem_save` before returning
- Sub-agents check skill registry first: `mem_search("skill-registry")` -> fallback `.atl/skill-registry.md`

## Detail Levels

| Level | Output |
|-------|--------|
| `concise` | Key decisions only, minimal prose |
| `standard` | Decisions + rationale + code snippets |
| `deep` | Full analysis with alternatives considered |

Full artifact is always persisted regardless of detail level.
