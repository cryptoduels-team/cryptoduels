# Aderyn Detectors — Historical Reference

> **NOTE:** Aderyn is RETIRED (2026-11-13). This list is preserved for historical
> reference. Full list was at: https://cyfrin.gitbook.io/cyfrin-docs/project-configuration/list-of-supported-detectors.md

## High (H) — Funds at Risk (Historical)

| Detector | What | CryptoDuels Relevance |
|---|---|---|
| `reentrancy-state-change` | State change after external call | ✅ Now covered by Slither taint analysis |
| `weak-randomness` | `block.timestamp`, `blockhash` as randomness | ❌ Suppressed — we use Ronin VRF |
| `arbitrary-transfer-from` | Attacker drains via arbitrary `from` | ✅ Check `transferFrom` calls |
| `tx-origin-used-for-auth` | `tx.origin` auth pattern | ✅ Must not exist |
| `delegatecall-unchecked-address` | Delegatecall to arbitrary addr | ✅ VRF callback safety |
| `unprotected-initializer` | `initialize()` callable by anyone | ✅ UUPS proxy requirement |
| `unsafe-casting` | Dangerous integer cast | ✅ Fee math safety |
| `unchecked-low-level-call` | `.call()` without success check | ✅ Operator tx safety |
| `selfdestruct` | Deprecated `selfdestruct` | ✅ Ronin doesn't support it |
| `contract-locks-ether` | ETH trapped, no withdraw | ✅ Vault design check |
| `function-selector-collision` | Hash collision in selectors | ✅ Function design |
| `incorrect-erc20-interface` | Non-compliant ERC20 | ✅ USDC integration |
| `incorrect-erc721-interface` | Non-compliant ERC721 | N/A (no NFTs yet) |
| `yul-return` | Assembly return bypassing modifiers | ✅ Manual review |
| `incorrect-shift-order` | `1 << x` vs `x << 1` | ✅ Constants safety |
| `delegate-call-in-loop` | Unbounded gas + context | ✅ Loop patterns |

## Low (L) — Trust/Business Logic (Historical)

| Detector | CryptoDuels Relevance |
|---|---|
| `centralization-risk` | ⚠️ **Most unique detector** — now manual review |
| `state-change-without-event` | ✅ Now covered by Slither `no-events` |
| `unspecific-solidity-pragma` | ❌ Suppressed — we pin 0.8.28 |
| `state-variable-could-be-constant` | Check treasury fee BPs |
| `unused-state-variable` | Cleanup dead vars |
| `require-with-string` | ❌ BLOCKER — custom errors only (GGA rule) |
| `ecrecover` | Signature malleability |

## v0.6.8 New Detector

| Detector | What |
|---|---|
| `semantically-sorted-state-variables` | viaIR state variable ordering — replaced by Slither storage layout + manual review |

## NC / Gas — Style & Optimization (Historical)

Suppress in `aderyn.toml` (historical):
- `push-zero-opcode` — Solidity 0.8.28 uses PUSH0
- `unspecific-solidity-pragma` — project pins `0.8.28`

## Current Coverage Matrix

| Aderyn Detector | Current Coverage |
|---|---|
| `reentrancy-state-change` | Slither `reentrancy-no-eth`, `reentrancy-benign` |
| `weak-randomness` | Manual VRF review |
| `arbitrary-transfer-from` | Manual code review |
| `tx-origin-used-for-auth` | Manual code review + gga rules |
| `unprotected-initializer` | Slither `unprotected-initializer` |
| `centralization-risk` | **Manual review** (unique gap) |
| `state-change-without-event` | Slither `no-events` |
| `semantically-sorted-state-variables` | Manual review before upgrades |