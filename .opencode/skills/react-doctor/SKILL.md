---
name: react-doctor
description: Use when finishing a feature, fixing a bug, or before committing React code in apps/web. Scans for correctness, performance, accessibility, bundle size, and architecture issues. Outputs a 0–100 health score and per-rule diagnostics. Complementary to vercel-react-best-practices (which has detailed rule explanations). Triggers on .tsx/.ts edits under apps/web/.
version: "1.0.0-cryptoduels.8"
upstream: millionco/react-doctor@0.8.1
scope: frontend
auto_invoke:
  - "Run react-doctor scan after editing React code in apps/web to catch correctness, performance, Next.js, and architecture regressions before commit; abort if score drops below the 95/100 floor"
---

# React Doctor (CryptoDuels)

Diagnoses React codebases for security, performance, correctness, accessibility, bundle size, and architecture issues. Returns a 0–100 health score plus per-rule findings. Active rule count: ~152+ (Next.js + React 19.2 + TanStack Query + React Compiler + supply-chain + framework gating).

> Note: 52 rules retired in 0.7.x (co-diagnosis with React Compiler). React-Compiler-only rules were deduplicated, keeping the more specific diagnostic. Total rule count is lower in newer versions, but the detection coverage is preserved through the co-diagnosis merge.

### 0.7.x changelog — breaking deltas from 0.1.x

**v0.8.1 (Jul 20 2026)** — test/story route preservation: routes named "test" or "tests" are now preserved in production path detection instead of being excluded. Bug fix in 0.8.0 where they were incorrectly filtered.

**v0.8.0 (Jul 18 2026)** — test/story file separation, transform evidence, untracked TS emit exclusion:
- **Test/story file exclusion from production-health**: diagnostics on test files (`*.test.*`, `*.spec.*`) and story files (`*.stories.*`) are now excluded from the production-health score by default. These files previously contributed false positives to the overall score. To include them, pass `--include-test-stories`.
- **Transform evidence requirement**: react-doctor now requires evidence of React Compiler transformation before enabling compiler-only diagnostics. This prevents spurious reports on codebases where the compiler is configured but not actually transforming files.
- **Untracked TS emit exclusion**: `.js`, `.js.map`, `.d.ts`, `.d.ts.map` files that are exact duplicates of TypeScript sources are now ignored in untracked scans, reducing noise in TS projects.
- **Score floor note**: if your project has many test/story files, the production-health score may increase after upgrading to 0.8.x since those files no longer drag down the score. Adjust the floor accordingly if the score jumps.

**v0.7.9 (Jul 15 2026)** — dependency patch (oxlint-plugin-react-doctor@0.7.9, deslop-js@0.7.9). No user-facing changes for react-doctor CLI.

**v0.7.8 (Jul 14 2026)** — accessibility improvement and deterministic IDs:
- `project-accessibility-motion`: now requires executable motion-library usage and semantic reduced-motion handling before reporting, reducing false positive rate on projects where motion is imported but suppressed.
- Same-site diagnostics now have distinct deterministic occurrence IDs in JSON reports, enabling editor actions per-occurrence.

**v0.7.7 (Jul 13 2026)** — CLI flags, co-diagnosis, and rule retirement:
- **New CLI flag**: `--include-untracked` folds untracked files into `files`/`changed`/`lines` scopes (requires `--staged` or `--diff`).
- **Co-diagnosis with React Compiler**: when both react-doctor and React Compiler flag the same source location, the most specific diagnostic survives, carrying the highest severity. Previously both were emitted independently.
- **Rule retirement**: `no-cascading-set-state` removed (React batches synchronous setState from one effect into a single commit).
- **Lint pass hard-fail**: exits nonzero when lint configuration fails, instead of silently reporting a clean scan.
- **Non-JSX support**: scans JS/TS modules (not just JSX) in partial and explicit-path scans.
- **Other**: BOM package manifest support, cache metadata replay prevention, staged config mismatch rejection, multiline diagnostics in line-scoped scans.

**v0.7.6 (Jul 11 2026)** — performance optimization: ~30% cold-scan CPU reduction across co-diagnosis, cache, and analysis paths. Diagnostics byte-identical. Deterministic rule ownership for derived-state effect writes (single stable rule instead of overlapping siblings).

**v0.7.5 (Jul 9 2026)** — project discovery CJS fix + JSON schema v3: fixed "No React project found" when TypeScript loads as CJS under pnpm's isolated layout, new JSON report schema v3 with deterministic diagnostic identities.

**v0.7.4 (Jul 10 2026)** — new rules: `no-match-media-in-state-initializer`, `effect-listener-cleanup-mismatch`, `no-indeterminate-attribute`.

**v0.7.3 (Jul 9 2026)** — major release with 15+ new rules and severity shifts (see original changelog, preserved from previous update).

**v0.7.2 (Jul 8 2026)** — FP sweep (see original changelog).

**Migration note**: v0.7.x adds new rules, retires `no-cascading-set-state`, and co-diagnoses with React Compiler. Run `pnpm dlx react-doctor@latest apps/web --verbose` after updating to audit findings. After the co-diagnosis merge, some dual reports may collapse into single findings — this reduces noise, raises score. The score floor may need adjustment after migration.

v0.8.x may change the production-health score significantly: test/story files are excluded by default, so if your project has many such files, the score likely increases. Run `pnpm dlx react-doctor@latest apps/web --verbose --score` after upgrading to verify the new score baseline before adjusting the floor.

## Source

Base: [millionco/react-doctor](https://github.com/millionco/react-doctor) (MIT, by Aiden Bai).

### Two version numbers — they mean different things

Upstream tracks two independent versions:

| Field | Current | What it tracks |
|-------|---------|----------------|
| `upstream: millionco/react-doctor@0.8.1` | **0.8.1** | npm package version (the binary `pnpm dlx react-doctor@latest` downloads). Major jump from 0.1.x → 0.7.x with 30+ new rules, severity reclassifications, framework gating, supply-chain scan, FP fixes, co-diagnosis with React Compiler, and cache improvements. 0.8.x adds test/story file separation from production-health score, transform evidence for compiler-only diagnostics, and untracked TS emit exclusion. |
| `version: "1.0.0-cryptoduels.8"` | **1.0.0-cryptoduels.8** | Skill format contract version. The frontmatter shape (`name`, `description`, `version`, `upstream`) is stable at upstream `1.0.0`; we suffix `-cryptoduels.N` to mark local adaptation iterations. |

The CLI binary can keep iterating (0.1.x → 0.2.x → 1.x) without bumping the skill format version, because the SKILL.md contract (32 lines, 4 fields) hasn't changed. **When the binary breaks something we care about**, that's an `upstream:` bump. **When we change the local SKILL.md content**, that's a `-cryptoduels.N` bump.

### Adaptations vs upstream

- `npx` → `pnpm dlx` (repo rule: pnpm only, no npm/yarn)
- Target path scoped to `apps/web` (Turborepo monorepo — `apps/worker` and `contracts/` not React)
- Score floor and tier triage matrix added
- False-positive suppressions documented (Playwright `use` callback)
- Cross-ref to `vercel-react-best-practices` skill for detailed rule explanations
- React Compiler 1.0 stable (shipped Oct 2025) — rules about manual memoization differ from pre-Compiler codebases
- Co-diagnosis with React Compiler (since 0.7.7): overlapping findings collapse to the most specific diagnostic per rule. This generally raises scores vs. pre-0.7.7 runs where both were reported independently.

If upstream releases v0.9.x or v1.x of the **CLI binary**, run `pnpm dlx react-doctor@latest install` in a scratch worktree and diff against this file before merging upstream changes — that's how we catch SKILL.md format changes (which would also bump the upstream `version:` field beyond `1.0.0`).

**Post-0.1.x migration**: v0.7.x adds ~15 new rules and reclassifies severities, retires `no-cascading-set-state`, and introduces co-diagnosis with React Compiler. After updating the upstream version, run a full audit (`pnpm dlx react-doctor@latest apps/web --verbose`) to identify new findings, then adjust the score floor and tier triage if needed. **Post-0.8.x migration**: test/story file exclusion may raise the score — verify with `--score` before adjusting the floor.

## When to run

| Trigger | Command |
|---------|---------|
| **After edits to `apps/web/**/*.{ts,tsx}`** (default) | `pnpm dlx react-doctor@latest apps/web --verbose --diff` |
| **Full audit** (cleanup pass, baseline reset) | `pnpm dlx react-doctor@latest apps/web --verbose` |
| **Pre-commit hook / CI gate** (changed files only) | `pnpm dlx react-doctor@latest apps/web --staged --fail-on error --offline` |
| **Score-only check** (cheap signal) | `pnpm dlx react-doctor@latest apps/web --score` |
| **Score with untracked files** (draft PRs, WIP branches) | `pnpm dlx react-doctor@latest apps/web --staged --include-untracked --score` |
| **Diagnose specific finding** | `pnpm dlx react-doctor@latest apps/web --explain <file:line>` |

Do NOT run on `apps/worker` (Node.js, no React) nor `contracts/` (Solidity).

## Score floor

**Current high-water mark: 100/100** (achieved 2026-05-15 on `main` at commit `897ff1f` after PR #394 cleared the last 5 residual findings — 2 `nextjs-no-a-element` FPs in `asChild` Slot tests, 2 `useContext → use()` migrations, 1 unused `badgeVariants` export).

**Abort floor: 95/100.** The agent MUST abort and report regression if the score drops below 95 after edits. The floor sits below the high-water mark to tolerate transient Tier 4 (cosmetic / idiom) findings introduced during normal feature work without blocking every PR; significant regressions still trip the gate.

**Baseline history**:
- `74/100` — established 2026-05-08 on `chore/install-react-doctor-skill` (post FP suppression). Pre-config raw on `main` HEAD `be5ab2f` was 72; +2 from suppressing 2 Playwright `use` FPs.
- `100/100` — established 2026-05-15 on `main` HEAD `897ff1f` after PRs #392 + #393 + #394.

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

## React Compiler 1.0 — Rules of React

React Compiler 1.0 (stable since Oct 2025) is **active** in CryptoDuels. This changes how the rules apply:

### What the compiler does automatically
- Memoizes derived values (replaces `useMemo`)
- Memoizes callbacks (replaces `useCallback`)
- Memoizes JSX output (replaces `React.memo`)
- Handles conditional returns without breaking hook call order

### What developers MUST NOT do
- **NO manual `useMemo`/`useCallback`** — the compiler handles it. Only use as escape hatch for effect dependencies needing stable refs.
- **NO `React.memo` wrapping** — compiler does this automatically.
- **NO mutation of props/state during render** — compiler bails out or produces incorrect output.
- **NO hooks after early return** — compiler tracks hook call order at CFG level.

### Opt-out directive
```tsx
"use no memo"; // Skip compilation for this component
```
Use sparingly: when wrapping mutable third-party libs, or when compiled output introduces bugs you cannot diagnose.

### Debugging compiler issues
1. Add `"use no memo"` to isolate compiler vs correctness bug
2. Remove all manual memoization from the component
3. If bug persists → Rules of React violation (fix the code)
4. If bug disappears → compiler issue (report upstream with minimal repro)

Check compliance with `eslint-plugin-react-compiler` in development.

**Co-diagnosis note (react-doctor ≥ 0.7.7)**: When both react-doctor and React Compiler flag the same source location, only the most specific diagnostic survives, carrying the highest severity. This prevents double-reporting on the same line and means scores may look slightly higher than pre-0.7.7 scans.

## React 19 hooks — CryptoDuels patterns

### `use()` hook (replaces `useContext`)
- Can be called **conditionally** and **in loops** (unlike other hooks)
- Replaces `useContext()` — call `use(MyContext)` directly in component body
- Read promises directly: `const data = use(fetchPromise)`

### `useEffectEvent` (replaces `useLatest` pattern)
- Creates non-reactive event handlers for `useEffect`
- **DO NOT** put in dependency arrays
- Replaces the `const latest = useRef(); useEffect(() => { latest.current = fn })` anti-pattern

### `useOptimistic` — instant UI feedback
- For optimistic updates during async mutations
- Automatically reverts if the mutation fails
- Prefer over manual `useState` + `useEffect` optimistic patterns

### `useActionState` — form actions
- Manages action state (pending, error, result)
- Works with `<form action={...}>` for server actions
- Replaces manual `useState` + `useEffect` form submission patterns

### `useId()` — stable unique IDs
- **Canonical way** to generate IDs for accessibility wiring (labels, `aria-describedby`)
- Consistent between server and client renders
- **NEVER** use hardcoded IDs for label-control associations (collides on repeated renders)
- **NOT** a substitute for `key` prop

### `useFormStatus` (react-dom)
- Access form submission status (`pending`, `data`, `method`, `action`) from child components
- Pair with `useActionState` for complete form UX

## Cross-references

- **`vercel-react-best-practices`**: detailed explanations of ~70 Vercel-canonical rules with before/after code. **~35% of react-doctor rules have a 1:1 mapping**. When fixing a finding, read the matching rule file under `.opencode/skills/vercel-react-best-practices/rules/`. Full mapping table: [`references/rule-mapping.md`](references/rule-mapping.md).
- **`next-best-practices`**: Next.js 16 conventions (Suspense around `useSearchParams()`, server-side `redirect()`, error boundaries).
- **`vercel-composition-patterns`**: React Compiler patterns (do NOT add manual `useMemo`/`useCallback`).
- **`tanstack-query`**: 6 react-doctor rules (`query-*`) check TanStack Query patterns.
- **`accessibility`**: WCAG 2.2 audit patterns, ARIA best practices, focus management.
- **`sileo-toast-notifications`**: Toast accessibility patterns (live regions, screen reader announcements).

## Accessibility patterns — 2026 standards

react-doctor checks ~21 design rules + Next.js rules that impact accessibility. Key patterns:

### ARIA hierarchy
1. **Semantic HTML first** — `<button>` not `div[onClick]`, `<nav>` not `div`
2. **`aria-labelledby` > `aria-label`** — when visible text already names the element, reference it. `aria-label` only when no visible text exists.
3. **`useId()` for label-control wiring** — stable IDs for `htmlFor`/`id`/`aria-describedby`
4. **State-driven ARIA** — `aria-expanded`, `aria-selected`, `aria-invalid` must reflect React state
5. **Live regions for dynamic content** — `role="status"` (polite) for non-disruptive, `role="alert"` (assertive) for errors

### Focus management
- Modal open → focus first element inside; close → return to trigger
- Route changes → move focus to `<main>` or page heading (`tabIndex={-1}`)
- Custom widgets → full keyboard support (Tab, Enter, Space, Arrow keys)
- `inert` attribute for modal backdrop content (progressive enhancement)

### Testing
- axe-core catches 30–40% of issues (labels, contrast, structure)
- Manual keyboard + screen reader testing catches 60–70% more
- Test `aria-*` bindings in component tests as "a11y snapshots"

### Motion and reduced motion (react-doctor ≥ 0.7.8)
- `project-accessibility-motion` checks for executable motion library usage and semantic `prefers-reduced-motion` handling
- Motion libraries must check `matchMedia('(prefers-reduced-motion: reduce)')` and respect user preferences
- CryptoDuels gaming: Framer Motion is our motion library, and game animations should still respect reduced motion for non-essential visual effects

## False positives & inline suppression

CryptoDuels has known FPs suppressed in `apps/web/react-doctor.config.json`:

- **`react-hooks/rules-of-hooks` in `e2e-integration/fixtures/two-players.ts`** — the `use` symbol there is the Playwright fixture callback (`async ({ page }, use) => { ... }`), not the React `use()` hook. The detector cannot distinguish them.

For one-shot suppressions, prefer inline comment over config:

```typescript
// react-doctor-disable-next-line react-doctor/design-no-three-period-ellipsis
<span>Loading...</span>
```

**Always use the fully-qualified rule ID** (`react-doctor/<rule>`, `react-hooks/<rule>`, `knip/<rule>`, etc.). The short form silently fails — react-doctor will emit a helpful hint when it detects an adjacent directive that doesn't match the offending rule (engram `tooling/react-doctor-inline-suppression-syntax`, discovered 2026-05-14 via v0.1.6).

Forms supported: `// react-doctor-disable-line`, `// react-doctor-disable-next-line`, block comments `/* ... */`, and JSX-form `{/* react-doctor-disable-next-line ... */}` (since v0.1.2). The directive must be on the line **immediately preceding** the offending code — multi-line block comments only count when the directive is in the last line of the block. When a FP appears repeatedly, escalate to config — keeps test/source code clean and centralises the rationale.

Full schema, env var detection, CLI flags, and config examples: [`references/config-schema.md`](references/config-schema.md).

## Critical gotcha: Claude Code = non-interactive install

`pnpm dlx react-doctor@latest install` from a Claude Code session **installs silently for ALL detected agents** (Claude Code, Codex, Cursor, OpenCode, etc.). This is **intentional behavior**, not a bug — react-doctor detects `CLAUDECODE`/`CLAUDE_CODE` env vars and skips prompts to prevent agentic sessions from hanging on input.

**If you only want Claude Code**: clean up afterwards with `rm -rf .agents .continue .factory .mcpjam .neovate .roo` (preserve only `.opencode/skills/react-doctor/`).

Detail: [`references/known-issues.md`](references/known-issues.md).

## Output contract

Full diagnostics dumped to a temp dir on every run (`react-doctor-<uuid>/`):

- `diagnostics.json` — structured machine-readable report
- `<rule>.txt` — one file per triggered rule with affected lines
- `knip--{exports,files,types}.txt` — dead-code findings

When reporting findings to the director, lead with: total issues, score delta vs baseline, Tier 1 errors (file:line + verdict per item), and a one-line summary per Tier 2 cluster. Do NOT dump the full diagnostic — read the rule files only when fixing.

Since v0.7.7, co-diagnosis with React Compiler means overlapping findings at the same file:line are merged into a single diagnostic. The surviving rule is the most specific. Previously (pre-0.7.7), both were emitted independently.

## ESLint plugin alternative (v0.1.0+)

Since v0.1.0, react-doctor exposes its rules as a native ESLint plugin (`react-doctor/eslint-plugin`). For inline IDE feedback (red squiggles in VS Code/Cursor) without `dlx` overhead per run.

**Tradeoff vs CLI**: gains DX, loses scoring + dead-code (knip). CryptoDuels currently has no ESLint config — adoption is a separate architectural decision. Detail: [`references/known-issues.md`](references/known-issues.md).

### eslint-plugin-react-hooks 7.x

Upstream `eslint-plugin-react-hooks` upgraded from 6.x → 7.1.1:

| Version | Key changes |
|---------|-------------|
| **7.1.0** | ESLint v10 support, `Skip compilation for non-React files` (performance), improved `set-state-in-effect` detection, improved ref validation, compiler reports all errors (not just first). |
| **7.1.1** | Backwards compatibility fix: re-added `component-hook-factories` rule accidentally removed in 7.1.0. |

CryptoDuels currently has no ESLint config, so this upgrade is tracked for awareness but has no operational impact until ESLint adoption.

## Flag reference (essentials)

Full table including `--full`, `--why`, `--no-lint`, `--respect-inline-disables`, etc.: [`references/config-schema.md`](references/config-schema.md). Quick subset:

| Flag | Purpose |
|------|---------|
| `apps/web` | Scan target (monorepo subpath) |
| `--verbose` | Show affected files and line numbers per rule |
| `--diff [base]` | Only scan files changed vs base branch (default: `main`) |
| `--staged` | Only scan staged files (pre-commit hooks) |
| `--include-untracked` | Also scan untracked files (since v0.7.7, requires `--staged` or `--diff`) |
| `--include-test-stories` | Include test/story files in production-health score (since v0.8.0, default: exclude) |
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
| `references/rules.yaml` | Verifiable rules consumed by `verify-skills` |

(End of file - total 257 lines)