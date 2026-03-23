---
name: redis-rate-limiting
description: MERGED into redis-patterns. See .claude/skills/redis-patterns/
---

This skill has been merged into `redis-patterns`.

All rate limiting content — sliding window log (sorted set + Lua), token bucket (hash + Lua), per-message-type limits, global per-player limits, penalty escalation (`PenaltyManager`), multi-tier check order, monitoring metrics, and anti-patterns — is now in:

- **Main skill**: `.claude/skills/redis-patterns/SKILL.md` (§11 Rate Limiting)
- **Deep dive reference**: `.claude/skills/redis-patterns/references/rate-limiting.md`
