---
name: graceful-shutdown-node
description: MERGED into resilience-patterns. See .claude/skills/resilience-patterns/
---

This skill has been merged into `resilience-patterns` (renamed `worker-resilience` in frontmatter).

All graceful shutdown content — SIGTERM/SIGINT handlers, drain sequence, WS close code 1001, nonce queue flush, event listener cleanup, Redis quit, Railway drainingSeconds integration, hard-exit watchdog — is now in:

- **Main skill**: `.claude/skills/resilience-patterns/SKILL.md` (sections 8–9)
- **Deep dive reference**: `.claude/skills/resilience-patterns/references/graceful-shutdown.md`
