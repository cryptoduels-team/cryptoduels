# Inline Per-Test Fuzz Config & Fuzz Fixtures (Function Form)

> Extraído de SKILL.md (G3 < 500 líneas). Cargar bajo demanda.
> Fuentes: [book.getfoundry.sh/reference/config/inline-test-config](https://book.getfoundry.sh/reference/config/inline-test-config)

## Inline Per-Test Config (Foundry v1.x)

Overrides `foundry.toml` fuzz/invariant params **per test** via NatDoc comments.
Applies to the immediately following function only; rest inherits global config.

```solidity
contract FuzzFeeTest is Test {
    /// forge-config: default.fuzz.runs = 500
    /// forge-config: ci.fuzz.runs = 10000
    /// forge-config: default.fuzz.max-test-rejects = 200
    /// forge-config: default.fuzz.show-logs = true
    function testFuzz_feeFormula(uint256 entryAmount) public { ... }

    // This test uses global foundry.toml values (no override)
    function testFuzz_deposit(uint256 amount) public { ... }
}
```

Pattern: `forge-config: <PROFILE>.<SECTION>.<param> = <value>`
- Section is `fuzz` or `invariant`
- Profile matches `[profile.default]`, `[profile.ci]`, etc. in `foundry.toml`
- Supported fuzz params: `runs`, `max-test-rejects`, `show-logs`, `seed`

**CryptoDuels use case**: fee formula tests need fewer runs (fast, math-only);
VRF callback tests need 10,000+ runs to catch timing edge cases.

## Fuzz Fixtures — Function Form (Foundry v1.x)

The skill body shows the **array form**. The **function form** is also supported and more flexible:

```solidity
contract FuzzDepositTest is Test {
    // Array form (shown in SKILL.md body)
    uint256[] public amountFixtures = [0, 1, 1e6, type(uint96).max];

    // Function form — useful for dynamic fixture sets or computed values
    function fixtureAmount() public pure returns (uint256[] memory) {
        uint256[] memory values = new uint256[](5);
        values[0] = 0;
        values[1] = 1;                       // 1 wei USDC (min possible)
        values[2] = 1e6;                     // 1 USDC
        values[3] = 10_000e6;                // 10k USDC (max tier)
        values[4] = type(uint96).max;        // overflow boundary
        return values;
    }

    // Forge automatically uses fixtureAmount() for the `amount` parameter
    function testFuzz_depositFixtures(uint256 amount) public {
        amount = bound(amount, 1, 100_000e6);
        // fixture values are tried deterministically first, then random
    }
}
```

Rules:
- Function name: `fixture` + param name (camelCase): `fixtureAmount` → used for `amount`
- Return type must match the fuzz parameter type exactly; mismatch = error
- Fixtures run **before** random inputs — guarantees edge cases are always covered
- Mix both forms freely in the same contract

## forge coverage + fuzz (v1.7.1)

`--fuzz-seed` is now respected by `forge coverage` (fixed in v1.7.1).
LCOV 2.x gotcha: use `--rc derive_function_end_line=0` with genhtml.

```bash
# Deterministic coverage + fuzz
forge coverage --report lcov --fuzz-seed 0x1

# HTML report (lcov 2.x)
genhtml lcov.info -o report --branch-coverage --rc derive_function_end_line=0
open report/index.html
```
