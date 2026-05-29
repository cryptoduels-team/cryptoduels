---
name: react-doctor
description: Use when finishing a feature, fixing a bug, or before committing React code in apps/web. Scans for correctness, performance, accessibility, bundle size, and architecture issues. Outputs a 0–100 health score and per-rule diagnostics. Complementary to vercel-react-best-practices (which has detailed rule explanations). Triggers on .tsx/.ts edits under apps/web/.
version: "1.0.0-cryptoduels.7"
upstream: millionco/react-doctor@0.2.11
scope: frontend
auto_invoke:
  - "Run react-doctor scan after editing React code in apps/web to catch correctness, performance, Next.js, and architecture regressions before commit; abort if score drops below the 95/100 floor"
---

# React Doctor (CryptoDuels)

Diagnoses React codebases for security, performance, correctness, accessibility, bundle size, and architecture issues. Returns a 0–100 health score plus per-rule findings. Active rule count: ~163 (Next.js + React 19.2 + TanStack Query + React Compiler), per-surface controls available in v0.2+.

## Source

Base: [millionco/react-doctor](https://github.com/millionco/react-doctor) (MIT, by Aiden Bai).

### Two version numbers — they mean different things

Upstream tracks two independent versions:

| Field | Current | What it tracks |
|-------|---------|----------------|
| `upstream: millionco/react-doctor@0.2.11` | **0.2.11** | npm package version (the binary `pnpm dlx react-doctor@0.2.11` downloads). Pre-1.0, iterating fast — see CHANGELOG for breaking changes between minors. As of 2026-05-27 npm shows `0.2.9` as latest public; `0.2.11` is the pinned version used by this project after the 2026-05-29 re-baseline. |
| `version: "1.0.0-cryptoduels.7"` | **1.0.0-cryptoduels.7** | Skill format contract version. Suffix `-cryptoduels.N` marks local adaptation iterations. |

The CLI binary can keep iterating (0.2.x → 1.x) without bumping the skill format version, because the SKILL.md contract hasn't changed shape. **When the binary breaks something we care about**, that's an `upstream:` bump. **When we change the local SKILL.md content**, that's a `-cryptoduels.N` bump.

### v0.2.x deltas vs our 0.1.2 baseline — historical record

The 100/100 high-water mark was measured against `0.1.2`. The project is now pinned to `0.2.11` and has been fully re-baselined (2026-05-29, `0 reportable issues`). This section documents the rule deltas that were triage-processed during the upgrade from `0.1.2` → `0.2.11`:

| Delta | Impact |
|-------|--------|
| 3 new state/correctness rules (`no-direct-state-mutation`, `no-set-state-in-render`, `no-uncontrolled-input`) | May flag existing code |
| 8 new design rules (`design-no-bold-heading`, `design-no-redundant-padding-axes`, `design-no-redundant-size-axes`, `design-no-space-on-flex-children`, `design-no-em-dash-in-jsx-text`, `design-no-three-period-ellipsis`, `design-no-default-tailwind-palette`, `design-no-vague-button-label`) | Mostly `warn`, Tier 4 |
| `eslint-plugin-react-you-might-not-need-an-effect` integrated (0.1.5) | New rule category |
| Per-surface diagnostic controls added (0.2.0) — design/tailwind demoted from PR-comment surface | Scoring unchanged, reporting narrowed |
| Internal refactor into `@react-doctor/core`, `@react-doctor/project-info`, `@react-doctor/types` (0.2.0) | No CLI surface change |
| `react-hooks-js/*` rule family (compiler rules from `eslint-plugin-react-hooks@^6||^7`) added | ~295 raw findings triaged → 0 actionable; all suppressed or accepted (2026-05-29) |

**Current state**: re-baselined at `0.2.11` with `0 reportable issues` (2026-05-29, commit range PRs #585-#587 + batch-4 suppressions). To bump the pin: run `--full`, triage all deltas, update the Score floor section.

### Adaptations vs upstream

- `npx` → `pnpm dlx` (repo rule: pnpm only, no npm/yarn)
- Target path scoped to `apps/web` (Turborepo monorepo — `apps/worker` and `contracts/` not React)
- Score floor and tier triage matrix added
- False-positive suppressions documented (Playwright `use` callback)
- Cross-ref to `vercel-react-best-practices` skill for detailed rule explanations

## When to run

| Trigger | Command |
|---------|---------|
| **After edits to `apps/web/**/*.{ts,tsx}`** (default) | `pnpm dlx react-doctor@0.2.11 apps/web --verbose --diff` |
| **Full audit** (cleanup pass, baseline reset) | `pnpm dlx react-doctor@0.2.11 apps/web --verbose` |
| **Pre-commit hook / CI gate** (changed files only) | `pnpm dlx react-doctor@0.2.11 apps/web --staged --fail-on error --offline` |
| **Score-only check** (cheap signal) | `pnpm dlx react-doctor@0.2.11 apps/web --score` |
| **Diagnose specific finding** | `pnpm dlx react-doctor@0.2.11 apps/web --explain <file:line>` |
| **Dead-code (knip) — standalone** ⚠ react-doctor 0.2.x skips it internally | `cd apps/web && pnpm dlx knip` (see known-issues) |

Do NOT run on `apps/worker` (Node.js, no React) nor `contracts/` (Solidity).

## Score floor

**Current high-water mark: 0 reportable issues** (re-baselined 2026-05-22 on `main` at commit `58d91bd` with CLI `0.2.x`). The full scan started this session at 60 findings and was driven to **`No issues detected`** across PRs #508–#522 (mostly FP suppressions where oxlint rules clash with project conventions — React Compiler, `biome-ignore`, deliberate ARIA roles, shadcn idioms — plus a handful of real fixes). The numeric score is **not shown** because dead-code (knip) fails in `0.2.x` (`Score not shown — some checks could not complete`); without that bug it would be ~100/100. Dead-code is covered separately and clean via `pnpm dlx knip` (see #518). See "Dead-code (knip) falla silenciosamente en 0.2.x" in `references/known-issues.md`.

**Operative gate: zero new reportable findings.** Since the numeric score is suppressed by the knip bug, the gate is no longer a number — the agent MUST abort and report if a scan introduces ANY new reportable issue vs this `No issues detected` baseline. (When knip is restored, switch back to a numeric abort floor of ~95/100 and re-baseline.)

**Baseline history**:
- `74/100` — established 2026-05-08 on `chore/install-react-doctor-skill` (post FP suppression). Pre-config raw on `main` HEAD `be5ab2f` was 72; +2 from suppressing 2 Playwright `use` FPs.
- `100/100` — established 2026-05-15 on `main` HEAD `897ff1f` after PRs #392 + #393 + #394 (CLI `0.1.2`, knip OK).
- `94/100` — established 2026-05-22 on `main` HEAD `e01da65` after the React Review warning batch (PRs #508–#516). CLI `0.2.x`, knip skipped (dead-code not counted), 60 findings, 0 Tier 1 errors.
- `0 reportable issues` — established 2026-05-22 on `main` HEAD `58d91bd` after the full-scan cleanup (PRs #519–#522). CLI `0.2.x`, knip skipped. Score `No issues detected` (≈100/100 sans the knip bug).
- `0 reportable issues` — re-established 2026-05-29 on `main` after the v0.2.11 re-baseline (PRs #585-#587 + batch-4 suppressions). CLI **pinned to `@0.2.11`** (was `@latest`, which had silently drifted 0.2.1→0.2.11 and added the `react-hooks-js/*` rule family = ~295 raw findings, ~95% FP/accepted for this codebase). Triage: deslop/unused-file + react-hooks-js/todo not adopted (config); manual-memo 3 removed / 11 documented; refs 1 fixed (ChessBoard) / 21 documented; final 22 all accepted/library/test (0 real). To bump the pin: re-scan the new version, re-triage deltas, update this bullet.

To reset the floor (rare, only after fixing an entire batch of issues), update this section AND upsert the memory entry under `topic_key: tooling/react-doctor-baseline` with the new score, the date, the branch/PR, and the commit SHA that established it. Do not commit code that lowers the score below the floor without explicit director sign-off and a memory entry documenting why the regression is acceptable.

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

- **`vercel-react-best-practices`**: detailed explanations of ~70 Vercel-canonical rules with before/after code. **~35% of react-doctor rules have a 1:1 mapping**. When fixing a finding, read the matching rule file under `.claude/skills/vercel-react-best-practices/rules/`. Full mapping table: [`references/rule-mapping.md`](references/rule-mapping.md).
- **`next-best-practices`**: Next.js 16 conventions (Suspense around `useSearchParams()`, server-side `redirect()`, error boundaries).
- **`vercel-composition-patterns`**: React Compiler patterns (do NOT add manual `useMemo`/`useCallback`).
- **`tanstack-query`**: 6 react-doctor rules (`query-*`) check TanStack Query patterns.

## False positives & inline suppression

CryptoDuels has known FPs suppressed in `apps/web/react-doctor.config.json`:

- **`react-hooks/rules-of-hooks` in `e2e-integration/fixtures/two-players.ts`** — the `use` symbol there is the Playwright fixture callback (`async ({ page }, use) => { ... }`), not the React `use()` hook. The detector cannot distinguish them.

For one-shot suppressions, prefer inline comment over config:

```typescript
// react-doctor-disable-next-line react-doctor/design-no-three-period-ellipsis -- design intent, intentional ellipsis
<span>Loading...</span>
```

**Always use the fully-qualified rule ID** (`react-doctor/<rule>`, `react-hooks/<rule>`, `knip/<rule>`, etc.). The short form silently fails — react-doctor will emit a helpful hint when it detects an adjacent directive that doesn't match the offending rule (engram `tooling/react-doctor-inline-suppression-syntax`, discovered 2026-05-14 via v0.1.6).

Forms supported: `// react-doctor-disable-line`, `// react-doctor-disable-next-line`, block comments `/* ... */`, and JSX-form `{/* react-doctor-disable-next-line ... */}` (since v0.1.2). **Since v0.1.5**: trailing `-- reason` text is allowed and encouraged (`// react-doctor-disable-next-line rule -- why`). The directive must be on the line **immediately preceding** the offending code — multi-line block comments only count when the directive is in the last line of the block. When a FP appears repeatedly, escalate to config — keeps test/source code clean and centralises the rationale.

Full schema, env var detection, CLI flags, and config examples: [`references/config-schema.md`](references/config-schema.md).

## Critical gotcha: Claude Code = non-interactive install

`pnpm dlx react-doctor@0.2.11 install` from a Claude Code session **installs silently for ALL detected agents** (Claude Code, Codex, Cursor, OpenCode, etc.). This is **intentional behavior**, not a bug — react-doctor detects `CLAUDECODE`/`CLAUDE_CODE` env vars and skips prompts to prevent agentic sessions from hanging on input.

**If you only want Claude Code**: clean up afterwards with `rm -rf .agents .continue .factory .mcpjam .neovate .roo` (preserve only `.claude/skills/react-doctor/`).

Detail: [`references/known-issues.md`](references/known-issues.md).

## Output contract

Full diagnostics dumped to a temp dir on every run (`react-doctor-<uuid>/`):

- `diagnostics.json` — structured machine-readable report
- `<rule>.txt` — one file per triggered rule with affected lines
- `knip--{exports,files,types}.txt` — dead-code findings

When reporting findings to the director, lead with: total issues, score delta vs baseline, Tier 1 errors (file:line + verdict per item), and a one-line summary per Tier 2 cluster. Do NOT dump the full diagnostic — read the rule files only when fixing.

## ESLint plugin alternative (v0.1.0+)

Since v0.1.0, react-doctor exposes its rules as a native ESLint plugin (`react-doctor/eslint-plugin`). For inline IDE feedback (red squiggles in VS Code/Cursor) without `dlx` overhead per run.

Available flat config presets (v0.2.0+): `recommended`, `next`, `react-native`, `tanstack-start`, `tanstack-query`, `all`.

**Tradeoff vs CLI**: gains DX, loses scoring + dead-code (knip). CryptoDuels currently has no ESLint config — adoption is a separate architectural decision. Detail: [`references/known-issues.md`](references/known-issues.md).

## Flag reference (essentials)

Full table including `--full`, `--why`, `--no-lint`, `--respect-inline-disables`, etc.: [`references/config-schema.md`](references/config-schema.md). Quick subset:

| Flag | Purpose |
|------|---------|
| `apps/web` | Scan target (monorepo subpath) |
| `--verbose` | Show affected files and line numbers per rule |
| `--diff [base]` | Only scan files changed vs base branch (default: `main`) |
| `--staged` | Only scan staged files (pre-commit hooks) |
| `--score` | Output only the numeric score |
| `--fail-on <level>` | Exit non-zero on `error` / `warning` / `none` |
| `--explain <file:line>` | Diagnose why a specific rule fired |
| `--offline` | Skip telemetry / share URL upload |

Full upstream docs: https://github.com/millionco/react-doctor

## References

| File | Use when |
|------|----------|
| [`references/rule-mapping.md`](references/rule-mapping.md) | Mapping a finding to `vercel-react-best-practices` rule for detailed fix |
| [`references/config-schema.md`](references/config-schema.md) | Writing/updating `react-doctor.config.json`, env vars, CLI flags |
| [`references/known-issues.md`](references/known-issues.md) | Hitting a gotcha (monorepo, Windows paths, telemetry, ESLint plugin migration) |
