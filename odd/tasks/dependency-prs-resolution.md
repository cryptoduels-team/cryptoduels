# Dependency PR resolution

Feature: `dependency-prs-resolution` · 5 open PRs (4 dependabot + 1 gate fix) · ramp: tests first where behavior exists.

## Specs

- **S1** — "resuelve los siguientes PR para actualizar dependencias" = PR #1576 (56 minor/patch), #1539 (foundry-toolchain 1.9.2), #1525 (motion 14.6.0), #1524 (tsup 9.0.0) must end with their CI gates green on their own branch, not with a red gate inherited from `main`.
- **S2** — "Aplica siempre mejores prácticas y estándares de la industria": no `--no-verify`, no silencing a gate; fix root causes; overrides stay range-scoped and must not sit below a manifest range (`docs/dependencies.md`, Engram #5433); one concern per branch/PR; every dependency decision that changes a documented pin updates `docs/product/STACK.md` (F) and `docs/dependencies.md` (F).
- **S3** — "Cierra los PR cuando los tengas resueltos, salvo que haya algo crítico que preguntarme": merge only after the branch's gates pass; stop and ask for any finding in the high-risk list of the ODD Task Size section that cannot be proven safe with the local gates (contracts, funds, auth, effect runtime on fund-adjacent paths).

## Tasks

| ID | Spec | Route | Commit |
|----|------|-------|--------|
| T1 | S1,S2 | inline: raise `seroval` floor, range-scope `glob@13.0.6` to `^14.0.2` (pulls minimatch ^11), verify `pnpm audit --prod` + web build | `fix/deps-prod-audit-advisories` |
| T2 | S1 | inline: rebase #1539 on main, run workflows-lint + contracts gates | #1539 |
| T3 | S1 | inline: rebase #1524, worker build with tsup 9 | #1524 |
| T4 | S1 | inline: rebase #1525, migrate motion 13 → 14 call sites, web tests | #1525 |
| T5 | S1,S2 | inline: rebase #1576, biome new-rule errors, effect 4.1.0, viem 2.57.x, hardhat 3.21/rocketh 0.26 | #1576 |
| T6 | S2 | inline: update `docs/product/STACK.md` + `docs/dependencies.md` pins | with T5 |
| T7 | S3 | inline: merge in dependency order, verify `main` green | merge |

## Log

- **L1** (verbatim, director): "resuelve los siguientes PR para actualizar dependencias. Aplica siempre mejores prácticas y estándares de la industria. Cierra los PR cuando los tengas resueltos, salvo que haya algo crítico que preguntarme"
- **L2** (evidence, 2026-11-01): open PRs are #1576, #1539, #1525, #1524. All four fail `Security Audit`; PR #1524 fails nothing else.
- **L3** (evidence, 2026-11-01): reproduced on `main` locally — `pnpm audit --prod --audit-level moderate` reports 4 moderate prod advisories: seroval GHSA-f86p-h4j2-7qgj (<1.6.11) + GHSA-9wx9-5pv9-3349 (<1.6.10), minimatch GHSA-g3hv-75wg-m249 (<11.0.1), glob GHSA-3g3m-2fjr-6pw4 (<=14.0.1). All via `apps/web`: `@tanstack/react-query-devtools` → solid-js → seroval, and `@serwist/next` / `@serwist/build` → `glob: 13.0.6` (exact pin upstream).
- **L4** (decision, 2026-11-01): `glob` 14.0.2 depends on `minimatch ^11.0.0`, so one range-scoped override for the serwist pin fixes both glob and minimatch. Scoping to `glob@13.0.6` leaves graph-cli's `glob@11.1.0` and the existing `glob@>=11.0.0 <11.1.0` override untouched.
- **L5** (evidence, 2026-11-01): PR #1576 bumps `effect` from `4.0.0-rc.115` to `4.1.0` (stable). ADR-0009's own constraint is "Review: Q3/Q4 2026 when 4.0 stable ships", so this needs the effect-based worker files verified before it lands.
- **L6** (evidence, 2026-11-01): both gate repairs merged on their own branches: #1579 (squash `900979f8`) closes the four prod advisories, #1580 (squash `37f7e4ad`) clears the actionlint SC2016. Each had every check green before merge.
- **L7** (evidence, 2026-11-01): #1539 (foundry-toolchain 1.9.2, squash `c858b250`), #1525 (motion 14.8.0, squash `5864cba0`) and #1524 (tsup 9.0.0, squash `361e274b`) merged green. tsup 9 has no PR-side gate because the worker bundle is only built by the BDD sweep, so it was verified by hand: `pnpm --filter worker build` succeeds on the new entry points.
- **L8** (decision, 2026-11-01): biome 2.6.4 promotes `noComponentHookFactories` and produces 32 errors. Not landed yet — see L10.
- **L9** (decision, 2026-11-01): the doc gate was red on `main` before this work (`compliance.md`, `HOOKS-INVENTORY.md` index dates behind their last commit, left by #1578). Repaired alongside the STACK.md reread; reported to the director as unrelated.
- **L10** (decision, 2026-11-01): `scripts/hooks/check-new-deps.mjs` blocks any resolution younger than 7 days. 17 of #1576's resolutions are 2–4 days old (viem 2.57.x, effect 4.1.0, hardhat 3.21.x, hardhat-deploy 2.3.0, rocketh 0.26.x, @rocketh/*, @biomejs/biome 2.6.4, jose 6.2.14, ws 8.22.x, three @tanstack packages). Rather than write 19 exception entries, the batch was split: #1581 carries the 49 mature bumps and supersedes #1576, the rest return with dependabot between 2026-11-04 and 2026-11-05. `effect` 4.1.0 gets its own PR then, which is also where ADR-0009's review belongs.
- **L11** (evidence, 2026-11-01): #1581 verified locally — type-check 5/5, web 2362 tests, worker 2922 tests, contracts 710 tests, web production build, worker `tsup` bundle, biome 0 errors, `pnpm audit --prod` clean, freshness gate silent.
