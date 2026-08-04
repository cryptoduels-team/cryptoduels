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

## Aderyn Known Issues (Aug 2026 — checked against GitHub issues)

### Reported (unresolved)

| Issue | Summary | |
|---|---|---|
| `--fail-low / --fail-high` | Flags for filtering by severity (feature request) | Low |
```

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
