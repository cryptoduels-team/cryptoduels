# Testing Review Rules

REJECT if:

- `it.only` / `describe.only` / `test.only` in committed tests
- Unconditional `it.skip` / `describe.skip` / `test.skip` without allowed form
- `describe.skip` blocks used as documentation containers
- `it.todo(...)` without preceding `// TODO-SPEC:` comment
- `test.skip(true, ...)` without preceding `// BLOCKED-BY:` comment
- Integration tests using mocks instead of real database/blockchain
- Missing `loadFixture` for Hardhat test setup
- Storage layout drift on Solidity dependency bump without running `pnpm --filter contracts storage:check`

REQUIRE:

- Bug fix: test that fails FIRST, then fix

PREFER:

- `test.skip(condition, "reason")` for runtime conditional skips
- `const describeIfX = X_AVAILABLE ? describe : describe.skip` for external-service-dependent suites
