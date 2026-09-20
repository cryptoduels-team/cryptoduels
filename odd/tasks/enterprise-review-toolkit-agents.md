# Feature: enterprise-review toolkit agents (v3.0)

## Goal
Decouple enterprise-review R0-R3 from the gentle-ai native review facade by
introducing 6 personal review subagents (adapted from ParkerM2/pr-review-toolkit)
pinned to nan/qwen3.6, and rewriting enterprise-review SKILL.md to orchestrate
those agents instead of the native facade. Native review stays owned by the
gentle-pi runtime (v3.3.0+ contract); judgment-day remains a standalone skill
for critical paths.

## Context
- Source of agent roles: ParkerM2/pr-review-toolkit (Claude Code plugin) —
  agents fetched to /tmp/pr-review-toolkit.
- enterprise-review v2.6.0 currently embeds the P1-P4 native facade protocol
  (START / capture-result / GENTLE_AI_REVIEW_BINDING) which now duplicates the
  runtime-owned lifecycle in gentle-pi 3.3.0+.
- Pi agent format: frontmatter (name, description, model, thinking, tools) in
  ~/.pi/agent/agents/*.md. Existing SDD agents use `model: nan/qwen3.6`.

## Tasks
- [ ] T1: Create 6 agent definitions in C:/Users/chris/.pi/agent/agents/:
      silent-failure-hunter, code-reviewer, code-simplifier, pr-test-analyzer,
      type-design-analyzer, comment-analyzer. All read-only
      (tools: read/grep/find, bash for gh read-only in comment-analyzer),
      model nan/qwen3.6, thinking high, English bodies, output contract with
      severity + evidence + file:line.
- [ ] T2: Rewrite .pi/skills/enterprise-review/SKILL.md to v3.0:
      R0 unchanged (mechanical gates); R1 = thorough team (6 agents parallel);
      R2 = standard team (4) on incremental diff + fixes; R3 = standard team +
      senior gate. Remove P1-P4 native facade protocol; note that native review
      is runtime-owned (gentle-pi returns the exact command when due).
- [ ] T3: skill-sync → regenerate AGENTS.md trigger table.
- [ ] T4: Verify agents load (subagent_list_agents) and skill version bump.

## Evidence
(commit hashes recorded per task on completion)
