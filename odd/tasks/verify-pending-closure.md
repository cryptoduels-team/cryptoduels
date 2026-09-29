# Feature: verify-pending-closure

## Goal
Close every remaining PENDING checkbox in the verify-skills reports
(verify-backend.md "Items deliberadamente abiertos" and verify-blockchain.md
pending rows) by implementing the missing tooling artifacts, fixing the real
violation, and recording honest dispositions for the rest. Gnosis Safe and
Sentry remain out of scope by director decision (not documented, not touched).

## Director decisions (grill 2026-09-20)
1. Implement everything tooling-side: Echidna minimal (config + property
   contract + CI), Matchstick tests + subgraph CI (codegen/build/test),
   Slither SARIF as a separate non-blocking step, Aderyn compile-before +
   SARIF output.
2. registerSloadHook: attempt compile with stable Foundry v1.8.3; if the hook
   does not exist in stable, keep info-deferred with date + reason.
   expectEmit-preserve-reverts: implement the dedicated mock.

## Validated facts (explore 2026-09-20)
- no-magic-indices: real violation at contracts/test/vault-vrf-gas-formula.test.ts:368
  (`duel[7]` destructuring); struct has 8 named fields; fix = named destructuring.
- OZ 5.7: ALREADY resolved (package.json ^5.7.0, lock 5.7.0) — report was stale.
- Aderyn: already blocking (no continue-on-error); missing hardhat-compile
  pre-step and SARIF output.
- Slither SARIF: viable as separate step WITHOUT --fail-high (0.11.6 bug is the
  --sarif + --fail-high interaction).
- Subgraph: real (subgraph.yaml spec 1.3.0, 4 entities, mappings for 5 events,
  graph-cli 0.98.1 in devDeps). Missing: CI codegen/build, matchstick tests.
- graphql-first-limit: N/A — zero GraphQL queries in apps/web.
- echidna-version rule expects "echidna.*2.3.3" in CI workflow → pin 2.3.3.

## Tasks
- [x] WP-1: fix no-magic-indices (named destructuring) + run that test.
- [x] WP-2: aderyn.yml — hardhat compile step before aderyn + SARIF output +
      upload-sarif; slither.yml — separate non-blocking SARIF export step;
      gitignore the sarif artifacts.
- [x] WP-3: Echidna minimal: echidna.yaml (solc 0.8.28, property mode, corpus),
      property test contract with echidna_* functions reusing existing
      invariant logic, CI job downloading echidna 2.3.3 Linux binary (rule
      expects that exact version string).
  (El gate de Echidna fue retirado posteriormente; ver `odd/tasks/echidna-gate-never-ran.md`.)
- [x] WP-4: Matchstick: 2-3 mapping tests (matchstick-as) + subgraph CI job
      (graph codegen, graph build, graph test).
- [x] WP-5: sload-hook attempt on stable (compile check); expectEmit
      preserve-reverts mock test.
- [x] WP-6: final dispositions in verify-backend.md + verify-blockchain.md
      (FIXED / ALREADY-RESOLVED / N/A / info-deferred with reason) + rules
      cross-check.
- [x] WP-7: verification sweep (type-check, tests, workflows lint) + PR.

## Constraints
- Gnosis Safe and Sentry: out of scope entirely (director decision).
- Slither gate (--fail-high step) must remain untouched and blocking.
- Echidna/matchstick jobs run in CI only (Linux binaries); local Windows dev
  unaffected.
- Anti-deferral: no pre-existing debt left in touched files.

## Evidence
- **WP-1** (magic index): `no-magic-indices` fix → commit 8dbe7fed
- **WP-2** (security CI): slither.yml (SARIF export), aderyn.yml (compile+SARIF), .gitignore sarif → commit 8dbe7fed
- **WP-3** (echidna): echidna.yaml, VaultEchidnaProperties.t.sol (4 properties), echidna.yml CI job v2.3.3 → commit 8dbe7fed
  (El gate de Echidna fue retirado posteriormente; ver `odd/tasks/echidna-gate-never-ran.md`.)
- **WP-4** (matchstick + subgraph): matchstick tests (duel-lifecycle + deposit-withdraw), subgraph.yml CI (codegen/build/test), graph-cli 1.31 compat fix → commit e602d65e
- **WP-5** (sload-hook attempt FAILED + expectEmit): compiler error on stable Foundry v1.8.3 (sintaxis de callback inline rechazada) → info-deferred; expectEmit preserve-reverts mock FIXED → commit af993191
- **WP-6** (dispositions): verify-backend.md 5x FIXED + 1x N/A + 1x info-deferred; verify-blockchain.md 5x FIXED + 1x N/A + 1x info-deferred + 1x ALREADY_RESOLVED violation fixed + NOT_IMPL headers updated → verified
- **WP-7**: PENDING
(recorded per WP on completion)
- (ci-local) feat(tooling): local CI pipeline + self-hosted workflows — pnpm ci:local gate, all workflows runs-on: self-hosted (billing broken on GitHub-hosted; free tier decision 2026-09-20). Stage evidence this session: type-check 5/5, biome clean, hardhat 859 (--no-compile; compile verified), forge 27/27, subgraph codegen/build green + node tests 5/5, slither SKIP local (not installed; CI gate intact for self-hosted). Integrated pnpm ci:local blocked locally by Windows file-lock env issue (os error 5) — every stage verified individually.
