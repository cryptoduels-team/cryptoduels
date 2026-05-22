# Solidity Version Notes (0.8.29+)

> Load this file only when evaluating a Solidity version upgrade or auditing deprecations.

The project pins `solc: "0.8.28"` with `evmVersion: "cancun"`. Latest stable: **0.8.35** (April 29, 2026). 0.8.36 in development (docs dated May 18, 2026). No 0.9.0 release.

| Version | Notable Change | Impact on CryptoDuels |
|---------|---------------|----------------------|
| 0.8.29 | Custom storage layouts (`layout at`), Osaka EVM, EOF backend (experimental) | Low — none used |
| 0.8.30 | Default EVM target → `prague` | **Pin `evmVersion: "cancun"`** explicitly; Prague opcodes not supported on Ronin L2 |
| 0.8.31 | Default EVM → `osaka` (string es `osaka`, not `fusaka`), CLZ opcode (EIP-7939), 0.9.0 deprecation warnings (`send`/`transfer`, ABI coder v1, `virtual` modifiers) | Pin EVM; review 0.9.0 deprecations NOW |
| 0.8.32–33 | Bugfix: storage array copy bug, hotfix backwards-compat regression | Low — upgrade no urgente |
| **0.8.34** | **Critical IR bugfix**: `delete` on transient + persistent same-type vars in `--via-ir` emits wrong opcodes | Upgrade IF using `--via-ir` + transient storage deletes. CryptoDuels does NOT use `--via-ir` by default. |
| **0.8.35** | `erc7201` builtin (comptime namespace hash), `--experimental` flag, SSA CFG code generator (experimental, fix stack-too-deep), IR no longer over-strips custom errors | `erc7201` útil si CryptoDuels adopta namespaced storage. Review reserved identifiers list: `at`, `error`, `layout`, `leave`, `super`, `this`, `transient` will be keywords in 0.9.0 — emits warnings now. |

**Action**: Stay on 0.8.28 until a specific need arises. When upgrading: always verify `evmVersion` default and the 0.9.0 deprecation list.

**Source**: [soliditylang.org/blog/category/releases/](https://www.soliditylang.org/blog/category/releases/)
