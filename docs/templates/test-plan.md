<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Test Plan — <feature or release>

<One or two sentences: what is being tested and why now.>

## Scope

| In scope | Out of scope |
|---|---|
| <modules, flows, contracts> | <explicit exclusions with reason> |

## Test layers

| Layer | Runner | Target | Command |
|---|---|---|---|
| Unit | Vitest 4.1 (`--pool=forks`) | worker logic, hooks-bridge, shared | `npx vitest run` in the package |
| Contract tests | Hardhat + viem | Solidity behavior, custom errors, events | `npx hardhat test` in `contracts/` |
| Fuzz / invariant | Foundry forge | vault accounting, fee exactness, VRF idempotency | `forge test` / `forge invariant` in `contracts/` |
| E2E | Playwright | critical user paths (SIWE → deposit → duel) | `npx playwright test` in `apps/web` |

## Entry / exit criteria

- **Entry**: code merged to the feature branch; CI lint + tsc green.
- **Exit**: every mapped requirement has at least one passing test; no
  `.skip`/`.todo` without a linked issue.

## Test data and fixtures

- Deterministic fixtures checked into `__tests__/fixtures/` or built by
  factories — no live production data.
- Secret-like fixtures MUST use documented public placeholder formats only
  (see `secrets-guard` tests); never real credentials.
- Blockchain tests use Hardhat EDR snapshots (`loadFixture`) or a local fork;
  Ronin mainnet is read-only and never the target of destructive tests.

## Coverage and flake budgets

| Metric | Budget |
|---|---|
| Line coverage, fund-moving code (vault, matchmaking, operator) | ≥ 90% |
| Line coverage, general code | ≥ 80% |
| Flaky tests allowed in CI | 0 — quarantine and fix, never re-run blindly |
| Mutation score, financial hotspots (nightly Stryker) | > 80% |

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| <timing-dependent WS behavior> | fake timers, shared WS harness, explicit waits |
| <RPC rate limits during integration> | batched reads, circuit-breaker mocks in unit tier |
| <reorg behavior not covered> | replay unit tests with deterministic block fixtures |

## Sign-off

- Author: <name> — date: <YYYY-MM-DD>
- Reviewer: <name> — verdict: <approved / changes requested>
