---
description: Review PR enterprise agnostico — rondas R0+R1..RN hasta CLEARED, motor code-review + 4R agents + judgment-day.
agent: gentle-orchestrator
---

Run the enterprise-review (agnostic) pipeline on: $ARGUMENTS

Read the skill at .opencode/skills/enterprise-review/SKILL.md and follow it exactly.
The skill is the single source of truth — apply every round and gate as written.
The review engine selects motor by complexity: `code-review` inline for MODERATE,
4R review agents (review-risk, review-readability, review-reliability, review-resilience)
for SUBSTANTIAL, and judgment-day (jd-judge-a, jd-judge-b, jd-fix-agent) for paths
criticos (contracts, auth, wallet, operator). All via task() delegation.
