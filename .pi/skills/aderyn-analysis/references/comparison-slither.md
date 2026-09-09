# Aderyn vs Slither Comparison

## Tool Profiles

| Aspect | Aderyn | Slither |
|---|---|---|
| Language | Rust | Python |
| AST Engine | Custom Rust AST (Nyth) | Slither IR (SSA) |
| License | GPL-3.0 | AGPL-3.0 |
| Stars | ~790 (Aug 2026) | ~10,000+ |
| Detectors | 100+ (fewer mature) | 80+ (mature) |
| Install | npm / brew / cyfrinup | pip |
| Output | .md, .json, .sarif | .md, .json, .sarif |

## Complementary Coverage

### Aderyn Catches Best
- Centralization risk patterns (dedicated detector)
- Missing event emissions (`state-change-without-event`)
- Weak randomness (comprehensive detection)
- Unprotected initializers (UUPS proxy safety)
- ERC20/ERC721 interface compliance
- SARIF output (native, for GitHub Code Scanning)
- MCP server for AI-assisted triage

### Slither Catches Best
- Complex reentrancy paths (taint analysis)
- Storage layout conflicts in proxy upgrades
- User input taint tracking
- Deeper call-graph / cross-function reasoning
- Vyper contracts (Aderyn is Solidity-only)
- More customizable (Python API)

## When to Use Each

```
Pre-commit check:          aderyn --highs-only (fast)
Full security review:      Slither + Aderyn together
Before audit:              Both + Echidna fuzzing
Quick dependency check:    Slither (pip install, no build needed)
AI-assisted triage:        Aderyn MCP server
CI/CD integration:         Both (SARIF → GitHub Code Scanning)
```

## Honest Assessment (2026)

A 2025 Kleros benchmark gave both tools a 'D' grade on a 5-vulnerability
test suite: Slither found 2/5, Aderyn found 1/5. Industry consensus: neither
tool alone is sufficient. Running 2+ engines is minimum for contracts with
real value. Slither + Aderyn is the CryptoDuels baseline.

## Configuration Comparison

| Feature | Aderyn | Slither |
|---|---|---|
| Config file | `aderyn.toml` (schema v1) | `slither.config.json` |
| Exclude detectors | `[detectors] exclude = [...]` | `--detector-exclusions` |
| Include paths | `-i path/to/` | `--exclude-low` + path args |
| Exclude paths | `-x test,mocks/` | `--exclude-*` flags |
| Custom detectors | Rust + Nyth framework | Python API |
| Report formats | .md, .json, .sarif | .md, .json, .sarif, .dot |
