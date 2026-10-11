# Feature: ECC Upstream Adoption

## Goal
Adopt ECC (affaan-m/ECC) as a curated upstream skills channel for the CryptoDuels Pi registry, via read-only reference clone plus surgical promotion of audited skills. No wholesale import; no hooks/agents/memory layer (Gentle-Shell owns those roles).

## Scope
- Reference: local machine clone at `Y:\ecc-upstream` (replaceable; re-create with `git clone --depth 1 --branch v2.2.3 https://github.com/affaan-m/ECC.git`) — shallow clone, pinned `v2.2.3` (commit `c05b2d6614f62f6db0047669aa4eefb223d478f9`), MIT.
- Source profile: `pi/core` (official Pi-native curation: 132 skills, no hooks/network/SaaS).
- Promotion gate: per-skill audit (portability, network/runtime deps, prompt-injection surface, duplication vs registry) before entering `.pi/skills/`.

## Audit Results (2026-10-03)

Excluded candidates (duplicates of our registry — ours are more stack-specific):
| ECC skill | Our existing skill |
|---|---|
| redis-patterns | redis-patterns (CryptoDuels-specific, richer) |
| hexagonal-architecture | clean-architecture |
| deployment-patterns | deployment-strategies + railway-general-knowledge |
| codebase-onboarding | analyze-new-repo |
| tdd-workflow | test-driven-development |
| security-review | contract-security + blockchain-game-security |
| e2e-testing | e2e-testing-patterns + playwright-best-practices |
| architecture-decision-records | write-adr |
| living-docs-governance | sync-project-docs |
| contract-first | packages/shared Zod types + message-protocol-design + data-validation-patterns |
| database-migrations | No SQL DB in stack (Redis + on-chain) |

Excluded (conflict or low fit): parallel-execution-optimizer (conflicts with single-threaded writes policy), ai-first-engineering / dev-team / product-lens (process, not engineering), code-tour (VS Code CodeTour niche), regex-vs-llm-structured-text / content-hash-cache-pattern / data-throughput-accelerator (no current use case), change-impact (missing at pinned v2.2.3).

Approved for promotion:
1. `latency-critical-systems` — real gap: we track SLOs (observability-sli-slo) but lack the hot-path optimization/verification workflow for realtime duels (WS → matchmaking → Redis → operator tx → VRF → notify → render).
2. `agent-harness-construction` — real gap for our harness-authoring work (skills, prompts, agent ergonomics in `.pi/`).

Both passed audit: no network calls, no runtime installs, no API keys, no injection patterns, ~75 lines each, MIT attributed.

## Tasks
- [x] T1 — Clone ECC v2.2.3 read-only reference to `Y:\ecc-upstream` (outside repo)
- [x] T2 — Audit pi/core candidates vs `.pi/skills` registry; record verdicts
- [x] T3 — Promote `latency-critical-systems` (adapted to CryptoDuels hot path, ECC attribution, skill-creator conventions)
- [x] T4 — Promote `agent-harness-construction` (light adaptation, ECC attribution)
- [x] T5 — Run skill-sync; validate AGENTS.md tables; byte/frontmatter check on new skills
- [x] T6 — Close: report outcome, memory save, session summary

## Evidence
- Upstream pin: v2.2.3 @ c05b2d6614f62f6db0047669aa4eefb223d478f9 (2026-10-01)
- Skill files audited: `Y:\ecc-upstream\pi\core\skills\{latency-critical-systems,agent-harness-construction}\SKILL.md`
- Branch: feat/ecc-upstream-adoption
- Commits:
  - `cb10cfb9` docs(repo): add ecc-upstream-adoption feature doc with audit results
  - `dca197c9` feat(skills): promote two skills from ECC upstream
- Validation: frontmatter bytes `2d2d2d` (no BOM) on both SKILL.md; YAML frontmatter keys complete; 102/91 lines (<500); both skills present in AGENTS.md auto-invoke tables (skill-sync: 126/128 processed, 2 skipped auto_invoke=false); commitlint hooks passed; TruffleHog secrets scan clean.

## Non-goals
- No ECC hooks, agents roster, commands, memory vault, AgentShield, or guided installer (`npx ecc-universal`) — installer does not target Pi and its runtime layer is Claude Code-only.
- No full pi/core import into `.pi/skills` (catalog dilution + duplication).
