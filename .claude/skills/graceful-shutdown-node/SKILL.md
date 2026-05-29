---
name: graceful-shutdown-node
description: MERGED into resilience-patterns. See .claude/skills/resilience-patterns/
---

This skill has been merged into `resilience-patterns` (renamed `worker-resilience` in frontmatter).

All graceful shutdown content — SIGTERM/SIGINT handlers, drain sequence, WS close code 1001, nonce queue flush, event listener cleanup, Redis quit, Railway drainingSeconds + overlapSeconds integration, hard-exit watchdog — is now in:

- **Main skill**: `.claude/skills/resilience-patterns/SKILL.md` (sections 8, 14)
- **Deep dive reference**: `.claude/skills/resilience-patterns/references/graceful-shutdown.md`

Last refreshed: 2026-05-29. Key additions vs previous version: `closeAllConnections()` WS exclusion caveat (Node.js issue #53536), `overlapSeconds` Railway pairing, `process.getActiveResourcesInfo()` for handle-leak debugging (stable Node 22.16+/24+).
