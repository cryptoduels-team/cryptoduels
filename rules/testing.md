# Testing (unit / integration)

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Bug fix without failing test FIRST
- Integration tests using mocks instead of real database/blockchain
- `it.only` / `describe.only` / `test.only` in committed tests (BLOCKER)
- Unconditional `it.skip` / `describe.skip` / `test.skip` without allowed form (BLOCKER)
- `describe.skip` blocks used as documentation containers (BLOCKER)
- `it.todo()` without preceding `// TODO-SPEC:` comment (BLOCKER)
- `test.skip(true, ...)` without preceding `// BLOCKED-BY:` comment (BLOCKER — must match exact format: `// BLOCKED-BY: <issue-url> — alt coverage: <path>`)

REQUIRE:
- `loadFixture` for Hardhat test setup
- Mutation testing (Stryker) at ≥75% on critical financial logic (Vault, GameResolver) — CI gate, not pre-commit; tests must catch logic mutations, not just line coverage
- Smart contract tests must include boundary value analysis for fee distribution (e.g., 0 USDC, 1 wei, max uint256)

Allowed skip/todo forms:
- `test.skip(condition, "reason")` — Playwright runtime conditional
- `const describeIfX = X_AVAILABLE ? describe : describe.skip` — boolean gate
- `it.todo("<spec name>")` with `// TODO-SPEC:` marker
- `test.skip(true, "BLOCKED-BY: <issue-url> — alt coverage: <path>")` with `// BLOCKED-BY:` comment as exact preceding marker