# The local CI gate runs one instrumented test pass per package, on the existing toolchain, without sharding

`pnpm ci:local` now runs the web, worker and shared vitest suites exactly once each,
instrumented with coverage thresholds enforced on that same run, keeping pnpm/Node/Biome/
Vitest and the unsharded GitHub Actions quota as-is.

## Context

`scripts/ci-local.mjs` ran its 15 stages concurrently (cap 4), with five of them in the
serialized `tests` group: `web-tests` (`pnpm --filter web test:run`), `worker-tests`
(`pnpm --filter worker test:run`), `property-tests`, `bundle-gate` and `coverage`
(`pnpm -w turbo run test:coverage --force`). The aggregate coverage stage re-ran the
**same** suites instrumented: per package, `test:run = vitest run` and
`test:coverage = vitest run --coverage` — identical selection, with thresholds enforced
from the main vitest config when `--coverage` is on (`apps/web/vitest.config.mts:74`,
`apps/worker/vitest.config.ts:54`).

Two structural problems followed from that:

- The suites ran twice: once uninstrumented (web-tests + worker-tests) and once
  instrumented (coverage). Measured on this machine: web-tests 38,278 ms, worker-tests
  11,602 ms, property-tests 3,340 ms, bundle-gate 743 ms, coverage 83,290 ms — the group
  total ≈ 137.3 s of which the duplicate uninstrumented pass alone was ≈ 50 s.
- `packages/shared` has a `test:coverage` script but **no `test:run` script and no stage
  of its own** — its 511 tests ran only inside the aggregate coverage stage. Deleting the
  aggregate stage without adding a shared stage would silently drop those 511 tests from
  the local gate.

The aggregate stage also had to pass `--force`: measured 2026-11-06 it once reported
PASS in 212 ms by replaying a turbo cache hit. Direct `pnpm --filter` calls bypass turbo
entirely, so that honesty workaround disappears.

Constraints from the director (2026-11-21): keep pnpm 12.5.1 / Node 24 / Biome / Vitest
(no Bun toolchain swap), and no sharding — the GitHub Actions quota is frozen
(`docs/runbooks/ci-runners.md`: 1,800 of 2,000 free minutes burned in 10 days; CI has
been schedule-only since 2026-11-11).

## Decision

Fuse the two passes into one instrumented pass per package in `scripts/ci-local.mjs`:

- `web-tests` → `pnpm --filter web test:coverage`
- `worker-tests` → `pnpm --filter worker test:coverage`
- **new** `shared-tests` (group `tests`, declared after `worker-tests`) →
  `pnpm --filter @cryptoduels/shared test:coverage`
- the standalone `coverage` stage (`pnpm -w turbo run test:coverage --force`) is deleted.
- **new** `contracts-coverage` (group `forge`, declared after `forge`) →
  `pnpm --filter @cryptoduels/contracts test:coverage`. Forge coverage previously
  only ran inside the deleted aggregate; the group serializes it with `forge`
  because both write to the contracts `out/` dir.

The suites now run once, instrumented; the per-package coverage thresholds
(`apps/web/vitest.config.mts:74`, `apps/worker/vitest.config.ts:54`,
`packages/shared/vitest.config` 90/90/90/90) fire on that same gate run. The
instrumentation is pinned by `scripts/ci-local.stages.test.mjs` against the
exported, frozen stage table (full structural projection in declaration
order, fused commands, groups, cwds, no `--force`, no uninstrumented
`test:run`, and an enumeration guard that fails when a workspace package
gains a `test:coverage` script no stage runs), so the fuse cannot regress
silently. A `gate-pins` stage runs the pin suite inside the gate itself, so a
weakening edit to the table fails the gate. The enumeration guard covers
every package with a `test`/`test:run`/`test:coverage` script (vitest
packages must define `test:coverage`; non-vitest suites such as subgraph are
pinned to the `NON_VITEST_SUITES` allowlist against their dedicated stage),
and a signal-killed stage (OOM, 20 min per-stage watchdog) skips the
contracts diagnostic fallback and reports immediately. The watchdog covers
**both** attempts (`spawnWithWatchdog`: process-group kill on POSIX,
`taskkill /T` on Windows — `child.kill()` alone would orphan the tool tree),
and a watchdog-killed attempt is stamped `killedByWatchdog`, which — not the
exit code or signal — gates the contracts diagnostic fallback; the structural
pin includes every stage `cmd`, so an edit that weakens any command fails the
gate itself. This decision does not touch
`package.json` scripts, vitest configs, or the concurrency/group machinery.

Measured after the change (full `node scripts/ci-local.mjs`, single run,
2026-11-21):

| Stage | ms |
|---|---|
| slither | SKIP (Linux-only stage) |
| type-check | 300 |
| lint | 1,468 |
| layers | 102 |
| test-hygiene | 793 |
| alerts | 298 |
| redis-keyspace | 486 |
| web-tests | 46,206 |
| worker-tests | 8,758 |
| shared-tests | 1,154 |
| property-tests | 3,466 |
| bundle-gate | 667 |
| contracts | 81,484 |
| forge | 18,407 |
| contracts-coverage | 66,489 |
| subgraph | 14,291 |

`tests` group total ≈ 60.3 s vs ≈ 137.3 s before the fuse: ≈ 77 s faster, the
≈58% class. The measurements are from a single Windows dev machine, single run
per side; the claim is the ≈58% class, not the decimal.

## Consequences

- **Positive**: the local gate is ≈ 79 s faster per run; every vitest suite still runs
  at least as often as before (shared now has a stage of its own instead of riding
  inside the aggregate); coverage thresholds are enforced on the very run the gate
  reports — there is no second, faster, uninstrumented run to drift from the
  instrumented one; the `--force` workaround and the turbo cache it was defending
  against are gone.
- **Negative**: the gate no longer reports web/worker coverage from a separate stage
  (the stage table now reads web-tests/worker-tests/shared-tests instead of
  web-tests/worker-tests/coverage) — anyone scripted against the old stage name must
  use the new ones; instrumenting the main pass adds a few seconds to the dev-facing
  `ci:local` run that a plain `test:run` did not have.
- **Trade-off**: dev loop is deliberately unchanged — `pnpm --filter web test:run`
  stays uninstrumented for fast iteration; only the gate pass is instrumented.
- **Trade-off (enumeration guard)**: a new workspace package with a
  `test:coverage` script will FAIL the pin suite
  (`scripts/ci-local.stages.test.mjs`) until a stage covers it — that is the
  guard working, not a defect.
- **Rejected**: swapping to Bun 1.4.3. `bun check`/`lint`/`fmt` (Oct 2026) are real,
  but lint (1.6 s) and type-check (4.4 s) are not the bottleneck — contracts
  (`hardhat test`, measured 137 s class) and `forge test` (measured 63 s class) are,
  and they stay on-chain simulation; `bun fmt` is Prettier-compatible, which collides
  with the Biome invariant and would churn the whole repo; and `bun test` has no
  proven parity for the Stryker mutation gate (GGA ≥ 75% on financial logic), the
  worker-golden suites, the Redis-real wire tests (`pool:forks`), fast-check property
  tests, or the jsdom+RTL web harness. **Rejected**: sharding the vitest suites across
  GitHub Actions jobs — with the quota frozen, each shard multiplies runner-minutes
  against 1,800/2,000 already-consumed free minutes.

## Alternatives considered

- **Keep the aggregate coverage stage as-is (status quo)**: Rejected — duplicates
  ≈ 50 s of suite execution per local gate run and keeps the turbo `--force`
  cache-honesty workaround alive.
- **Keep the uninstrumented test stages and delete the coverage stage (fastest local
  gate)**: Rejected — removes coverage thresholds from the local gate entirely and
  drops the 511 shared-package tests that only the aggregate stage ran.
- **Bun toolchain swap (`bun test` / `bun check` / `bun fmt`)**: Rejected — see
  Negative/Decision rationale above; the bottleneck stages (contracts, forge) do not
  benefit, and the mutation/wire/property/web-harness parity is unproven.
- **Sharded vitest in GitHub Actions**: Future option — re-evaluate when the Actions
  quota is no longer frozen; until then it spends the frozen 200-minute budget on
  parallelism instead of reducing the serial critical path.
