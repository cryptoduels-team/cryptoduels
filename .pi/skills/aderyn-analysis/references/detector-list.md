# Aderyn High-Severity Detectors

> Full detector list: `aderyn registry`

## High (H) — Funds at Risk

| Detector | What | CryptoDuels Relevance |
|---|---|---|
| `reentrancy-state-change` | State change after external call | ✅ Critical — `withdraw()` patterns |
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
| `yul-return` | Assembly return bypassing modifiers | ✅ Custom detector check |
| `incorrect-shift-order` | `1 << x` vs `x << 1` | ✅ Constants safety |
| `delegate-call-in-loop` | Unbounded gas + context | ✅ Loop patterns |

## Low (L) — Trust/Business Logic

| Detector | CryptoDuels Relevance |
|---|---|
| `centralization-risk` | ✅ Essential — operator/owner separation |
| `state-change-without-event` | ✅ Every state move must emit |
| `unspecific-solidity-pragma` | ❌ Suppressed — we pin 0.8.28 |
| `state-variable-could-be-constant` | Check treasury fee BPs |
| `unused-state-variable` | Cleanup dead vars |
| `require-with-string` | ❌ BLOCKER — custom errors only |
| `ecrecover` | Signature malleability |

## NC / Gas — Style & Optimization

Suppress in `aderyn.toml`:
- `push-zero-opcode` — Solidity 0.8.28 uses PUSH0
- `unspecific-solidity-pragma` — project pins `0.8.28`
