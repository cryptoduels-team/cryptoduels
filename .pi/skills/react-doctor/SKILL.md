---
name: react-doctor
description: Use when finishing a feature, fixing a bug, or before committing React code in apps/web. Scans for correctness, performance, accessibility, bundle size, and architecture issues. Outputs a 0–100 health score and per-rule diagnostics. Complementary to vercel-react-best-practices (which has detailed rule explanations). Triggers on .tsx/.ts edits under apps/web/.
version: "1.2.0-cryptoduels.17"
upstream: millionco/react-doctor@0.9.23
verified: 2026-11-18
scope: frontend
auto_invoke:
  - "Run react-doctor scan after editing React code in apps/web to catch correctness, performance, Next.js, and architecture regressions before commit; abort if score drops below the 95/100 floor"
---

> Actualizado 2026-11-18: upstream `react-doctor` **0.9.23** (13 nov 2026) es el latest [verified] https://registry.npmjs.org/react-doctor · https://github.com/millionco/react-doctor/releases. El skill de upstream que viaja dentro del paquete ya va por `version: 1.2.0`, así que la base local sube a `1.2.0-cryptoduels.17`. 0.9.23 aporta duplicate-JSX acotado a 500k nodos (#2439), security-scan rules opt-in respetando severidad (#2437), suppressions de oxlint que ya no tiran findings de react-doctor (#2438), aviso de rule IDs desconocidos en `rules.*` (#2438) y el fix de TanStack Table v9 + React Compiler (#2436) — los relevantes para el repo [verified] https://github.com/millionco/react-doctor/releases. `oxlint-plugin-react-doctor@0.9.23` añade el check `effect-needs-cleanup` para timers creados tras un `await` en async useEffect y deja de inferir `transition: all` desde utilidades custom de Tailwind con duration [verified] misma release. TanStack Query estable pasa a **5.108.0** y 5.107.2 deja de usar star exports [verified] https://github.com/TanStack/query/releases. **Corrección de comandos verificada contra el tarball 0.9.23**: `--offline` y `--include-test-stories` ya no existen, `--fail-on` es alias deprecado de `--blocking`, y el flag real de auditoría es `--no-respect-inline-disables`.

# React Doctor (CryptoDuels)

Diagnoses React codebases for security, performance, correctness, accessibility, bundle size, and architecture issues. Returns a 0–100 health score plus per-rule findings. Active rule count: ~170+ (Next.js + React 19.2 + TanStack Query + React Compiler + supply-chain + framework gating + effect cleanup ownership + stale-request guards + React Bench accuracy + **shadcn/Radix/TanStack capability rules** + **React cleanup diagnostics**).

> Note: 52 rules retired in 0.7.x (co-diagnosis with React Compiler). React-Compiler-only rules were deduplicated, keeping the more specific diagnostic. Total rule count is lower in newer versions, but the detection coverage is preserved through the co-diagnosis merge.

### 0.9.x changelog — new ecosystems, design audit command, opt-in design rules, CI/CD integration, telemetry switch

**v0.9.14 (Sep 12 2026)** — oxlint 1.81, `.use()` method FP fix, monorepo nested workspace fix, 33 low-value rules retired, performance overhaul:
- **Oxlint/oxc-parser upgrade** (#1783): upgrades oxlint to 1.81 and oxc-parser to 0.148. ([#1783](https://github.com/millionco/react-doctor/pull/1783))
- **Vite plugin React compiler detection** (#1777): detects React Compiler when `@vitejs/plugin-react` is called with an enabled `compiler` option (`react({ compiler: true })` or `react({ compiler: { ... } })`), including aliased, namespace, and CommonJS forms. Not applicable to CryptoDuels (uses Next.js, not Vite). ([#1777](https://github.com/millionco/react-doctor/pull/1777))
- **Deleted source file fix** (#1778): skips source files that Git still tracks but no longer exist in the working tree (e.g. deleted `index.html` in a TanStack Start app) instead of failing the scan with `ENOENT`. ([#1778](https://github.com/millionco/react-doctor/pull/1778))
- **Monorepo nested workspace exclusion** (#1780): excludes every discovered nested workspace project from an ancestor scan, preventing a root scan from pulling nested app files and judging them against the root's framework/React Compiler settings. Relevant for CryptoDuels Turborepo monorepo — fixes false positive for `prefer-module-scope-pure-function` on nested apps. ([#1780](https://github.com/millionco/react-doctor/pull/1780))
- **`--scope changed` baseline mode fix** (#1779): keeps `--scope changed` in baseline mode when the change set deletes a source file; a deleted file no longer degrades the comparison to a plain diff. ([#1779](https://github.com/millionco/react-doctor/pull/1779))
- **Performance: 2.4–5.5x faster on large repos** (#1781): reuses warm oxlint worker processes across projects, overlaps project discovery with linting, trims rule hot paths. Highly relevant for CryptoDuels large workspace. ([#1781](https://github.com/millionco/react-doctor/pull/1781))
- **Local `.use()` method FP fix** (#1801): stops reporting local service `.use()` methods as React hooks. Preserves diagnostics for React namespace calls (including aliases and CommonJS imports). **Directly relevant to CryptoDuels Playwright `use` callback FP** — the detector previously confused Playwright fixture's `use` param with React's `use()` hook. May further reduce the Playwright FP suppression need. ([#1801](https://github.com/millionco/react-doctor/pull/1801))
- **Rule cleanup: 33 retired, 26 opt-in** (#1802): retires 33 low-value rule IDs (kept as silent compatibility entries). Makes 26 cleanup, migration, performance, and security-review rules opt-in. Default scans no longer report these as defects. Expected to improve production-health scores without loss of meaningful coverage. Existing rule configs still load. ([#1802](https://github.com/millionco/react-doctor/pull/1802))
- **Skip non-JSX TS files** (#1776): skips `.ts`/`.mts`/`.cts` and declaration files before applying JSX duplication analysis budgets, preventing large generated type files from making the maintainability scan incomplete. ([#1776](https://github.com/millionco/react-doctor/pull/1776))
- **Runtime trace timeout** (#1753): increases runtime trace finalization timeout from 10 to 60 seconds for longer recording sessions. Not operationally relevant for CryptoDuels. ([#1753](https://github.com/millionco/react-doctor/pull/1753))

**v0.9.17 (Oct 5 2026)** — false new findings fix in `--baseline` and `--scope changed`:
- **Baseline / scope changed fix** (#1890): fixes false new findings in `--baseline` and `--scope changed` modes after code formatting or non-significant edits. Compares finding counts per file+rule using fingerprints, messages, and Git line shifts; skips location matching when counts don't increase; applies config filters portably to baseline findings; rejects reports with source-dependent filter settings that are incompatible (regenerate base reports with current version/settings). **Directly relevant to CryptoDuels**: prevents spurious score drops on pre-commit CI when formatting changes cause line-shift-only diffs. Also: oxlint-plugin-react-doctor@0.9.17. ([#1890](https://github.com/millionco/react-doctor/pull/1890))

**v0.9.23 (Nov 13 2026)** — duplicate-JSX budget, opt-in security rules, oxlint suppression isolation, TanStack Table v9 + React Compiler:
- **Bounded duplicate-JSX analysis** (#2439): la detección de JSX duplicado se corta con un presupuesto global de 500 000 nodos por defecto, y al agotarse emite una sola razón global en vez de errores repetidos por archivo siguiendo a parsear. Relevante en el monorepo: el scan de `apps/web` arrastra muchos archivos y antes podía quedarse sin completar ese análisis. ([#2439](https://github.com/millionco/react-doctor/pull/2439))
- **Opt-in security rules honoured in every inspect scan** (#2437): las reglas de security scan configuradas explícitamente se ejecutan y respetan su severidad en los modos synchronous, cooperative y normal. Si hay reglas de seguridad opt-in activadas, ahora cuentan de verdad para el score; si no las hay, nada cambia. ([#2437](https://github.com/millionco/react-doctor/pull/2437))
- **oxlint bulk suppressions no longer swallow react-doctor findings** (#2438): las suppressions masivas del proyecto dejan de tirar findings de react-doctor y de romper el lint pass, preservando la selección de archivos e ignore patterns del proyecto. ([#2438](https://github.com/millionco/react-doctor/pull/2438))
- **Unknown bundled rule IDs warn** (#2438): un `rules.<id>` del config que no corresponda a ninguna regla empaquetada ahora avisa en stderr (`config field "rules.<id>" is not a known bundled rule`). Solo aplica a `rules.*`: un `ignore.rules` con IDs muertos sigue en silencio. ([#2438](https://github.com/millionco/react-doctor/pull/2438))
- **TanStack Table v9 respects React Compiler memoization** (#2436): `tanstack-table-no-unstable-data-or-columns` deja de reportar `data`/`columns` reconstruidos cuando la llamada es `useTable` (v9), el proyecto tiene capacidad `react-compiler` y no hay `use no memo`. El blanket exemption se descartó a propósito para no silenciar `useReactTable` (v8), que sigue reportándose. Verificado también en el artefacto publicado: el guard vive en `oxlint-plugin-react-doctor@0.9.23`. ([#2436](https://github.com/millionco/react-doctor/pull/2436))
- **effect-needs-cleanup en funciones async nombradas** (`oxlint-plugin-react-doctor@0.9.23`): reporta un timer creado **después de un `await`** dentro de una función async lanzada por `useEffect` cuando no hay guard de lifecycle local (`const load = async () => { await fetch(u); timer = setTimeout(...) }; void load()`). El cleanup puede correr antes de que el timer exista, así que limpiar el handle almacenado no lo libera. Un timer creado antes del primer `await`, o detrás de un guard que el cleanup invalida, sigue aceptado. ([release](https://github.com/millionco/react-doctor/releases))
- **Tailwind custom transitions** (`oxlint-plugin-react-doctor@0.9.23`): deja de inferir `transition: all` desde utilidades custom de transición de Tailwind sin resolver acompañadas de un duration — menos falsos positivos con tokens `@theme` de Tailwind v4, que es como los escribe CryptoDuels. También acepta variantes ASCII de mayúsculas en el `type` de `<button>` y evita el FP de `effect-needs-cleanup` con `useNavigation()` renombrado (React Navigation, N/A aquí). ([release](https://github.com/millionco/react-doctor/releases))

**v0.9.22 (Nov 2026)** — security scan cleanup and ESLint plugin pin:
- **Skip `.open-next/` in security scan**: ignores `.open-next/` directory in security scans (irrelevant for CryptoDuels — Vercel-specific build output). ([release notes](https://github.com/millionco/react-doctor/releases))
- **Pin `eslint-plugin-react-hooks` 7.1.1**: stabilizes `react-hooks-js/*` diagnostics by pinning the ESLint plugin version, avoiding FP churn from upstream ESLint plugin upgrades. ([release notes](https://github.com/millionco/react-doctor/releases))

**v0.9.13 (Sep 2 2026)** — capability-gated component rules, cleanup diagnostics, interactive URL scan:
- **shadcn/Radix/Base UI/React Aria/TanStack capability rules** (#1654): new component-composition and correctness rules behind six project capabilities (`shadcn` from `components.json`; the rest from package dependencies). CryptoDuels-relevant: shadcn Dialog/Sheet/AlertDialog/Drawer surfaces with no title or accessible name, unlabeled icon-sized Buttons, FormItem without FormLabel, raw Input/Textarea/Button inside InputGroup (should use InputGroupInput/InputGroupTextarea/InputGroupAddon), cmdk command items with presence-only `data-[selected]:`/`data-[disabled]:` variants (cmdk renders `"true"`/`"false"`), TanStack Form `handleSubmit` without `event.preventDefault()`, Tabs triggers inside root without list part, TanStack Table inline array `data`/`columns` identity rebuilds, TanStack Virtual `measureElement` without `data-index`. ([#1654](https://github.com/millionco/react-doctor/pull/1654))
- **React cleanup diagnostics** (#1624): makes React cleanup a first-class diagnostic — reports complex React functions and repeated JSX composition. Removes separate Deslop packages, experimental language server, and IDE extensions. ([#1624](https://github.com/millionco/react-doctor/pull/1624))
- **Interactive URL scan and /performance skill** (#1653): records Chrome DevTools traces, flashes live component render outlines, returns agent-readable React performance context. ([#1653](https://github.com/millionco/react-doctor/pull/1653))
- **Workspace project discovery expansion** (#1646): includes standalone Three.js, React framework packages, Remotion, and R3F ecosystem in automatic workspace discovery. Not applicable to CryptoDuels (no Three.js). Also: keeps score header intact in narrow split views, invalidates stale scan results when rule implementations change. ([#1646](https://github.com/millionco/react-doctor/pull/1646))
- **Agent hooks consolidation** (#1650): runs installed Claude Code and Cursor hooks once at end of agent turn, includes untracked files in changed-file scan, auto-migrates per-tool hooks. ([#1650](https://github.com/millionco/react-doctor/pull/1650))
- **Source file paths as CLI args** (#1746): accept source file paths as positional CLI arguments. ([#1746](https://github.com/millionco/react-doctor/pull/1746))
- **Derived-state detection** (#1663): preserves derived-state detection through transparent TypeScript wrappers, improves repeated effect analysis and deeply nested JSX performance. ([#1663](https://github.com/millionco/react-doctor/pull/1663))
- **FP fixes**: `js-set-map-lookups` false positives for substring checks on global `String` constructor values (#1734), `rn-no-raw-text` false positives in components returning only `<fbt>`/`<fbs>` elements (#1730, #1723), multi-project scans recommending GitHub Actions when root workflow already configured (#1697), Oxc parser/ Oxlint runtime upgrade with broken JS plugin hard-fail preservation (#1651), narrow terminal score header integrity (#1646).
- **bippy added** as runtime dependency (enables deeper React internals inspection).
- **Lint config preservation** (#1695): preserves plugin settings when react-doctor adopts an existing lint config.
- **CI workflow pin recommendation** (#1688): generated GitHub Actions workflows now explain how to pin the action to an immutable commit SHA.

**v0.9.12 (Aug 13 2026)** — framework detection, no-multi-comp fix, dependency reduction:
- **Framework detection expansion** (#1643): recognizes every detected framework and library capability as a supported scan target, including plain Three.js projects and React-backed frameworks without direct React declarations. Not applicable to CryptoDuels (no Three.js). ([#1643](https://github.com/millionco/react-doctor/pull/1643))
- **no-multi-comp fidelity** (#1641): makes `react-doctor/no-multi-comp` faithfully enforce Oxlint's one-component-per-file contract, preserving lower-noise default. ([#1641](https://github.com/millionco/react-doctor/pull/1641))
- **Dependency reduction** (#1632): replaces narrow code-frame and terminal-symbol helpers with local implementations, reducing CLI deps. ([#1632](https://github.com/millionco/react-doctor/pull/1632))
- **Oxc upgrade** (#1617): upgrades the Oxc toolchain to latest releases. ([#1617](https://github.com/millionco/react-doctor/pull/1617))
- **Astro crash fix** (#1636): avoids crash when oxlint emits code-less diagnostic while scanning Astro files. ([#1636](https://github.com/millionco/react-doctor/pull/1636))
- **Staged scan fix** (#1622): ignores Git-ignored config files when checking staged scan snapshot divergence. ([#1622](https://github.com/millionco/react-doctor/pull/1622))
- **Fix prompt restore** (#1623): restores the option to copy the full fix prompt from the interactive report. ([#1623](https://github.com/millionco/react-doctor/pull/1623))

**v0.9.11 (Aug 9 2026)** — cleanup ownership, invalidation guards, retained callback lifecycles:
- **Cleanup ownership** (#1615): recognizes cleanup ownership, invalidation guards, and retained callback lifecycles in real-world timer and subscription patterns without hiding mismatched or unowned resources. Improves `effect-needs-cleanup` accuracy. ([#1615](https://github.com/millionco/react-doctor/pull/1615))

**v0.9.10 (Aug 9 2026)** — telemetry switch Sentry → Axiom:
- **Telemetry migration** (#1610): traces and metrics moved from Sentry to Axiom. Sentry keeps crash reporting (source-map symbolication, issue grouping, and quotable event ids have no Axiom equivalent — so error reports are unchanged, and the JSON report's `sentryEventId` field keeps its meaning). Two user-visible changes: `--debug` now prints the run's Axiom trace id (crash reports carry the same id as a tag, so one id resolves in both backends), and `REACT_DOCTOR_NO_TELEMETRY` is now honored by the CLI as well as the language server. `--no-score` and `--no-telemetry` are unchanged and still disable everything. ([#1610](https://github.com/millionco/react-doctor/pull/1610))

**v0.9.9 (Aug 8 2026)** — one-shot effect timer FP fix:
- **One-shot timer FP fix** (#1606): avoids reporting one-shot effect timers whose callbacks exit on a leading compound unmount guard. Reduces false positives for cleanup-effect patterns. ([#1606](https://github.com/millionco/react-doctor/pull/1606))

**v0.9.8 (Aug 8 2026)** — scan orchestration hardening, React Bench FP fixes:
- **Scan orchestration** (#1590): hardens scan orchestration and cache persistence, modernizes the Effect runtime, simplifies package boundaries and analyzers, shares cycle and suppression analysis, keeps workflow paths inside the repository, and removes unused internals. ([#1590](https://github.com/millionco/react-doctor/pull/1590))
- **React Bench FP fixes** (#1605): fixes false positives and false negatives across effect cleanup, fetch status, async ownership, loading state, timer refs, state updaters, and trusted KaTeX HTML analysis. ([#1605](https://github.com/millionco/react-doctor/pull/1605))

**v0.9.7 (Aug 8 2026)** — React Bench FP fixes, History mutations, prop callbacks in state updaters:
- **React Bench FP fixes** (#1601): fixes false positives in async cancellation, fetch status validation, lifecycle cleanup, timer ownership, request ownership, and trusted KaTeX provenance. Also detects History mutations and prop callback calls inside state updater functions. ([#1601](https://github.com/millionco/react-doctor/pull/1601))

**v0.9.5 (Aug 5 2026)** — Bun/pnpm crash fix, Ink bundled React, legacy renderer removed:
- **Bun/pnpm crash fix** (#1572): prevents interactive-report crashes under Bun and pnpm, hardens project and config discovery against cyclic or inaccessible inputs, handles operational failures without reporting product crashes. ([#1572](https://github.com/millionco/react-doctor/pull/1572))
- **Ink bundled React runtime** (#1574): bundles the interactive Ink renderer with its own React runtime so scans cannot load a missing or incompatible React version from the inspected project. ([#1574](https://github.com/millionco/react-doctor/pull/1574))
- **Legacy renderer removed** (#1580): removes the legacy terminal renderer while preserving concise headless output for CI, pipes, staged hooks, score, JSON, and diagnostic dumps. ([#1580](https://github.com/millionco/react-doctor/pull/1580))
- **Zustand FP fix** (#1576): avoids reporting callbacks passed to destructured Zustand imperative store methods as fresh-reference selectors. ([#1576](https://github.com/millionco/react-doctor/pull/1576))

**v0.9.4 (Aug 4 2026)** — interactive report (TUI), performance overhaul, new effect rules, CI/CD config:
- **Interactive report as default** (#1542): the interactive report is now the default in supported terminals, preserving the existing renderer for CI, pipes, older Node versions, and machine-readable or scoped output modes. Report improvements: stable score and action menu, responsive details, clickable links, guided GitHub Actions setup, and agent handoff. ([#1542](https://github.com/millionco/react-doctor/pull/1542))
- **Performance overhaul for large workspaces** (#1549): reduces TUI redraws, cooperatively enumerates source files, excludes source explicitly marked generated or vendored, precomputes workspace project file counts in one pass, reuses source listings for configured ignores, reuses repository cache fingerprints across workspace projects, runs root-owned dead-code analysis once instead of per-child-project, sizes that shared pass from the full workspace tree, balances lint batches, detects cross-file renderer capabilities once before workers start, skips unnecessary whole-project source indexes, caps automatic lint parallelism before its contention cliff, removes redundant binding-marker work from semantic analysis, lowers lint subprocess priority so foreground apps remain responsive. Also: removes implicit lint and whole-scan deadlines while enforcing explicit deadlines on subprocesses, preserves partial security findings, lists queued projects skipped at deadline, shows every incomplete-result warning, retries scores after contended workspace pool settles, terminates every subprocess and clears TUI on quit/cancellation, suppresses Browserslist warnings, memoizes module-resolution filesystem probes, path-compresses config lookup walks, bounds recursive helper analysis, indexes repeated class-member lookups, visits each alias binding once, uses disposable terminal screen for project selection, labels workspace indexing immediately, smooths scan progress spinner, wraps long score fallbacks within terminal, mislabels incomplete analysis correctly, disables every cache layer for `--no-cache`, keeps precomputed project counts accurate across discovery-cache hits, fixes command literals triggering imported-metadata security findings, suppresses extensionless module paths producing unused-file findings. ([#1549](https://github.com/millionco/react-doctor/pull/1549))
- **New effect diagnostics** (#1545, #1562, #1563, #1556): detects local state chains isolated from effect's external resource cleanup path; opt-in diagnostic for effects that let externally controlled selection changes move focus; opt-in diagnostic for stale-request guards backed by passively synchronized owner refs; detects stale async responses that clear error state owned by a newer request. ([#1545](https://github.com/millionco/react-doctor/pull/1545), [#1562](https://github.com/millionco/react-doctor/pull/1562), [#1563](https://github.com/millionco/react-doctor/pull/1563), [#1556](https://github.com/millionco/react-doctor/pull/1556))
- **Effect cleanup scaling** (#1568, #1564, #1559): effect cleanup analysis scales linearly across files with many retained timer and listener callbacks; recognizes callable subscription disposers, exhaustive disposer collections, and guarded effect-local timer cleanup paths; recognizes callable listener disposers, exhaustive cleanup of mapped subscription collections, and guarded timers owned by effect-local helpers. ([#1568](https://github.com/millionco/react-doctor/pull/1568), [#1564](https://github.com/millionco/react-doctor/pull/1564), [#1559](https://github.com/millionco/react-doctor/pull/1559))
- **Accessibility: symbol-only controls** (#1554): reports symbol-only controls that lack a meaningful accessible name. ([#1554](https://github.com/millionco/react-doctor/pull/1554))
- **Image layout detection** (#1550): recognizes image layout space reserved by imported CSS dimensions, aspect ratios, and definite parent sizing. ([#1550](https://github.com/millionco/react-doctor/pull/1550))
- **Three.js/R3F instanced mesh rules** (#1560): new rules recommending instanced meshes for repeated meshes sharing geometry and material. Not applicable to CryptoDuels (no Three.js in games). ([#1560](https://github.com/millionco/react-doctor/pull/1560))
- **CI/CD workflow config system**: new `react-doctor.config.ts` (replaces deprecated `react-doctor.config.json`). Full configuration guide at https://react.doctor/docs/configuration/config-files. New `react-doctor rules list/explain/disable/set/category/ignore-tag` CLI commands. New GitHub Actions integration with `millionco/react-doctor@v2` action (see `react.doctor/ci`). ([#1542](https://github.com/millionco/react-doctor/pull/1542))
- **React Bench performance fixes**: benchmark-confirmed false positives in dependency, key, fetch, serialization, and effect rules; detects request-scoped async ownership races and render-controlling mount state initialization. ([#1555](https://github.com/millionco/react-doctor/pull/1555))

### 0.8.x changelog — test/story separation, transform evidence, untracked TS emit

**v0.8.1 (Jul 20 2026)** — test/story route preservation: routes named "test" or "tests" are now preserved in production path detection instead of being excluded. Bug fix in 0.8.0 where they were incorrectly filtered.

**v0.8.0 (Jul 18 2026)** — test/story file separation, transform evidence, untracked TS emit exclusion:
- **Test/story file exclusion from production-health**: diagnostics on test files (`*.test.*`, `*.spec.*`) and story files (`*.stories.*`) are now excluded from the production-health score by default. 0.8.0 documentaba `--include-test-stories` para volver a incluirlos, pero **ese flag ya no existe** en 0.9.22/0.9.23 (no aparece en el tarball publicado ni en el flag table del skill que embarca el paquete): no lo invoques, fallaría como opción desconocida.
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

v0.9.x major changes: config system migrated to `doctor.config.*` format (JSON `react-doctor.config.json` still works as deprecated alias). Interactive TUI report is now default in supported terminals. Design rules moved from general to opt-in (v0.9.1), so the production-health score will likely increase — run `pnpm dlx react-doctor@latest apps/web --verbose --score` to verify the new baseline. The `react-doctor design [directory]` command can still run a focused design audit when desired.

## Source

Base: [millionco/react-doctor](https://github.com/millionco/react-doctor) (MIT, by Aiden Bai).

### Two version numbers — they mean different things

| Field | Current | What it tracks |
|-------|---------|----------------|
| `upstream: millionco/react-doctor@0.9.23` | **0.9.23** (latest) | npm package version (the binary `pnpm dlx react-doctor@latest` downloads). 0.9.x adds: Ink TUI (`react-doctor experimental-tui`), React Native diagnostics (not applicable), Three.js/WebGL diagnostics via R3F (not applicable), 38 React Router diagnostics (not applicable), 100+ design-quality lint rules all made opt-in in general scans (v0.9.1), `react-doctor design` focused UI audit command, Tailwind v4 capability gating (CryptoDuels uses Tailwind 4.2.4 — rules active; see 4.3 deprecation note below), TanStack Start detection, GLSL shader diagnostics, HTML script block scanning, and `require.resolve` React Compiler detection. 0.9.4 adds: interactive TUI report as default, performance overhaul for large workspaces, new effect diagnostics (stale async responses, local state chains, stale-request guards, focus movement), effect cleanup scaling (linear across files with many timers/listeners), Accessibility: symbol-only controls, Image layout detection, CI/CD workflow integration (`react-doctor.config.*` format), new `react-doctor rules list/explain/disable/set/category` CLI commands, Three.js/R3F instanced mesh rules (not applicable), React Bench FP fixes. 0.9.5 adds: Bun/pnpm crash fix, Ink bundled React runtime, legacy renderer removed, Zustand FP fix. 0.9.7 adds: React Bench FP fixes (async cancellation, fetch status, lifecycle, timer/ownership, History mutations, prop callbacks in state updaters). 0.9.8 adds: scan orchestration hardening, Effect runtime modernization, shared suppression analysis, React Bench multi-area FP fixes. 0.9.9 adds: one-shot effect timer FP fix. 0.9.10 adds: telemetry switch Sentry → Axiom, `REACT_DOCTOR_NO_TELEMETRY` honored by CLI. 0.9.11 adds: cleanup ownership recognition, invalidation guards, retained callback lifecycles. 0.9.12 adds: framework detection expansion (plain Three.js, React-backed frameworks without direct React declarations), no-multi-comp fidelity fix (faithfully enforces Oxlint one-component-per-file), dependency reduction (local code-frame/terminal-symbol helpers), Oxc upgrade, Astro crash fix, staged scan config fix, fix prompt restore. 0.9.13 adds: **shadcn/Radix/Base UI/React Aria/TanStack capability rules** (CryptoDuels uses shadcn - these rules are active), **React cleanup diagnostics** (complex functions, repeated JSX composition), interactive URL scan + /performance skill, workspace project discovery expansion, agent hooks consolidation, source file paths as CLI args, derived-state detection through TS wrappers, bippy runtime dependency, lint config preservation. 0.9.14 adds: **oxlint 1.81 / oxc-parser 0.148 upgrade** (#1783), **Vite React compiler detection** (not applicable), **monorepo nested workspace exclusion fix** (relevant for CryptoDuels), **2.4–5.5x faster large-repo performance** (#1781), **local `.use()` method FP fix** (#1801 — directly relevant to Playwright `use` FP), **33 low-value rules retired + 26 opt-in** (#1802 — expected score improvement), **non-JSX TS file skip** (#1776). 0.9.17 adds: **baseline / scope changed fix** (#1890 — prevents false new findings from formatting/line-shift diffs, relevant for pre-commit CI). 0.9.22 adds: **skip `.open-next/` in security scan** (irrelevant for CryptoDuels but keeps scan clean), **pin eslint-plugin-react-hooks 7.1.1** for stable `react-hooks-js/*` diagnostics. 0.9.23 adds: **duplicate-JSX acotado a 500k nodos** (#2439), **security-scan rules opt-in respetadas** (#2437), **oxlint bulk suppressions aisladas** (#2438), **aviso de rule IDs desconocidos en `rules.*`** (#2438), **TanStack Table v9 + React Compiler** (#2436), y en el plugin: `effect-needs-cleanup` para timers post-`await` + no inferir `transition: all` de utilidades Tailwind custom. Design rules moved from general to opt-in (v0.9.1) may increase production-health score. Interactive TUI as default in supported terminals. |
| `version: "1.2.0-cryptoduels.17"` | **1.2.0-cryptoduels.17** | Skill format contract version. La base upstream es el `version:` del SKILL.md que embarca el paquete: 0.9.23 trae `1.2.0` (el nuestro decía `1.0.0`, que era el de una release anterior). El sufijo `-cryptoduels.N` marca iteraciones de adaptación local; N sube en cada edición de este archivo. |

**No existe un fork publicado de react-doctor para CryptoDuels.** `1.x-cryptoduels.N` es el contador de este SKILL.md, no un paquete npm (no hay `@cryptoduels/react-doctor` ni `cryptoduels-react-doctor` en el registry) y `react-doctor` no figura en ningún `package.json` ni en `pnpm-lock.yaml` del repo. Lo que corre es **siempre la última release de upstream via `pnpm dlx`**, así que no hay delta fork↔upstream que documentar: el riesgo es que cada `dlx` baja la versión que exista ese día. Si algún día se quiere un pin reproducible, la vía es `--blocking` + `--baseline` o añadir `react-doctor` como devDependency del root con versión exacta, no un fork.

The CLI binary can keep iterating without bumping the skill format version; lo que sí mueve esa base es el `version:` del SKILL.md que embarca el paquete (0.9.23 trae `1.2.0`, con frontmatter `name`/`description`/`version` y ~77 líneas). **When the binary breaks something we care about**, that's an `upstream:` bump. **When we change the local SKILL.md content**, that's a `-cryptoduels.N` bump.

### Adaptations vs upstream

- `npx` → `pnpm dlx` (repo rule: pnpm only, no npm/yarn)
- Target path scoped to `apps/web` (Turborepo monorepo — `apps/worker` and `contracts/` not React)
- Score floor and tier triage matrix added
- False-positive suppressions documented (Playwright `use` callback)
- Cross-ref to `vercel-react-best-practices` skill for detailed rule explanations
- React Compiler 1.0 stable (shipped Oct 2025) — rules about manual memoization differ from pre-Compiler codebases
- Co-diagnosis with React Compiler (since 0.7.7): overlapping findings collapse to the most specific diagnostic per rule. This generally raises scores vs. pre-0.7.7 runs where both were reported independently.
- **Config system migration**: upstream migrated from `react-doctor.config.json` → `doctor.config.*` (`.ts`, `.js`, `.json`, etc.) in 0.9.4. JSON files use JSON5 (comments and trailing commas). `react-doctor.config.json` is a deprecated alias that still works. CryptoDuels still uses `react-doctor.config.json` — it works without changes. Upgrade path: create `doctor.config.json` or let `react-doctor rules set` create it. CLI commands `react-doctor rules list/explain/disable/set/category/ignore-tag` edit the config automatically.

If upstream releases v0.9.x or v1.x of the **CLI binary**, run `pnpm dlx react-doctor@latest install` in a scratch worktree and diff against this file before merging upstream changes — that's how we catch SKILL.md format changes (which would also bump the upstream `version:` field beyond `1.0.0`).

**Post-0.1.x migration**: v0.7.x adds ~15 new rules and reclassifies severities, retires `no-cascading-set-state`, and introduces co-diagnosis with React Compiler. After updating the upstream version, run a full audit (`pnpm dlx react-doctor@latest apps/web --verbose`) to identify new findings, then adjust the score floor and tier triage if needed. **Post-0.8.x migration**: test/story file exclusion may raise the score — verify with `--score` before adjusting the floor. **Post-0.9.x migration**: design rules moved from general to opt-in (v0.9.1), so the production-health score will likely increase — run `pnpm dlx react-doctor@latest apps/web --verbose --score` to verify the new baseline. The `react-doctor design [directory]` command can still run a focused design audit when desired. Interactive TUI is now default in supported terminals (headless output preserved for CI). **Post-0.9.14 migration**: 33 low-value rules retired and 26 made opt-in — expected score bump without loss of meaningful coverage. Local `.use()` method FP fix (#1801) may reduce need for Playwright `use` FP suppression in `react-doctor.config.json`. Run `pnpm dlx react-doctor@latest apps/web --verbose --score` after upgrade to verify new baseline. Monorepo nested workspace fix (#1780) may also surface score improvements.

**Post-0.9.17 migration**: baseline / scope changed fix (#1890) prevents false new findings from formatting/line-shift diffs — may improve scores on pre-commit CI scans after code formatting. **Behavior change**: location-matching now uses count-based comparison (fingerprints + messages + Git line shifts) instead of exact positions. If CI baseline reports look different, regenerate base reports with the current version (`react-doctor rules set` or `react-doctor rules disable`). Run `pnpm dlx react-doctor@latest apps/web --verbose --score` to verify.

**Post-0.9.22 migration**: 0.9.22 skips `.open-next/` in security scan and pins `eslint-plugin-react-hooks` 7.1.1. Impacto real en CryptoDuels: no hay `.open-next/`; y **sí hay ESLint config** (`apps/web/eslint.config.mjs`, `eslint-config-next/core-web-vitals`), así que el pin sí fija la versión del plugin que se co-diagnostica. Run `pnpm dlx react-doctor@latest apps/web --verbose --score` after upgrade to confirm no changes.

**Post-0.9.23 migration**: tres cosas pueden mover el score o el ruido, ninguna rompe el config actual (`react-doctor.config.json` se sigue leyendo como alias deprecado, ya documentado en el loader 0.9.23). (1) Si hay reglas de security opt-in activadas, #2437 hace que por fin cuenten — revisa el score antes de achacarlo al código. (2) #2439 evita que el análisis de JSX duplicado quede incompleto en `apps/web`, así que puede aparecer algún finding que antes no se llegaba a emitir. (3) **Higiene de config**: `apps/web/react-doctor.config.json` ignora dos IDs que no existen en el bundle 0.9.22/0.9.23 — `react-hooks-js/todo` y `react-doctor/react-compiler-destructure-method` (verificado sobre los tarballs publicados; el set de rule IDs es idéntico entre 0.9.22 y 0.9.23, así que son muertos preexistentes). Son supresiones no-op: no rompen nada, pero tampoco suprimen nada. Confírmalo con `pnpm dlx react-doctor@latest rules list | grep -E 'react-compiler-destructure|hooks-js/todo'` y bórralas si no salen. El aviso nuevo de #2438 **no** las señala: solo mira `rules.*`, no `ignore.rules`. Run `pnpm dlx react-doctor@latest apps/web --verbose --score` after upgrade to confirm the new baseline.

## When to run

| Trigger | Command |
|---------|---------|
| **After edits to `apps/web/**/*.{ts,tsx}`** (default) | `pnpm dlx react-doctor@latest apps/web --verbose --scope changed` |
| **Full audit** (cleanup pass, baseline reset) | `pnpm dlx react-doctor@latest apps/web --verbose` (default `--scope full`) |
| **Pre-commit hook / CI gate** (changed files only) | `pnpm dlx react-doctor@latest apps/web --staged --blocking error --no-telemetry` |
| **Score-only check** (cheap signal) | `pnpm dlx react-doctor@latest apps/web --score` |
| **Score with untracked files** (draft PRs, WIP branches) | `pnpm dlx react-doctor@latest apps/web --staged --include-untracked --score` |
| **Edits dentro de una función/hook** (exhaustive-deps en arrays sin tocar) | `pnpm dlx react-doctor@latest apps/web --verbose --scope contextual --base origin/main` |
| **Sólo líneas cambiadas** (ruido mínimo en PRs) | `pnpm dlx react-doctor@latest apps/web --verbose --scope lines` |
| **Diagnose specific finding** | `pnpm dlx react-doctor@latest apps/web --explain <file:line>` |
| **Rule management CLI** | `pnpm dlx react-doctor@latest rules list`, `rules explain <rule>`, `rules disable <rule>`, `rules set <rule> <severity>`, `rules category <name> <severity>`, `rules ignore-tag <tag>`, `rules why <file:line>` |
| **CI/CD setup** (GitHub Actions) | `pnpm dlx react-doctor@latest ci install` — writes `.github/workflows/react-doctor.yml` with `millionco/react-doctor@v2` action |

Do NOT run on `apps/worker` (Node.js, no React) nor `contracts/` (Solidity).

## GitHub Actions / CI integration (new in 0.9.4)

react-doctor can run as a GitHub Action to review every PR:

```yaml
# .github/workflows/react-doctor.yml
name: React Doctor
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
  push:
    branches: [main]
permissions:
  contents: read
  pull-requests: write
  issues: write
  statuses: write
concurrency:
  group: react-doctor-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  react-doctor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: millionco/react-doctor@v2
```

Monorepo subdirectory configuration:
```yaml
- uses: millionco/react-doctor@v2
  with:
    directory: apps/web
```

The Action reports findings without failing by default (`blocking: none`). Use `blocking: error` to fail the check on new errors, `blocking: warning` to fail on any new finding. Configure through CLI: `react-doctor ci config --blocking error`.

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
| **4 — Cosm\u00e9tico / idioms** | Architecture (design rules), Dead Code (knip), React 19 idioms | Stylistic / micro-opt | Last priority. Batch into a single mechanical PR. Do NOT block other work. |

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

**Invariante del repo (ahora alineado con 0.9.23)**: `apps/web/src/shared/ui/react-table-compiler-optout.test.ts` prohíbe `'use no memo'` en cualquier `.tsx` de producción que importe `@tanstack/react-table`. Eso es exactamente lo que necesita el fix #2436 de 0.9.23 para callar `tanstack-table-no-unstable-data-or-columns`: con `useTable` (v9), capacidad `react-compiler` y sin `use no memo`, el finding no se emite. Si algún día alguien añade el directive a `DataTable.tsx`, fallan **las dos cosas** a la vez (test y finding) — no lo arregles con `ignore.rules`.

Cuando el finding sí aparezca (p. ej. `useReactTable` v8 o un array pasado desde props), la recomendación del rule (“usa `useMemo` o `useState`”) choca con el resto del repo: aquí se resuelve **hoisteando a module scope, con `useState` inicial, o memoizando en el componente padre con el compiler**, nunca con `useMemo` manual (ver `vercel-react-best-practices` / `vercel-composition-patterns`).

### Config muerta conocida (`apps/web/react-doctor.config.json`)

Dos IDs ignorados no existen en el bundle 0.9.22/0.9.23 — set de rule IDs idéntico entre ambas releases, comprobado sobre los tarballs publicados ([0.9.23](https://registry.npmjs.org/react-doctor/-/react-doctor-0.9.23.tgz), [0.9.22](https://registry.npmjs.org/react-doctor/-/react-doctor-0.9.22.tgz)): `react-hooks-js/todo` y `react-doctor/react-compiler-destructure-method`. Son supresiones no-op — no fallan, no suprimen. El aviso de rule IDs desconocidos de 0.9.23 ([#2438](https://github.com/millionco/react-doctor/pull/2438)) **no** las delata porque solo mira `rules.*`, no `ignore.rules`. Verifica con `pnpm dlx react-doctor@latest rules list` antes de borrarlas: si el ID aparece, sácale el FP con override de archivos en lugar de dejarlo muerto.

### Debugging compiler issues
1. Add `"use no memo"` to isolate compiler vs correctness bug
2. Remove all manual memoization from the component
3. If bug persists → Rules of React violation (fix the code)
4. If bug disappears → compiler issue (report upstream with minimal repro)

Check compliance with `eslint-plugin-react-compiler` in development.

**Co-diagnosis note (react-doctor ≥ 0.7.7)**: When both react-doctor and React Compiler flag the same source location, only the most specific diagnostic survives, carrying the highest severity. This prevents double-reporting on the same line and means scores may look slightly higher than pre-0.7.7 scans.

## React 19 hooks — CryptoDuels patterns

### TanStack Query 5.105.x → 5.108.x (relevant for CryptoDuels)

- **5.108.0** es la última estable (17 nov 2026); el repo pide `^5.107.1`, así que entra en el próximo `pnpm install` sin cambios de código. ([release](https://github.com/TanStack/query/releases))
- **5.107.2**: los paquetes dejan de usar star exports y pasan a exports explícitos conservando la API pública — sin cambio de imports en `apps/web`. ([release](https://github.com/TanStack/query/releases))

- **5.105.0–5.105.3**: static queries without `data` no longer orphan after `invalidate`/`reset` — critical for config queries with `staleTime: 0`. ([#12497](https://github.com/TanStack/query/pull/12497))
- **5.105.2**: `isMutating`/`useIsMutating` count only `status: 'pending'` (ignores `error`/`success`); `shallowEqualObjects` compares only own keys. ([#12480](https://github.com/TanStack/query/pull/12480), [#10777](https://github.com/TanStack/query/pull/10777))
- **5.107.0**: stable timestamp on `select` errors prevents infinite render loops. ([#12540](https://github.com/TanStack/query/pull/12540))
- **5.107.1** es la última estable de la línea 5.107. (`@tanstack/solid-query@6.0.0-rc.x` es Solid-only y no aplica.) ([release](https://github.com/TanStack/query/releases/tag/release-2026-11-06-2304))
- **5.102.0**: `prefetchQuery`/`fetchQuery`/`prefetchInfiniteQuery`/`fetchInfiniteQuery` deprecated in favor of `queryClient.query()`/`infiniteQuery()`. Also removed `promise` property and experimental `beforeQuery`/`afterQuery` hooks. ([#10658](https://github.com/TanStack/query/pull/10658))

### Tailwind 4.3 deprecation (v4.3)

Tailwind 4.3 deprecates `start-*`/`end-*` in favor of `inset-s-*`/`inset-e-*` ([blog](https://tailwindcss.com/blog/tailwindcss-v4-3)). CryptoDuels pinnea **Tailwind 4.2.4** en `apps/web` (mientras `@tailwindcss/postcss` ya va en `^4.3.5`, y **4.3.5** es la última publicada) — no es urgente: ambas variantes conviven durante la deprecación. ([npm](https://www.npmjs.com/package/tailwindcss))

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

- **`vercel-react-best-practices`**: detailed explanations of ~70 Vercel-canonical rules with before/after code. **~35% of react-doctor rules have a 1:1 mapping**. When fixing a finding, read the matching rule file under `.pi/skills/vercel-react-best-practices/rules/`. Full mapping table: [`references/rule-mapping.md`](references/rule-mapping.md).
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

**If you only want Claude Code**: clean up afterwards with `rm -rf .agents .continue .factory .mcpjam .neovate .roo` (preserve only `.pi/skills/react-doctor/`).

Detail: [`references/known-issues.md`](references/known-issues.md).

## Tech notes — Bun/pnpm compatibility (0.9.5)

- Interactive reports crash under Bun and under pnpm due to project/config discovery issues. **For Bun projects**: react-doctor 0.9.5+ bundles the Ink TUI with its own React runtime — runs fine. **For pnpm workspaces**: also fixed. **For CI/pipes** (non-interactive): unaffected since headless output is used. CryptoDuels uses pnpm and is unaffected since CI runs use `--score`/`--json`/`--staged` (headless modes).

## Output contract

Full diagnostics dumped to a temp dir on every run (`react-doctor-<uuid>/`):

- `diagnostics.json` — structured machine-readable report
- `<rule>.txt` — one file per triggered rule with affected lines
- `knip--{exports,files,types}.txt` — dead-code findings

When reporting findings to the director, lead with: total issues, score delta vs baseline, Tier 1 errors (file:line + verdict per item), and a one-line summary per Tier 2 cluster. Do NOT dump the full diagnostic — read the rule files only when fixing.

Since v0.7.7, co-diagnosis with React Compiler means overlapping findings at the same file:line are merged into a single diagnostic. The surviving rule is the most specific. Previously (pre-0.7.7), both were emitted independently.

## ESLint plugin alternative (v0.1.0+)

Since v0.1.0, react-doctor exposes its rules as a native ESLint plugin (`react-doctor/eslint-plugin`). For inline IDE feedback (red squiggles in VS Code/Cursor) without `dlx` overhead per run.

**Tradeoff vs CLI**: gains DX, loses scoring + dead-code (knip). CryptoDuels **ya tiene ESLint** (`apps/web/eslint.config.mjs`, flat config con `eslint-config-next/core-web-vitals`, y `pnpm lint` corriendo `eslint .`), así que añadir el plugin es un cambio de config, no una adopción desde cero — pero el score sigue viviendo en el CLI. Detail: [`references/known-issues.md`](references/known-issues.md).

### eslint-plugin-react-hooks 7.x

Upstream `eslint-plugin-react-hooks` upgraded from 6.x → 7.1.1:

| Version | Key changes |
|---------|-------------|
| **7.1.0** | ESLint v10 support, `Skip compilation for non-React files` (performance), improved `set-state-in-effect` detection, improved ref validation, compiler reports all errors (not just first). |
| **7.1.1** | Backwards compatibility fix: re-added `component-hook-factories` rule accidentally removed in 7.1.0. |

CryptoDuels tiene ESLint config propio (`apps/web/eslint.config.mjs` + `eslint .` como `pnpm --filter web lint`), así que el pin 7.1.1 sí aplica: es la versión con la que se co-diagnostica `react-hooks-js/*`. react-doctor preserva la config adoptada (lint config preservation, #1695) y, desde 0.9.23, las bulk suppressions de oxlint del proyecto ya no tiran sus findings ni rompen el lint pass (#2438).

## Flag reference (essentials)

Full table including `--full`, `--why`, `--no-lint`, `--no-respect-inline-disables`, etc.: [`references/config-schema.md`](references/config-schema.md). Quick subset:

| Flag | Purpose |
|------|---------|
| `apps/web` | Scan target (monorepo subpath) |
| `--verbose` | Show affected files and line numbers per rule |
| `--diff [base]` | Only scan files changed vs base branch (default: `main`) |
| `--scope changed` | Forma que documenta upstream para “sólo lo introducido vs la rama base” (`--diff` sigue existiendo) |
| `--scope contextual` | Findings en funciones/elementos JSX/archivos modificados según cada regla (`exhaustive-deps` puede saltar en un array sin tocar si editas la llamada al hook) |
| `--scope lines` | Sólo líneas cambiadas |
| `--staged` | Only scan staged files (pre-commit hooks) |
| `--include-untracked` | Also scan untracked files (since v0.7.7, requires `--staged` or `--diff`) |
| `--score` | Output only the numeric score |
| `--blocking <level>` | `error` (default) / `warning` / `none` — nivel que falla CI. Sustituye a `--fail-on` |
| `--fail-on <level>` | **Deprecado** (alias oculto de `--blocking`). Sigue funcionando, no lo uses en docs nuevos |
| `--warning-exit-code <2-255>` | Exit code propio para warnings no bloqueantes (GitLab `allow_failure: { exit_codes: 123 }`) |
| `--explain <file:line>` | Diagnose why a specific rule fired |
| `--baseline <report.json>` | Comparar contra un scan `--json` guardado y reportar sólo findings nuevos |
| `--no-telemetry` | Desactiva telemetría y share URL. **Sustituye a `--offline`**, que ya no existe |
| `--respect-inline-disables` | **No existe como flag positivo**: respecto inline es el default; el flag real es `--no-respect-inline-disables` (audit mode) |
| `--include-test-stories` | **Eliminado**: no está en 0.9.22/0.9.23. Si aparece en un comando viejo, bórralo |
| `--json` | Single JSON report (silences stdout chatter) |
| `--why` | Explain why a rule fired at a location (same family as `--explain`) |

New in 0.9.4 — **Rule management CLI** (replaces manual config edits):

| Command | Purpose |
|---------|---------|
| `react-doctor rules list` | List all rules with severity and tags |
| `react-doctor rules explain <rule>` | Explain what a rule does |
| `react-doctor rules disable <rule>` | Disable a rule in config |
| `react-doctor rules set <rule> <severity>` | Set rule severity (error/warn/off) |
| `react-doctor rules category <name> <severity>` | Set category severity |
| `react-doctor rules ignore-tag <tag>` | Disable rules by tag |
| `react-doctor rules why <file:line>` | Explain why a rule fired on specific code |

Full upstream docs: https://react.doctor/docs

## Config system migration (0.9.4+)

Upstream migrated from `react-doctor.config.json` → `doctor.config.*` format. The old `react-doctor.config.json` still works as a **deprecated alias** — no breaking change.

- Supported formats: `.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`, `.json`, `.jsonc`
- JSON uses JSON5 (comments and trailing commas allowed)
- `$schema` autocomplete: `"https://react.doctor/schema/config.json"`

New config system:
- Supports `.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`, `.json`, `.jsonc`
- JSON uses JSON5 (comments and trailing commas allowed)
- Use `react-doctor rules set/list/explain/disable/category` to manage via CLI
- Config file auto-created with `$schema: "https://react.doctor/schema/config.json"` for editor autocomplete

`doctor.config.ts` example:
```ts
import { defineConfig } from "react-doctor/api";
export default defineConfig({
  ignore: {
    rules: ["react-doctor/no-danger"],
    files: ["src/generated/**"],
  },
  rules: {
    "react-doctor/no-array-index-as-key": "error",
  },
  supplyChain: { enabled: true, minScore: 50 },
});
```

`doctor.config.json` example:
```json
{
  "$schema": "https://react.doctor/schema/config.json",
  "ignore": {
    "rules": ["react-doctor/no-danger"],
    "overrides": [
      { "files": ["components/search/HighlightedSnippet.tsx"], "rules": ["react-doctor/no-danger"] }
    ]
  },
  "rules": { "react-doctor/no-array-index-as-key": "error" },
  "categories": { "Maintainability": "warn" },
  "supplies": { "supplyChain": { "enabled": true, "minScore": 50, "severity": "error" } }
}
```

CryptoDuels still uses `react-doctor.config.json` — it works without changes. Migration to `doctor.config.*` is recommended when doing manual config edits.

Nota de schema: el loader reconoce `react-doctor.config.json` como alias deprecado y también acepta una clave `reactDoctor` en `package.json`; el `$schema` que escribe 0.9.23 es `https://react.doctor/schema/config.json`, mientras el archivo del repo apunta a `https://www.react.doctor/schema.json`. Si tocas el config a mano, usa la ruta canónica para tener autocompletado del formato actual.

## References

| File | Use when |
|------|----------|
| [`references/rule-mapping.md`](references/rule-mapping.md) | Mapping a finding to `vercel-react-best-practices` rule for detailed fix |
| [`references/config-schema.md`](references/config-schema.md) | Writing/updating config, env vars, CLI flags (legacy format) |
| [`references/known-issues.md`](references/known-issues.md) | Hitting a gotcha (monorepo, Windows paths, telemetry, ESLint plugin migration) |
| `references/rules.yaml` | Verifiable rules consumed by `verify-skills` |

(End of file - estimated ~380 lines)
