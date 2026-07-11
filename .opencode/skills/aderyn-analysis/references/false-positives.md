# Aderyn False Positives & Known Issues

## CryptoDuels-Specific False Positives

### Expected False Positives

| Finding | Why | Action |
|---|---|---|
| `weak-randomness` (`block.timestamp`) | CryptoDuels uses Ronin VRF | Ignore — not used as randomness |
| `centralization-risk` on `operator` | By design — operator IS the backend worker | Document rationale |
| `unsafe-erc20-operation` | If SafeERC20 wrapper is in place | Verify, then suppress |
| `selfdestruct` | Ronin doesn't support it | Suppress |

### Suppressed in `aderyn.toml`

```toml
[detectors]
exclude = [
  "push-zero-opcode",       # Solidity 0.8.28 uses PUSH0
  "unspecific-solidity-pragma",  # Project pins 0.8.28
]
```

## Aderyn Known Issues (May 2026 — checked against GitHub issues)

### Active Issues

| Issue | Summary | Impact | Workaround |
|---|---|---|---|
| #1082 | Fails on Osaka-compatible projects | Medium | Check for compatibility before running |
| #1080 | Panic in detector filter + Windows MCP crash | Medium | Avoid Windows MCP; check file paths |
| #1068 | Compile panic with `../` remappings | Medium | Use absolute remappings |
| #1064 | Hardhat AST compile failure (`uint256.sub()`) | High | Compile with `npx hardhat compile` FIRST |
| #1076 | `--fail-low` / `--fail-high` flags (feature request) | Low | Not yet implemented |
| #1077 | `--stdout` flag (feature request) | Low | Not yet implemented |
| #1041 | Gas optimization detectors (feature request) | Low | Not yet implemented |
| #973 | TODO lint flags comment position | Low | Cosmetic |

### Resolved (v0.6.8+)

- #1053 — `issue_detector!` macro removed (PR #1057) — behavioral no-change
- #1069 — Custom detector examples in CI test suite (added coverage)

## False Positive Management Process

1. Run `aderyn . --highs-only` first (fast, focus on critical)
2. For each Low finding: determine if real risk or false positive
3. If false positive: add to `aderyn.toml` exclude list
4. Document why each suppression exists (comment above the line in toml)
5. Never suppress `centralization-risk` without review — that's the whole point

## Cross-Reference with Slither

**True positive = flagged by BOTH tools.** Priority order:

1. Both Slither + Aderyn → Fix immediately
2. Aderyn High only → Investigate (Aderyn catches different patterns)
3. Slither only → Usually deeper analysis needed (taint/dataflow)
4. Aderyn Low only → Document or suppress if FP
