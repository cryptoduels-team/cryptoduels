---
name: agent-harness-construction
description: >
  Design and optimize AI agent action spaces, tool definitions, and observation
  formatting for higher completion rates. Apply when defining or revising an
  agent's tool set, action space, or observation format.
trigger: "agent harness, action space, tool definition, observation format, disenar skill, disenar agente, prompt de agente"
# No hace afirmaciones sobre el codigo de CryptoDuels: es teoria de diseno de
# action spaces. Sin rules.yaml por decision, no por deuda.
rules: none
scope: root
auto_invoke:
  - "crear o revisar skills, prompts o definiciones de agente"
  - "mejorar herramientas u output de un agente"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Agent Harness Construction

> Verificado: 2026-10-03 — Adapted from ECC v2.2.3 (`pi/core`, MIT, upstream `affaan-m/ECC` @ c05b2d6).

Use this skill when improving how an agent plans, calls tools, recovers from
errors, and converges on completion. In CryptoDuels, apply it when authoring
skills (`skill-creator`), slash prompts (`.pi/prompts/`), or agent definitions —
it governs the ergonomics layer that `skill-creator` does not cover.

## Core Model

Agent output quality is constrained by:
1. Action space quality
2. Observation quality
3. Recovery quality
4. Context budget quality

## Action Space Design

1. Use stable, explicit tool/command names.
2. Keep inputs schema-first and narrow (Zod at every boundary).
3. Return deterministic output shapes.
4. Avoid catch-all tools unless isolation is impossible.

## Granularity Rules

- Use micro-tools for high-risk operations (deploy, migrations, on-chain tx,
  ownership changes) — matching our `hooks-guard` denial zones.
- Use medium tools for common edit/read/search loops (`tgrep-exploration`).
- Use macro-tools only when round-trip overhead is the dominant cost.

## Observation Design

Every tool response should include:
- `status`: success|warning|error
- `summary`: one-line result
- `next_actions`: actionable follow-ups
- `artifacts`: file paths / IDs

## Error Recovery Contract

For every error path, include:
- root cause hint (`systematic-debugging`)
- safe retry instruction (idempotent, `idempotency-patterns`)
- explicit stop condition (never auto-escalate into destructive ops)

## Context Budgeting

1. Keep system prompt minimal and invariant.
2. Move large guidance into skills loaded on demand (that is what
   `.pi/skills/` is).
3. Prefer references to files over inlining long documents.
4. Compact at phase boundaries, not arbitrary token thresholds.

## Architecture Pattern Guidance

- ReAct: best for exploratory tasks with uncertain path.
- Function-calling: best for structured deterministic flows.
- Hybrid (recommended): ReAct planning + typed tool execution.

## Benchmarking

Track:
- completion rate
- retries per task
- pass@1 and pass@3
- cost per successful task

## Anti-Patterns

- Too many tools/skills with overlapping semantics — this is why new skills
  must pass the gap audit against the registry (`skill-creator`).
- Opaque tool output with no recovery hints.
- Error-only output without next steps.
- Context overloading with irrelevant references (AGENTS.md tables stay
  one-line triggers; depth lives inside the skill).
