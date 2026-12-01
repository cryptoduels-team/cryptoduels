---
name: agent-harness-construction
description: >
  Design and optimize AI agent action spaces, tool definitions, and observation
  formatting for higher completion rates. Apply when defining or revising an
  agent's tool set, action space, or observation format.
trigger: "agent harness, action space, tool definition, observation format, strict tool use, tool search, defer_loading, schema de tool, disenar skill, disenar agente, prompt de agente"
# Teoria de diseno de action spaces + hechos verificados de la API. No impone
# reglas machine-checkable sobre el codigo, asi que no lleva rules.yaml.
rules: none
scope: root
auto_invoke:
  - "crear o revisar skills, prompts o definiciones de agente"
  - "mejorar herramientas u output de un agente"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
verified: 2026-12-01
---

# Agent Harness Construction

> Verificado: 2026-12-01 (specs Agent Skills + MCP SEP-2640/2663) · 2026-11-18 (base).
> Adapted from ECC v2.2.3 (`pi/core`, MIT, upstream `affaan-m/ECC` @ c05b2d6).
> Superficie de API cubierta: Messages API `anthropic-version: 2026-10-21`, familia Claude 5.5
> (Opus / Sonnet / Haiku). Hechos verificados y URLs en
> `references/anthropic-tool-use-2026-11.md`.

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

1. Use stable, explicit tool/command names, prefixed by the service that owns them
   (`github_list_prs`, no `list`). In this repo the namespace is the skill name:
   `tanstack-query`, `deploy-ronin`, `hooks-guard`.
2. Keep inputs schema-first and narrow (Zod at every boundary).
3. Return deterministic output shapes.
4. Avoid catch-all tools unless isolation is impossible.
5. Turn on `strict: true` when the tool is called by a model you do not supervise
   turn by turn (see below).

### Tool definition contract

Shapes an agent's action space. Each rule has a primary source in
`references/anthropic-tool-use-2026-11.md`.

| Rule | Why | Where it lands in this repo |
|---|---|---|
| Description of 3–4 sentences minimum: what it does, when to use it, when **not** to, what it returns | Anthropic calls this "by far the most important factor in tool performance" | `description:` in `.pi/skills/*/SKILL.md` frontmatter; skill selection reads this and nothing else |
| `strict: true` on the tool definition | Grammar-constrained sampling: input always matches the JSON Schema, so no validate-and-retry loop | Any tool/handler we hand to a model; parity with the Zod schemas that already guard the WS boundary |
| Schema generated from one source, never hand-written twice | Two copies drift; the failing copy is always the one the model reads | `packages/shared` Zod 4.6 schemas → `z.toJSONSchema()` → `input_schema`. `z.object()` already emits `required` (all keys) + `additionalProperties: false`, which is exactly the shape strict mode wants |
| `input_examples` on tools with nested or format-sensitive inputs | Examples beat prose for shapes a schema cannot express | Discriminated-union WS messages, USDC amounts as `parseUnits` strings, chain IDs |
| Consolidate related operations behind an `action` parameter | Fewer, capable tools lower selection ambiguity | `update-skills --group`, `ship --skip-review`: flags, not parallel skills |
| Return only high-signal fields plus semantic stable identifiers | Bloated responses consume the context you need for the next step | Observation blocks below: `status`, `summary`, `next_actions`, `artifacts` |

Two limits worth stating out loud:

- `strict` guarantees **shape**, not **semantics**. It will happily accept
  `amount: 1000000` meaning 1 USDC or 1e6 USDC. Validate against the repo rules
  (`parseUnits(v, 6)`, address allow-list, `inDuel`) exactly as before.
- `strict` is not universal across models/providers. Check the supported-model
  list before depending on it for a provider you have not pinned.

### Single-writer determinism

`tool_choice: {"type": "auto", "disable_parallel_tool_use": true}` caps a turn at
one tool call. Use it for any agent that mutates shared state — the CryptoDuels
analogue is a writer agent (`skill-updater` in `.pi/agents/`) whose two parallel
`edit` calls can interleave on the same file, or a destructive bash path that
`hooks-guard` would have denied had the calls been serialized.

## Granularity Rules

- Use micro-tools for high-risk operations (deploy, migrations, on-chain tx,
  ownership changes) — matching our `hooks-guard` denial zones.
- Use medium tools for common edit/read/search loops (`tgrep-exploration`).
- Use macro-tools only when round-trip overhead is the dominant cost.

### Skill sprawl is a selection problem, not a storage problem

Anthropic's measurement: selection accuracy degrades past **30–50 available
tools**, and a five-server tool set can burn ~55k tokens of definitions before
the model does any work. `.pi/skills/` holds **128** skills plus the user-level
packs; `.atl/skill-registry.md` is the JIT index that compensates.

Consequences for how we build:

- The registry entry is the retrieval surface: one trigger line + exact path,
  never a summary. A skill whose `description:` does not contain the words a
  delegator would search for is invisible at 128 siblings.
- Load paths on demand (delegator reads the registry, then the `SKILL.md`), which
  is the manual equivalent of the API's `defer_loading: true` + tool search: you
  pay one extra hop in exchange for not shipping the whole catalogue.
- If the surface ever moves into a real Messages API call, use the platform's
  tool search (`tool_search_tool_regex_20251119` / `..._bm25_20251119`) and
  `defer_loading` instead of hand-rolling the index.
- `hooks-guard` is the enforcement half of the same action space: it turns a
  policy (no lockfile edits, no `--no-verify`, no config edits to silence a
  linter) into a tool-level denial. Guardrails belong in the harness, not in a
  sentence the model can talk itself out of.

### The Agent Skills spec formalizes what this repo already does

The official Agent Skills specification (<https://agentskills.io/specification>)
published the progressive-disclosure pattern that `.pi/skills/` already runs:

- **Frontmatter contract**: `name` (≤64 chars, lowercase/hyphens, no `--`, must
  match the directory) and `description` (≤1024) are the only required fields;
  `license`, `compatibility` (≤500), `metadata`, and `allowed-tools`
  (experimental) are optional. Pi's frontmatter goes further (`trigger:`,
  `auto_invoke:`, `rules:`, `scope:`) — keep those Pi-specific keys, and keep
  `name`/`description` spec-compliant so any spec-conformant loader can still
  dispatch the skill. `description` is the retrieval surface: at 128 siblings
  it is the only field a delegator reads.
- **Three-level progressive disclosure**: metadata (~100 tokens) → instructions
  (SKILL.md body, recommended < 500 lines, < 5000 tokens) → resources
  (`references/`), loaded on demand. This repo's split — frontmatter +
  one-line triggers in AGENTS.md, depth in `SKILL.md`, encyclopedic detail in
  `references/` — is exactly levels 1–3. If a `SKILL.md` in this repo grows
  past 500 lines, the spec says move it to `references/`, not grow the file.
- **Validation**: `skills-ref validate` checks the contract mechanically; run
  it before shipping a new skill instead of eyeballing frontmatter.

## MCP extensions that touch this harness (SEP-2640, SEP-2663)

Two MCP extensions are now relevant to how agent tooling is delivered and
long-running calls are tracked (both against MCP base spec revision
2026-07-28):

- **SEP-2640 Skills Extension — status Final**
  (<https://modelcontextprotocol.io/extensions/skills/overview>,
  <https://github.com/modelcontextprotocol/ext-skills>): MCP servers expose
  Agent Skills via Resources (`skills/list`, `skills/get`, `resources/read`,
  optional `resources/directory/read`), with manifest SHA-256 integrity and
  512 files / 16 MiB per-skill limits. Stance for this repo: if the worker
  ever exposes an MCP server to external agents, ship the skills through this
  extension (with manifest integrity) instead of a private catalogue — it is
  the same progressive disclosure, but with an integrity check.
- **SEP-2663 Tasks Extension**
  (<https://modelcontextprotocol.io/seps/2663-tasks-extension>): durable tasks
  (`tasks/get`, `tasks/update`, `tasks/cancel`) for long-running tool calls.
  For CryptoDuels this is the right shape for any tool call that outlives the
  turn (a `deploy-ronin` run, a full `pnpm ci:local` gate): the agent polls or
  cancels a task instead of holding an open call. The orchestrator's
  dispatch/task-ID correlation already tracks work this way across subagents;
  SEP-2663 is the protocol-level equivalent.

## Security Standards — OWASP 2026 (action-space lens)

OWASP published a Top 10 for Agentic Applications in 2026
(https://genai.owasp.org/top-10-for-agentic-applications-2026/), and the 2026
LLM Top 10 promoted Excessive Agency (LLM03) into the top 3 and added
Hidden Context Exposure (LLM08)
(https://genai.owasp.org/top-10-for-llm-applications-2026/). Both are
action-space problems, so they read directly into this skill's rules:

| Finding | Harness design response in this repo |
|---|---|
| ASI01 Agent Goal Hijack | Bounded edit surfaces: each skill declares its writable scope (`.pi/skills/<name>/**` only). Goal drift is contained by the surface, not by the prompt. |
| ASI02 Tool Misuse and Exploitation | Micro-tools for high-risk ops (deploy, on-chain tx, ownership) — the granularity rule above is a security control, not just ergonomics. |
| ASI03 Identity/Privilege Abuse | Per-skill scoped surface, no cross-zone writes; the orchestrator owns the commit, subagents don't run git history commands. |
| ASI07 Insecure Inter-Agent Communication | Subagent reports return structured deltas (rubric table, highlights), not raw tool output; correlation via dispatch/task IDs. |
| ASI08 Cascading Failures | Fail-closed: `pubsubDegraded` guard, `hooks-guard` denials, explicit stop conditions in the error recovery contract. |
| LLM03 Excessive Agency (top 3) | Minimize agency: read-only subagents for research/review, writer agents only where mutation is required, `disable_parallel_tool_use` on writers. |
| LLM08 Hidden Context Exposure | Never echo hidden context (system prompt, Engram observations, skill internals) into tool output, PR text, or inter-agent messages. Observation blocks carry `status`/`summary`/`next_actions`/`artifacts` — no raw context. |

Verified 2026-11-24 against the two OWASP pages above. The spec-level
control mapping for agent tooling now also lives in the Agent Skills and
MCP sections above (frontmatter contract + `allowed-tools` as the
least-privilege surface).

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

Four levers, each for a different source of pressure — mixing them up wastes the
cheap one on the expensive problem:

| Pressure | Lever | Cost |
|---|---|---|
| Tool definitions loaded up front | Tool search + `defer_loading` | One extra turn |
| `tool_result` roundtrips in a chain | Programmatic tool calling (one script in the sandbox) | Intermediate results never enter history |
| Same stable definitions re-sent | Prompt caching (cache write ~25% markup, pays back on the second hit) | None in context size |
| Old `tool_result` blocks | Context editing | Loses the detail you trimmed |

Order of adoption: prompt caching first, tool search once you hold 10+ tools or
baseline context gets noticeable, context editing once conversations get long.

## Architecture Pattern Guidance

- ReAct: best for exploratory tasks with uncertain path.
- Function-calling: best for structured deterministic flows.
- Hybrid (recommended): ReAct planning + typed tool execution.

## Platform tools you inherit instead of building

Server-executed tools (Anthropic runs them, `server_tool_use` blocks in the
response, `pause_turn` to continue): Web Search, Web Fetch, Code Execution,
Advisor, Tool Search, Memory, Computer Use, Browser Use. The MCP connector
(`mcp_servers` + `mcp_toolset` on the Messages API) is **beta**
(`mcp-client-2026-09-15`) — do not put it on a fund-adjacent path.

Stance for this repo: none of these replace an organ. Memory is Engram, not
Memory Tool. Web fetch already exists as the research step of `update-skills`.
Reach for the server tool when the alternative is writing the sandbox,
browser, or search runtime yourself — not before.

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
- One-line tool descriptions ("Gets the stock price"). At 128 skills this is
  the difference between dispatch and a coin flip.
- Assuming `strict: true` enforces business rules — it enforces the schema.
- Treating `hooks-guard` denials as something to route around. A denial is the
  guardrail working; the fix is in the code, not in the tool call.

## References

- `references/anthropic-tool-use-2026-11.md` — verified facts and primary-source
  URLs for every claim above (strict tool use, tool search, tool-use system
  prompt tokens, `disable_parallel_tool_use`, server tools, MCP connector).
- OWASP 2026 standards (inline URLs, no local reference file):
  <https://genai.owasp.org/top-10-for-agentic-applications-2026/>,
  <https://genai.owasp.org/top-10-for-llm-applications-2026/>.
- Agent Skills spec (2026-12-01, inline URLs):
  <https://agentskills.io/specification>,
  <https://modelcontextprotocol.io/extensions/skills/overview>,
  <https://github.com/modelcontextprotocol/ext-skills> (SEP-2640, Final),
  <https://modelcontextprotocol.io/seps/2663-tasks-extension> (SEP-2663).
