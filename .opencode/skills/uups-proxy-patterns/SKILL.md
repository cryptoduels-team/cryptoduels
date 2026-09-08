---
name: uups-proxy-patterns
description: >-
UUPS proxy deployment and upgrade patterns for CryptoDuels on Ronin.
   OpenZeppelin v5 UUPSUpgradeable with hardhat-deploy, initialize() pattern,
   storage gaps and layout compatibility, _authorizeUpgrade with onlyOwner,
   ERC1967 storage slots, upgrade execution flow, storage-safe migrations,
   OZ v5.6 initialize() mandate, stable Create3/ERC1967Clones/SimulateCall,
   EIP712 ShortString constraint, Ronin-specific constraint (TransparentProxy
   + OZ v5 BROKEN).
   Triggers on UUPS, proxy, upgrade, initialize, _authorizeUpgrade,
   UUPSUpgradeable, storage gap, ERC1967, hardhat-deploy proxy,
   upgradeToAndCall, implementation, initializer, Create3, SimulateCall,
   ERC1967Clones, deterministic deploy, EIP712, ShortString.
trigger: "cuando se implementan contratos upgradeables o se ejecutan upgrades"
scope: contracts
auto_invoke:
  - "Writing UUPS upgradeable contracts"
  - "Deploying proxy contracts with hardhat-deploy"
  - "Executing contract upgrades"
  - "Checking storage layout compatibility"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*.sol"
    - "**/deploy/**"
    - "**/hardhat.config.*"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/upgrade-examples.md` — load only when writing or reviewing upgrade scripts or storage layout migration code
> - `references/hardhat-deploy-v2-migration.md` — load ONLY when planning the v1 → v2 cutover (NOT for MVP work — see Section 6.1)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# UUPS Proxy Patterns — CryptoDuels on Ronin

> Verified: 2026-09-08 (OZ v5.7.0 stable 2026-07-29 — Create3, ERC1967Clones, SimulateCall final; EIP712 ShortString ≤31 bytes via [#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631); at()→pos() deprecation in stable; Hardhat 3.16.0 — opt-in `hardhat-slang-solx` plugin ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)); Hardhat 3.15.0 — templates to Solidity 0.8.34 + forge-std v1.16.2, faster Solidity tests ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)); Hardhat 3.13.0 — `--tolerance` for `--snapshot-check` ([PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487)), fallback configVariable values ([PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453)), stack traces only at `-vvvvv`+ ([PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454)); Solidity 0.8.36 — `LinearizedBaseContracts` fix: storage variable init order near storage end could revert ([release](https://github.com/ethereum/solidity/releases/tag/v0.8.36)); Solidity 0.8.35 — `ERC7201` storage namespace builtin compiler support ([blog](https://blog.soliditylang.org/2024/06/04/solidity-0.8.35-release/)); hardhat-deploy 2.0.26 / rocketh 0.21.0 — `--is-fork` replaces `HARDHAT_FORK`, `env.capturedTransactions` ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)); v5.6 initialize() mandate via ERC1967ProxyUninitialized — hardhat-deploy already handles safe deploy; OZ deprecation: `-upgradeable` aliases for Initializable/UUPSUpgradeable/ReentrancyGuard removed in v6 — use canonical imports ([#5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906)); SafeERC20.tryGetDecimals() added)

## 1. Why UUPS on Ronin (CRITICAL)

**TransparentUpgradeableProxy + OpenZeppelin v5 = BROKEN on Ronin.**

OZ v5's `TransparentUpgradeableProxy` constructor auto-deploys a `ProxyAdmin` contract. Ronin's allowlist mechanism does **not** whitelist this auto-created `ProxyAdmin` address. The deployment fails silently.

The same failure affects `@openzeppelin/hardhat-upgrades` — it uses `TransparentProxy` internally.

**Ronin's official workaround (docs.roninchain.com):**
1. Use UUPS proxy via `hardhat-deploy` — the ONLY supported pattern for OZ v5 on Ronin.
2. Use Beacon Proxy (only if you need many instances upgraded atomically).
3. Use pre-v5 TransparentProxy (not recommended — outdated, no OZ v5 features).

**Bottom line**: UUPS + `hardhat-deploy` is the required and only viable path for CryptoDuels.

---

## 2. UUPS vs. Transparent Proxy

| Aspect | UUPS (use this) | TransparentProxy |
|---|---|---|
| Upgrade logic location | Implementation contract | Proxy contract |
| ProxyAdmin contract | Not needed | Auto-created (BREAKS on Ronin v5) |
| Deployment gas | Lower — no ProxyAdmin to deploy | Higher |
| Per-call gas | Lower — no admin check on every call | Higher (checks caller vs admin each call) |
| Can remove upgradeability | Yes — omit upgrade logic in final impl | No |
| Access control | `_authorizeUpgrade` in implementation | ProxyAdmin holds rights |
| Ronin OZ v5 compatible | **YES** | **NO** |
| hardhat-deploy support | `proxyContract: "UUPS"` | `proxyContract: "OpenZeppelinTransparentProxy"` |
| Risk if misconfigured | `_authorizeUpgrade` must be guarded | Lower — admin separation built in |

---

## 3. ERC1967 Storage Slots

UUPS uses ERC-1967 standard slots — pseudo-random positions that prevent collision with contract storage:

| Slot | Key | Address | Purpose |
|---|---|---|---|
| Implementation | `eip1967.proxy.implementation` | `0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc` | Logic contract address |
| Admin | `eip1967.proxy.admin` | `0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103` | Admin address (unused in UUPS) |
| Beacon | `eip1967.proxy.beacon` | `0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50` | Beacon address (unused in UUPS) |

**Formula**: `bytes32(uint256(keccak256('<key>')) - 1)` — subtracting 1 ensures no known hash preimage can collide with contract storage slot 0..N. The proxy `delegatecall`s to the impl stored at the impl slot; proxy slots 0..N belong to implementation state, not proxy metadata.

### 3.1. OZ v5.6 Breaking Change — initialize() Mandate (CRITICAL)

`ERC1967Proxy` and `TransparentUpgradeableProxy` now **mandate `initialize()` during construction**. Deployment reverts with `ERC1967ProxyUninitialized` if an initialize call is not provided ([#5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906)).

**CryptoDuels impact**: `hardhat-deploy` with `proxy: true` already calls `initialize()` during deploy — **safe for initial deployment**. However, if there are any manual upgrade paths that create proxies programmatically, they MUST include `execute.init` or the deployment will revert.

**Workaround** (if needed): override the internal `_unsafeAllowUninitialized` function to return `true` — but this should NEVER be done for fund-adjacent contracts.

---

## 4. Contract Pattern

Full reference implementation: [`references/upgrade-examples.md`](references/upgrade-examples.md)

### Minimal correct pattern

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// OZ v5.5.0 (Nov 2025): Initializable, UUPSUpgradeable, ReentrancyGuard,
// ERC721Holder, ERC1155Holder are NO LONGER transpiled. Aliases in
// @openzeppelin/contracts-upgradeable redirect to @openzeppelin/contracts but
// will be REMOVED in the next major (v6). Use the canonical imports below.
import {UUPSUpgradeable} from "@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

contract Vault is Initializable, OwnableUpgradeable, UUPSUpgradeable {
    // --- Storage (append-only, NEVER reorder) ---
    uint256 public counter;

    uint256[49] private __gap; // 50 slots total reserved (1 used above)

    // --- Constructor: lock implementation ---
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers(); // CRITICAL: prevents initialize() on bare implementation
    }

    // --- Initializer (replaces constructor for proxy) ---
    function initialize(address owner) external initializer {
        __Ownable_init(owner);      // OZ v5: pass owner explicitly
        __UUPSUpgradeable_init();   // sets UUPS state
    }

    // --- Upgrade guard ---
    function _authorizeUpgrade(address) internal override onlyOwner {}
}
```

**Key rules:**
- `Initializable` must be listed first in inheritance (or it is inherited implicitly through others)
- `__Ownable_init(owner)` — OZ v5 requires passing owner explicitly (not `msg.sender` implicit)
- `__UUPSUpgradeable_init()` — call always, even if it currently does nothing; ensures future compatibility
- `_disableInitializers()` in constructor — locks the bare implementation, preventing attacker takeover (see Kinto Protocol July 2025 — $1.55M drained via uninitialized impl)
- `/// @custom:oz-upgrades-unsafe-allow constructor` — suppresses OZ plugin warning about constructor usage
- **OZ v5.5.0 import migration (mandatory before v6)**: import `Initializable`, `UUPSUpgradeable`, `ReentrancyGuard`, `ERC721Holder`, `ERC1155Holder` from `@openzeppelin/contracts/...` (canonical), NOT from `-upgradeable`. Aliases still resolve but emit no deprecation warning — silent landmine before next major. Stateful contracts (`OwnableUpgradeable`, `PausableUpgradeable`, `AccessControlUpgradeable`) still come from `-upgradeable` because they hold storage.
- **`reinitializer(N)` for V2+ migration logic**: if V2 needs to set new state, add `function initializeV2() public reinitializer(2)` — NOT a second `initialize()`. The `initializer` modifier will revert on the second call. Each version increment must use the next integer.

### CryptoDuels Vault pattern (with AccessControl)

```solidity
contract CryptoDuelsVault is
    Initializable,
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuardUpgradeable,
    AccessControlUpgradeable,
    VRFConsumer
{
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    // Storage ...
    uint256[50] private __gap;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
        _disableInitializers();
    }

    function initialize(
        address owner,
        address operator,
        // ... other args
    ) external initializer {
        __UUPSUpgradeable_init();
        __Pausable_init();
        __ReentrancyGuard_init();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, owner);
        _grantRole(OPERATOR_ROLE, operator);
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
```

---

## 5. Storage Layout Rules

Storage layout is the **external interface** of an upgradeable contract. Breaking it corrupts all stored data.

| Rule | Detail |
|---|---|
| Append-only | New variables go at the **end** only |
| No reorder | Changing variable order shifts all subsequent slots |
| No removal | Remove a variable = corruption. Replace with a placeholder if needed. |
| No type change | Changing `uint128` → `uint256` corrupts the slot |
| `__gap` in base contracts | Reserve N slots: `uint256[50] private __gap` |
| Reduce gap on addition | If you add 2 vars to a base contract, reduce `__gap` from 50 to 48 |
| EIP-7201 namespaced storage | For complex contracts: `@custom:storage-location erc7201:openzeppelin.storage.X` |

**Example — safe V2 addition:**
```solidity
// V1
uint256 public duelCounter;   // slot 0
mapping(address => uint256) public balances; // slot 1
uint256[48] private __gap;    // slots 2..49

// V2 — safe: added at end, gap reduced
uint256 public duelCounter;   // slot 0 (unchanged)
mapping(address => uint256) public balances; // slot 1 (unchanged)
address public newFeature;    // slot 2 (new — appended)
uint256[47] private __gap;    // slots 3..49 (reduced by 1)
```

### 5.1. ERC-7201 namespaced storage (modern alternative to `__gap`)

> **Solidity 0.8.35+**: compiler ships `ERC7201.storage(id)` builtin — no OZ library needed to compute the namespace base slot ([blog](https://blog.soliditylang.org/2024/06/04/solidity-0.8.35-release/)). OZ v5.7.0 still provides `SlotDerivation` as a compat shim.

**Storage gaps are CryptoDuels' current pattern (V1 baseline).** ERC-7201 is the OZ v5 canonical replacement and the direction OZ ships in upstream contracts. Adopt it for any **new** contract; do **NOT** retrofit deployed Vault/GameResolver — that's a storage layout migration and breaks invariants.

**Why it exists**: each logical module owns a struct living at a pseudo-random root slot derived from a namespace string. Adding fields = appending inside the struct. No gap arithmetic, no inheritance order coupling. If you mess up, corruption is contained inside that one struct, not across the inheritance chain.

**Formula** (compiler-supported since Solidity 0.8.20):
```
erc7201(id) = keccak256(keccak256(id) - 1) & ~0xff
```
The `& ~0xff` clears the last byte — preparation for Verkle Trees (warms 256 adjacent slots).

**Pattern** (manual derivation):
```solidity
contract GameResolverV2 {
    /// @custom:storage-location erc7201:cryptoduels.gameresolver.main
    struct MainStorage {
        mapping(uint256 => Duel) duels;
        uint256 duelCounter;
        // Add new fields here in V3 — append-only WITHIN the struct
    }

    // keccak256(abi.encode(uint256(keccak256("cryptoduels.gameresolver.main")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant MAIN_STORAGE_LOCATION =
        0x0000000000000000000000000000000000000000000000000000000000000000; // replace with real value

    function _getMainStorage() private pure returns (MainStorage storage $) {
        assembly { $.slot := MAIN_STORAGE_LOCATION }
    }

    function duelCounter() external view returns (uint256) {
        return _getMainStorage().duelCounter;
    }
}
```

**Helper from OZ** (v5+): use the `SlotDerivation` library to compute the slot at runtime instead of hard-coding the constant:
```solidity
using SlotDerivation for string;
string private constant _NAMESPACE = "cryptoduels.gameresolver.main";

function _slot() internal pure returns (bytes32) {
    return _NAMESPACE.erc7201Slot();
}
```

**Naming convention**: reverse-DNS like `cryptoduels.vault.main`, `cryptoduels.resolver.coinflip`. Must be unique across the contract and ALL its base contracts.

**OZ Upgrades plugin support**: detects `@custom:storage-location` annotations and validates safety automatically per-namespace during upgrade simulation. (`hardhat-deploy` does NOT do this — see Section 8.5 below for tooling.)

**Decision rule for CryptoDuels**:
- Vault V1, GameResolver V1 → keep `__gap[N]` (already deployed pattern, tested)
- Any NEW contract added post-MVP → use ERC-7201 from day one
- NEVER mix `__gap` and ERC-7201 in the same contract version

---

## 6. hardhat-deploy Pattern

**NEVER use `@openzeppelin/hardhat-upgrades`** — see Section 1.

```typescript
// deploy/001_deploy_vault.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts, getChainId} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();
    const chainId = parseInt(await getChainId());

    await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            execute: {
                init: {
                    methodName: "initialize",
                    args: [deployer, process.env.OPERATOR_ADDRESS!, /* ... */],
                },
            },
        },
        log: true,
    });
};

func.tags = ["CryptoDuelsVault"];
export default func;
```

**`proxy` field breakdown:**
- `proxyContract: "UUPS"` — deploys ERC1967Proxy without ProxyAdmin
- `execute.init.methodName` — called once on first deploy only
- `execute.init.args` — passed to the initializer

**OZ v5 note on `upgradeToAndCall`**: OZ v5 removed the old `upgradeTo` — only `upgradeToAndCall` exists. If hardhat-deploy has trouble finding the method on upgrade, add `upgradeFunction`:

> **Hardhat 3.x note**: hardhat-deploy v2.x works on HH3 but receives no new features. CryptoDuels stays on v1.x (rocketh kernel). See Section 6.1.
```typescript
proxy: {
    proxyContract: "UUPS",
    upgradeFunction: {
        methodName: "upgradeToAndCall",
        upgradeArgs: ["{implementation}", "{data}"],
    },
    execute: { init: { methodName: "initialize", args: [...] } },
}
```

### 6.1. hardhat-deploy v2 (rocketh) — status and migration

`hardhat-deploy` v2 is a full rewrite riding on the **rocketh** kernel. It is fully ported to Hardhat 3 (v1 also works on HH3 but receives no new features). v2 splits into modules: `@rocketh/deploy`, `@rocketh/proxy` (UUPS via `deployViaProxy`), `@rocketh/diamond`.

**CryptoDuels rule for the MVP**: stay on **v1** (the pattern documented in Section 6 above). Upgrade pipelines are critical-path infrastructure — do NOT mid-MVP migrate.

**v2.0.26 / rocketh 0.21.0 note** ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)): latest v2 released 2026-08-30. Key changes: fork run rejects `--reset` (ADR 0014, protects deployment records); `env.capturedTransactions` for inspecting tx details; use `--is-fork` flag instead of `HARDHAT_FORK` env var. Patch-level, no breaking changes. When CryptoDuels eventually migrates (HH3 incompatibility, Diamond need, or quiet sprint), see [`references/hardhat-deploy-v2-migration.md`](references/hardhat-deploy-v2-migration.md) for module map, import path changes (`Proxied.sol`, `namedAccounts` → `rocketh.config.ts`), `deployViaProxy` API, and a step-by-step playbook.

### 6.2. Hardhat 3.13.0–3.16.0 — new features (Aug–Sep 2026)

Hardhat v3.13.0 through v3.16.0 shipped non-breaking changes relevant to CryptoDuels contract development. No action required — all features are opt-in.

#### HH 3.13.0 (Aug 12, 2026)

- **`--tolerance` flag for `--snapshot-check`**: allows a percentage drift between gas snapshots during development ([PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487)). Useful in CI when gas snapshots are slightly affected by compiler or dependency updates:
  ```
  npx hardhat test --grep ".*gas.*" --snapshot-check --tolerance 5
  ```
  This fails only if gas drift exceeds 5%, not on every minor variance.

- **Fallback values for `configVariable`**: `hardhat.config.ts` can now provide fallback values for config variables, reducing the need for `process.env` fallbacks ([PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453)):
  ```typescript
  const operatorAddress = configVariable("OPERATOR_ADDRESS", process.env.OPERATOR_ADDRESS);
  ```
  If the config variable is not set in `hardhat.config.ts`, it falls back to the provided default.

- **Stack traces at `-vvvvv`+**: stack traces are now only collected at verbosity level 5 or above, fixing excessive memory usage with `-vvv`/`-vvvv` ([PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454)). No action needed — performance improvement.

- **`mining.interval: 0` fix**: `mining.interval: 0` (disables interval mining) is no longer rejected by EDR validation ([PR #8486](https://github.com/NomicFoundation/hardhat/pull/8486)). Relevant for custom network configs in tests.

#### HH 3.15.0 (Aug 2026)

- **Templates updated to Solidity 0.8.34 + forge-std v1.16.2**: default Hardhat templates now ship with newer Solidity compiler and Foundry test deps ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)). CryptoDuels pins Solidity 0.8.28 in `hardhat.config.ts` — this only affects fresh `npx hardhat init` scaffolds, not existing projects. Faster Solidity test compilation reported.

#### HH 3.16.0 (Sep 7, 2026)

- **Opt-in `hardhat-slang-solx` plugin**: experimental Slang-based Solidity compiler integration. Does NOT replace solc — opt-in only via plugin registration ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)). CryptoDuels: no action needed. Monitor for future stable integration if Slang offers faster compilation or better error messages for the Solidity 0.8.28 contract set.

CryptoDuels: no breaking changes across 3.13→3.16. The `--tolerance` flag can be adopted in CI gas-snapshot tests to reduce flakiness.

---

## 7. Upgrade Deploy Script

```typescript
// deploy/002_upgrade_vault_v2.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();

    // hardhat-deploy detects existing proxy from deployments/ artifacts
    // No execute.init — initialize was already called on V1
    await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            upgradeFunction: {
                methodName: "upgradeToAndCall",
                upgradeArgs: ["{implementation}", "{data}"],
            },
        },
        log: true,
    });
};

func.tags = ["CryptoDuelsVaultV2"];
export default func;
```

**If ownership was transferred to Gnosis Safe**, the deployer EOA cannot call `upgradeToAndCall` directly. The upgrade must go through the Safe (see Section 9 and `gnosis-safe-multisig` skill).

---

## 7.5. OZ v5.7.0 Stable New Libraries (released 2026-07-29)

v5.7.0 released 2026-07-29 — Create3, ERC1967Clones, and SimulateCall are **stable production libraries** ([release notes](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)). Can be used in production on Ronin.

### Create3 — Deterministic Proxy Deployment

Deploy with a salt — address is deterministic: `address(keccak256(abi.encode(creator, salt)))`. Useful if CryptoDuels ever needs per-tier vaults deployed deterministically. Not currently needed — single Vault singleton.

### ERC1967Clones — Minimal ERC-1967 Proxy Deployment

Gas-efficient clone deployment via `CREATE` (singleton) or `CREATE2` (deterministic, deployable by anyone). CHEAPER than full ERC1967Proxy — no ProxyAdmin. **NOT for Vault** — Vault is a singleton, not a clone pattern. Future use case: per-game UUPS proxies.

### SimulateCall — Safe Upgrade Testing

Simulate upgrade calldata against a deployed proxy on Saigon fork WITHOUT executing. Run in CI pre-deploy to validate that V2 calldata will succeed before touching mainnet. Complements (does not replace) `hardhat-storage-layout-changes --check`.

---

## 7.1. Storage Layout Validation Tooling

`hardhat-deploy` does NOT validate storage layout compatibility before upgrading — it deploys the new impl and writes the upgrade tx blindly. CryptoDuels MUST gate every Saigon/mainnet upgrade behind one of these tools, run pre-deploy in CI:

| Tool | Use case | Trade-off |
|---|---|---|
| **`hardhat-storage-layout-changes`** (zemse) | Diff current vs previous storage layout per contract. CLI: `hardhat storage-layout --check` (fails CI on incompatible) / `--update` (refresh artifact). | Best for the CryptoDuels v1 (`__gap`) pattern. Lightweight, no OZ plugin coupling. |
| **`hardhat-storage-vault`** (emretepedev) | Generates a `storage-store-lock.json` per contract. `storage-check` validates against the lock. | Lockfile makes intent explicit, easy to review in PRs. |
| **`hardhat-storage-layout`** (aurora) | Generates a human-readable layout report (no diffing). | Read-only inspection, useful for audits and onboarding. |
| **OZ Upgrades plugin `validateUpgrade`** | Full upgrade simulation, detects ERC-7201 namespace breaks. | NOT usable on Ronin (uses TransparentProxy under the hood for setup). Acceptable as a CI-only check on a forked Hardhat network — DO NOT call deploy paths. |

**CryptoDuels rule**: add `hardhat-storage-layout-changes --check` as a CI step. Fail on any storage diff. Re-run manually against the production proxy address pre-mainnet. Common error: `New storage layout is incompatible: New variables should be placed after all existing inherited variables.` — caused by inserting before `__gap`.

---

## 7.2. OZ v5.7.0 Stable — Deprecations, Breaking Changes, and Security Notes

### EIP712 ShortString constraint (BREAKING — stable)

`name` and `version` in `EIP712` must fit in a `ShortString` (≤31 bytes). If longer, compile reverts — the storage fallback mechanism was **removed** ([#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)). CryptoDuels: `CryptoDuelsVault` and `GameResolver` must ensure domain separator names are ≤31 bytes. If a short name isn't enough, use the library's `LongHexString` helper. This is a compile-time enforcement, not a runtime check.

### at() deprecation (Checkpoints, DoubleEndedQueue, EnumerableMap, EnumerableSet)

`at(index)` → `pos(index)` replacement ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)). Replace across CryptoDuels codebase — v5.7.0 stable has removed `at()` aliases. Does NOT affect UUPS proxy patterns directly.

### AccessManager.canCall security fix

`canCall` now treats `setAuthority` differently to prevent bypassing `updateAuthority` security via `execute` ([#6388](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6388)). If CryptoDuels uses `AccessManager` for admin functions, audit any `execute` calls that could bypass authority updates.

### Solidity 0.8.36 `LinearizedBaseContracts` fix (CRITICAL for upgradeables)

Solidity 0.8.36 fixed a bug in `LinearizedBaseContracts` where the linearized order of base contracts during **storage variable initialization** near the end of storage could cause **revert** ([release](https://github.com/ethereum/solidity/releases/tag/v0.8.36)). For upgradeable contracts with dense storage layouts or deep inheritance chains, this meant V2 init could silently reorder storage vars across base contracts — effectively corrupting the layout at the boundary.

**CryptoDuels action**: ensure all base contracts in the upgradeable hierarchy use `__gap[N]` or ERC-7201 namespaces so storage init order is explicit and not dependent on linearization near boundary. Test V2 deployment on a fork with `--state-diff` to catch any initialization-order regressions.

---

## 8. Pre-Upgrade Checklist

| # | Check | Detail |
|---|---|---|
| 1 | Storage layout compatible | Append-only. No reorder, remove, or type change. Run `hardhat-storage-layout-changes --check` (Section 7.1) — MUST pass in CI. For mainnet, re-run against the live proxy address. |
| 2 | No active duels | `activeDuelCount == 0` — drain state before upgrade |
| 3 | New implementation tested on Saigon | Full flow: deploy V1 → upgrade to V2 → verify state preserved |
| 4 | Sourcify verification pending for new impl | Submit to `https://sourcify.roninchain.com/server/` before executing |
| 5 | Safe owners online | 2-of-3 threshold requires all signers available |
| 6 | Rollback impl address noted | Record current implementation address from `deployments/` artifacts |
| 7 | Balance invariant checked | `sum(balances) + sum(escrows) == USDC.balanceOf(proxy)` before and after |
| 8 | `_disableInitializers` in new impl | Verify new implementation constructor locks re-initialization |
| 9 | `proxiableUUID()` retained | New impl must return `keccak256("eip1967.proxy.implementation")` — OZ v4.5+ checks this on upgrade; if missing, proxy is permanently bricked |

---

## 9. Upgrade Execution Flow

When proxy ownership = Gnosis Safe (mainnet):

```
1. Deploy new implementation (EOA — no proxy interaction)
   npx hardhat deploy --network ronin --tags CryptoDuelsVaultV2

2. Verify new implementation on Sourcify
   npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network ronin

3. Encode upgradeToAndCall calldata
   encodeFunctionData({ abi: VaultAbi, functionName: 'upgradeToAndCall',
                         args: [NEW_IMPL_ADDRESS, '0x'] })

4. Safe owner proposes tx to proxy address
   Target: VAULT_PROXY_ADDRESS
   Value: 0
   Data: <encoded calldata>

5. Co-signers confirm via multisig.roninchain.com

6. Any owner executes after threshold reached

7. Verify: vault.implementation() == NEW_IMPL_ADDRESS
           vault.owner() unchanged
           sum(balances) + sum(escrows) == USDC.balanceOf(proxy)
```

For testnet upgrades where deployer is still owner, the deploy script handles it automatically.

---

## 10. Testing Upgrades

Full test code: [`references/upgrade-examples.md`](references/upgrade-examples.md)

```typescript
// Pattern: deploy V1 → upgrade to V2 → verify state preserved
it("preserves state after upgrade", async () => {
    const { vault, deployer } = await loadFixture(deployV1Fixture);

    // Set state in V1
    await vault.connect(deployer).someFunction(42);
    expect(await vault.storedValue()).to.equal(42);

    // Deploy V2 implementation
    const VaultV2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
    const implV2 = await VaultV2.deploy(VRF_COORDINATOR);

    // Upgrade via owner
    await vault.connect(deployer).upgradeToAndCall(
        await implV2.getAddress(), "0x"
    );

    // Verify state preserved
    const vaultV2 = VaultV2.attach(await vault.getAddress());
    expect(await vaultV2.storedValue()).to.equal(42); // must equal 42, not 0
});
```

---

## 11. Anti-Patterns

| Anti-Pattern | Why It Fails | Fix |
|---|---|---|
| `TransparentUpgradeableProxy` + OZ v5 on Ronin | ProxyAdmin auto-created, not whitelisted | Use UUPS only |
| `@openzeppelin/hardhat-upgrades` on Ronin | Uses TransparentProxy internally | Use `hardhat-deploy` |
| Missing `_disableInitializers()` in constructor | Attacker initializes bare implementation, takes ownership | Always add to constructor |
| Missing `/// @custom:oz-upgrades-unsafe-allow constructor` | OZ plugin refuses to compile | Add the annotation |
| `_authorizeUpgrade` with no access control | Anyone can upgrade the proxy | Use `onlyOwner` or `onlyRole(DEFAULT_ADMIN_ROLE)` |
| Reordering storage variables in V2 | Corrupts all stored data | Append-only, never reorder |
| Removing a storage variable | Corrupts downstream slots | Replace with `uint256 private _deprecated_varName` |
| No `__gap` in base contracts | No room to add vars in base contract later | Always add `uint256[50] private __gap` |
| Not reducing `__gap` when adding vars | Total slot count changes, may collide | Reduce gap size by the number of new slots added |
| Using `upgradeTo` with OZ v5 | Removed in v5 — only `upgradeToAndCall` exists | Use `upgradeToAndCall(addr, "0x")` |
| Skipping Saigon test for mainnet upgrade | Unknown state preservation bugs | Always test upgrade flow on Saigon first |
| Upgrading with active duels | State inconsistency during mid-duel upgrade | Drain `activeDuelCount` to 0 first |
| Not committing `deployments/` artifacts | hardhat-deploy loses proxy address, re-deploys fresh | Always commit `deployments/<network>/` to git |
| OZ v5.5+ imports `Initializable`/`UUPSUpgradeable` from `-upgradeable` | Aliases redirect silently now, REMOVED in v6 | Use `@openzeppelin/contracts/proxy/utils/...` for stateless contracts (Section 4) |
| Skipping storage layout validation pre-upgrade | `hardhat-deploy` does NOT validate; OZ plugin not viable on Ronin | Run `pnpm --filter contracts storage:check` — compare `offset` + `slot` (packing reuse); check `mtime(build-info) > mtime(.sol)` for staleness (PR #255) |
| Mixing `__gap` and ERC-7201 in same contract version | Layout becomes ambiguous; tooling cannot validate | Pick ONE per contract version. Migrate to ERC-7201 only on a fresh contract, never retrofit (Section 5.1) |
| Dropping `_authorizeUpgrade` / `proxiableUUID()` in new impl | OZ ERC-1822 compliance check blocks upgrade, OR proxy is permanently bricked if check bypassed | CI must diff UUPS hooks across versions; `proxiableUUID()` MUST return `keccak256("eip1967.proxy.implementation")` |
| Calling `initialize()` a second time in V2 | `initializer` modifier reverts | Use `reinitializer(2)` for V2 migration state; increment version each upgrade |
| OZ v4 → v5 storage migration deadlock | ERC-7201 namespaced slots (v5) are incompatible with sequential slots (v4). Upgrading from OZ v4 to v5 base contracts on live proxy = unrecoverable state | NEVER upgrade OZ major version on a deployed proxy without a full storage migration plan and Saigon validation |
| OZ v5.6+ ERC1967Proxy without initialize() | `ERC1967ProxyUninitialized` revert — proxy never deployed | Always include `execute.init` in hardhat-deploy proxy config (Section 6); never create proxies programmatically without init |

> **OWASP SC Top 10:2026 — SC10 Proxy & Upgradeability** ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/)). New category in 2026 triggered by the 2025 uninitialized proxy attack campaign ($10M+ across protocols). Sub-vector coverage for CryptoDuels:
>
> | SC10 Sub-vector | Section | CryptoDuels mitigation |
> |---|---|---|
> | Uninitialized implementation | §4, §11 | `_disableInitializers()` in constructor; atomic proxy init via hardhat-deploy |
> | Storage layout collision | §5, §7.1, §11 | Append-only + `__gap`; `storage:check` CI gate (PR #255); include `offset` in diff |
> | Unauthorized upgrade (`_authorizeUpgrade`) | §4, §11 | `onlyRole(DEFAULT_ADMIN_ROLE)` + Gnosis Safe multisig ownership |
> | Upgrade bricking (missing UUPS hooks) | §8 #9, §11 | `proxiableUUID()` retention check; CI UUPS hook diff; Saigon validation |
> | Re-initialization / state reset | §4, §11 | `reinitializer(N)` pattern; `initializer` modifier blocks double-init |
> | Unsafe upgrade execution | §7.5 | `SimulateCall` pre-deploy validation; Saigon fork test before mainnet |
>
> Run `slither-check-upgradeability` before every upgrade.

---

## 12. Reference Map

| Skill / File | When to read |
|---|---|
| [`references/upgrade-examples.md`](references/upgrade-examples.md) | Full Vault.sol V1/V2 code, deploy scripts, upgrade test |
| [`references/hardhat-deploy-v2-migration.md`](references/hardhat-deploy-v2-migration.md) | When (and only when) planning v1 → v2 cutover |
| `solidity-ronin/SKILL.md` | Contract architecture, OZ v5 import patterns, VRF, custom errors |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat.config.ts, deploy script deep dive |
| `deploy-ronin/SKILL.md` | Pre-deploy checklist, post-deploy init, Saigon → mainnet pipeline |
| `gnosis-safe-multisig/SKILL.md` | Proposing upgrade tx via Safe SDK, multisig.roninchain.com |
| `defi-security/SKILL.md` | Uninitialized implementation attack, storage collision, upgrade security |
