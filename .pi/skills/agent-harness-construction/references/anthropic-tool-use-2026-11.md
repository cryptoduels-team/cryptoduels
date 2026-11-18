# Anthropic tool use — verified facts (2026-11-18)

Every claim here was read from Anthropic's own docs on 2026-11-18. Raw `.md`
versions of each page were fetched (they render the same content the HTML does),
so a URL below is enough to re-check.

Surface: Messages API `anthropic-version: 2026-10-21`; model family 5.5
(`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`).

## Strict tool use

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use>

- `strict: true` on a tool definition "guarantees Claude's tool inputs match your
  JSON Schema by constraining the model's token sampling to schema-valid outputs
  (a technique called grammar-constrained sampling)".
- The failure it removes: without strict mode the model "might return
  incompatible types (`\"2\"` instead of `2`) or omit required fields, breaking
  your functions and causing runtime errors".
- Every example in the page carries `"required": [...]` and
  `"additionalProperties": false` inside `input_schema`.
- Status `stable`; supported on the 5.5 family plus 4.5–4.8. Support is
  per-model and per-platform, so check before depending on it.
- ZDR: only the JSON schema is cached, up to 24 h since last use.

## Zod → `input_schema`

Source: <https://zod.dev/json-schema>

- `z.toJSONSchema(schema)` is native in Zod 4 ("widely used in OpenAPI
  definitions and defining structured outputs for AI").
- "By default, `z.object()` schemas contain `additionalProperties: \"false\"`",
  and all keys land in `required`. So `z.toJSONSchema()` output already satisfies
  the two shape requirements the strict-mode examples show.
- Repo pin is Zod `^4.6.7` in `packages/shared` and `apps/worker`.

Not verified: that this repo already calls `z.toJSONSchema()` anywhere. It does
not (no occurrence in tracked source as of 2026-11-18). The skill states the
recipe, not a fact about current code.

## Tool search / `defer_loading`

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool>

- "A typical multiserver setup (GitHub, Slack, Sentry, Grafana, and Splunk) can
  consume ~55k tokens in definitions before Claude does any work. Tool search
  typically reduces this by over 85 percent, loading only the 3–5 tools Claude
  needs for a given request."
- "Claude's ability to pick the right tool degrades once you exceed 30–50
  available tools."
- Tool types: `tool_search_tool_regex_20251119` (regex patterns) and
  `tool_search_tool_bm25_20251119` (natural-language queries).
- `defer_loading: true` keeps a tool out of the initial system prompt until tool
  search returns a `tool_reference` for it
  (<https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-reference>).

## Context levers

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/manage-tool-context>

| Lever | Reduces | Adopt when |
|---|---|---|
| Tool search | Definitions loaded upfront | 10+ tools, most unused per turn |
| Programmatic tool calling | `tool_result` roundtrips | Chains that fit in one script |
| Prompt caching | Cost of repeated definitions | Definitions stable across requests |
| Context editing | Old `tool_result` blocks | Long conversations with stale results |

Prompt caching: "Cache writes carry a 25 percent markup over base input pricing,
which pays back on the second request that hits the cache."

## Tool descriptions

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools>

- "Provide extremely detailed descriptions. This is by far the most important
  factor in tool performance." Must cover what it does, when to use it and when
  not, what each parameter means, and caveats. "Aim for at least 3–4 sentences
  for each tool description."
- "Consolidate related operations into fewer tools" — one tool with an `action`
  parameter beats `create_pr` / `review_pr` / `merge_pr`.
- "Use meaningful namespacing in tool names" — prefix with the service; "especially
  important when using tool search".
- "Design tool responses to return only high-signal information" — semantic
  stable identifiers, only the fields needed for the next step.
- `input_examples` for complex inputs (nested objects, format-sensitive params).
- Do not ask the model to expose step-by-step reasoning in a parameter; ask for a
  short explanation instead (reasoning extraction can trigger a refusal).

## Parallelism

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview>

- `tool_choice: {"type": "auto", "disable_parallel_tool_use": true}` — the docs'
  own example comment: "Ask for at most one tool call in each turn."

## Tool use system prompt cost

Source: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview>

Tokens the API adds automatically when `tools` is present (excluding the
definitions themselves):

| Model | `auto` / `none` | `any` / `tool` |
|---|---|---|
| Opus 5.5 | 286 | — |
| Sonnet 5.5 | 286 | — |
| Haiku 5.5 | 286 | 406 |
| Opus 4.8 | 290 | 410 |
| Opus 4.7 | 675 | 804 |
| Opus 4.6 / 4.5 | 497 / 496 | 589 / 588 |

No `tools` and `tool_choice: none` → 0 extra system-prompt tokens. Note the
budget is per-*request*, not per skill: keeping definitions lean matters more
than the fixed system prompt, because definitions scale with the catalogue.

## Server tools and MCP

Sources: <https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools>,
<https://platform.claude.com/docs/en/agents-and-tools/mcp-connector>

- Server tools run on Anthropic's side and return `server_tool_use` blocks; a
  long turn continues with `pause_turn`. Catalogue: Web Search, Web Fetch, Code
  Execution, Advisor, Tool Search, Memory, Bash, Text Editor, Computer Use,
  Browser Use.
- MCP connector adds `mcp_servers` + `mcp_toolset` to the Messages API — no
  separate client. Status **beta**, header `mcp-client-2026-09-15` (older
  `mcp-client-2025-11-20`), and per-tool allowlist/denylist via `mcp_toolset`.

## Not used in this skill

- OpenAI tool-calling guidance: not fetched/verified in this pass, so no claim
  from it appears anywhere in the skill.