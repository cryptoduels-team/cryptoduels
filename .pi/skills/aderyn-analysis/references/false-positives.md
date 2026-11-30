# Aderyn False Positives — Historical Reference

> **NOTE:** Aderyn is RETIRED (2026-11-13). This document is preserved as a
> record of what was suppressed when Aderyn was actively used.

## Suppressed Findings

| Finding | Why | Action |
|---------|-----|--------|
| `weak-randomness` (`block.timestamp`) | CryptoDuels uses Ronin VRF | Ignored via detector exclusion |
| `centralization-risk` on `operator` | By design — operator IS backend | Documented historically in `aderyn.toml` (removed 2026-11-30 with the tool) |
| `selfdestruct-identifier` | Ronin (OP Stack L2) doesn't support selfdestruct | Suppressed in `aderyn.toml` (file removed 2026-11-30 with the tool) |
| `push-zero-opcode` | Solidity 0.8.28 uses PUSH0 (valid) | Suppressed in `aderyn.toml` (file removed 2026-11-30 with the tool) |
| `unspecific-solidity-pragma` | Project pins `0.8.28` explicitly | Suppressed in `aderyn.toml` (file removed 2026-11-30 with the tool) |
| `semantically-sorted-state-variables` | viaIR ordering — false positive for UUPS storage layout that is manually verified before each upgrade | Not auto-detected in current workflow |

## Current Coverage

These findings are now covered by:
- **Slither** — `push-zero-opcode`, `unspecific-solidity-pragma` (same suppression logic)
- **Manual review** — `weak-randomness` (VRF is the only path), `centralization-risk`
- **On-chain invariant** — `selfdestruct-identifier` (OP Stack doesn't support it, but documented in threat model)