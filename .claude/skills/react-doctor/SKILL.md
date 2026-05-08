---
name: react-doctor
description: Use when finishing a feature, fixing a bug, or before committing React code in apps/web. Scans for correctness, performance, accessibility, bundle size, and architecture issues. Outputs a 0–100 health score and per-rule diagnostics. Complementary to vercel-react-best-practices (which has detailed rule explanations). Triggers on .tsx/.ts edits under apps/web/.
version: "1.0.0-cryptoduels.1"
upstream: millionco/react-doctor@1.0.0
---

# React Doctor (CryptoDuels)

Diagnoses React codebases for security, performance, correctness, accessibility, bundle size, and architecture issues. Returns a 0–100 health score plus per-rule findings.

## Source

Base: [millionco/react-doctor@1.0.0](https://github.com/millionco/react-doctor) (MIT, by Aiden Bai). Adapted for CryptoDuels:

- `npx` → `pnpm dlx` (repo rule: pnpm only, no npm/yarn)
- Target path scoped to `apps/web` (Turborepo monorepo — `apps/worker` and `contracts/` not React)
- Score floor and tier triage matrix added
- False-positive suppressions documented (Playwright `use` callback)
- Cross-ref to `vercel-react-best-practices` skill for detailed rule explanations

If upstream releases a new SKILL.md, run `pnpm dlx react-doctor@latest install` in a scratch worktree and diff against this file before merging.

## When to run

| Trigger | Command |
|---------|---------|
| **After edits to `apps/web/**/*.{ts,tsx}`** (default) | `pnpm dlx react-doctor@latest apps/web --verbose --diff` |
| **Full audit** (cleanup pass, baseline reset) | `pnpm dlx react-doctor@latest apps/web --verbose` |
| **Pre-commit hook / CI gate** (changed files only) | `pnpm dlx react-doctor@latest apps/web --staged --fail-on error` |
| **Score-only check** (cheap signal) | `pnpm dlx react-doctor@latest apps/web --score` |

Do NOT run on `apps/worker` (Node.js, no React) nor `contracts/` (Solidity).

## Score floor

**Baseline: 74/100** (established 2026-05-08 on branch `chore/install-react-doctor-skill` post FP suppression. Pre-config raw score on `main` HEAD `be5ab2f` was 72 — the +2 came from suppressing 2 false-positive Playwright `use` errors, not from fixing real issues).

**The agent MUST abort and report regression if the score drops below 72** after edits. Do not commit code that lowers the score without explicit director sign-off and a memory entry documenting why the regression is acceptable (typically: false-positive surfaced by a new rule, suppression queued for the next pass).

To reset the baseline (rare, only after fixing an entire batch of issues), update this number AND save a new memory entry under `topic_key: tooling/react-doctor-baseline` with the new score and the PR/SHA that established it.

## Tier triage matrix

react-doctor returns issues in 8 categories. Treat them by tier:

| Tier | Categories | Severity | Action |
|------|-----------|----------|--------|
| **1 — ERRORS** | Correctness (`error`) | Hard fail | Fix immediately. TDD: failing test first, then fix. |
| **2 — Bugs reales** | State & Effects (`error`/`warning`), Next.js, Server | Production impact | Schedule a focused PR per dominio (`matchmaking`, `duels`, `games`, `wallet`). |
| **3 — Performance / waterfalls** | Server (`async` rules), Bundle Size | Measurable | Batch into a perf PR. Run before/after benchmarks if Tier 2/3 LCP-relevant. |
| **4 — Cosmético / idioms** | Architecture (design rules), Dead Code (knip), React 19 idioms | Stylistic / micro-opt | Last priority. Batch into a single mechanical PR. Do NOT block other work. |

**Default behaviour after edits**: focus only on regressions in Tiers 1–3 vs the previous baseline. Tier 4 only matters during a dedicated cleanup pass.

## Cross-references

- **`vercel-react-best-practices`**: detailed explanations of ~70 Vercel-canonical rules with before/after code. react-doctor flags violations; `vercel-react-best-practices` explains why and how to fix. Most react-doctor rules map 1:1 to a Vercel rule (e.g., `effect-needs-cleanup` ↔ `cleanup pattern in useEffect`, `server-sequential-independent-await` ↔ `async-parallel`, `no-derived-state-effect` ↔ `rerender-derived-state-no-effect`). When fixing a finding, read the matching rule file under `.claude/skills/vercel-react-best-practices/rules/`.
- **`next-best-practices`**: Next.js 16 conventions (Suspense around `useSearchParams()`, server-side `redirect()`, etc.).
- **`vercel-composition-patterns`**: React Compiler patterns (do NOT add manual `useMemo`/`useCallback`).

## False positives

CryptoDuels has known FPs suppressed in `apps/web/react-doctor.config.json`:

- **`react-hooks/rules-of-hooks` in `e2e-integration/fixtures/two-players.ts`** — the `use` symbol there is the Playwright fixture callback (`async ({ page }, use) => { ... }`), not the React `use()` hook. The detector cannot distinguish them.

When a new FP appears, prefer adding an entry to `react-doctor.config.json` over inline `// eslint-disable*` comments — keeps test/source code clean and centralises the rationale.

## Output contract

Full diagnostics dumped to a temp dir on every run (`react-doctor-<uuid>/`):

- `diagnostics.json` — structured machine-readable report
- `<rule>.txt` — one file per triggered rule with affected lines
- `knip--{exports,files,types}.txt` — dead-code findings

When reporting findings to the director, lead with: total issues, score delta vs baseline, Tier 1 errors (file:line + verdict per item), and a one-line summary per Tier 2 cluster. Do NOT dump the full diagnostic — read the rule files only when fixing.

## Flag reference (upstream)

| Flag | Purpose |
|------|---------|
| `apps/web` | Scan target (monorepo subpath) |
| `--verbose` | Show affected files and line numbers per rule |
| `--diff [base]` | Only scan files changed vs base branch (default: `main`) |
| `--staged` | Only scan staged files (pre-commit hooks) |
| `--score` | Output only the numeric score |
| `--json` | Single structured JSON report |
| `--fail-on <level>` | Exit non-zero on `error` / `warning` / `none` |
| `--explain <file:line>` | Diagnose why a specific rule fired |
| `--offline` | Skip telemetry |
| `--annotations` | GitHub Actions annotation format |

Full upstream README: https://github.com/millionco/react-doctor
