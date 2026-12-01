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
  ERC1967Clones, deterministic deploy, EIP712, ShortString, test profiles, mocha.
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

> Verified: 2026-12-01 (OZ contracts 5.7.0 sigue siendo `latest` a 2026-12-01 — sin 5.8/5.9 publicados, sin release que altere las recomendaciones v5 UUPS ([releases](https://github.com/OpenZeppelin/openzeppelin-contracts/releases)); **NPM alert**: NPM `latest` = 5.6.1 — pin ^5.7.0 puede resolver a 5.6.1 hasta promoción ([NPM](https://registry.npmjs.org/@openzeppelin/contracts)). Safe: upstream latest v1.5.0 (2025-07-03), pero en Ronin solo existe el despliegue canónico Safe 1.3.0 (chain 2020, [safe-deployments](https://github.com/safe-global/safe-deployments)) — los upgrades UUPS siguen ejecutándose vía Safe 1.3.0. Hardhat 3.23.0 npm latest (2026-11-26) — pin proyecto ^3.21.2 lo admite por semver ([releases](https://github.com/NomicFoundation/hardhat/releases)); Hardhat 2.30.0 es el último hardfork soportado por Hardhat 2 → recomendación oficial de migrar a Hardhat 3 (repo ya en v3). 3.22.0 (2026-11-12): aditivo; `--coverage` ahora lanza error si no hay contratos instrumentados ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)). 3.21.2: EIP-7954 experimental, Amsterdam en Hoodi, EDR v0.24.0, `viemChain` en hardhat-viem 3.1.0, y fix del L1 data fee en redes OP simuladas ([releases](https://github.com/NomicFoundation/hardhat/releases)). 3.21.1: state gas EIP-8037 y gas accounting con `isolate`. 3.21.0: EIP-7954/EIP-8037/EDR v0.24.0. 3.20.0: compilation perf improvement + expanded Amsterdam EIPs (EIP-2780/8246) + CREATE2 gas cheatcodes ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)). 3.19.0 superseded. 3.18.0: test profiles in Solidity tests ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0)). 3.17.0: project pin (latest stable hasta 2026-09-08). 3.16.0: opt-in `hardhat-slang-solx` plugin ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)). 3.15.0: templates to Solidity 0.8.34 + forge-std v1.16.2 ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)). 3.13.0: `--tolerance` for `--snapshot-check` ([PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487)), fallback configVariable ([PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453)), stack traces at `-vvvvv`+ ([PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454)). Solidity 0.8.39 latest (2026-11-19, fix de seguridad: corrupción de storage al asignar por copia un struct recursivo con struct anidado en storage — aplica potencialmente a migrations UUPS que asignan structs complejos; repo pin 0.8.38, ver §7.2, [release](https://www.soliditylang.org/blog/2026-11-19/solidity-0.8.39-release-announcement)); 0.8.38 (2026-10-22, security fix del Yul optimizer + preparación Glamsterdam, `swapn`/`dupn`/`exchange` como futuras reserved keywords — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.38)); 0.8.36: `LinearizedBaseContracts` fix ([release](https://github.com/ethereum/solidity/releases/tag/v0.8.36)); 0.8.35: `ERC7201` namespace builtin ([blog](https://blog.soliditylang.org/2024/06/04/solidity-0.8.35-release/)). hardhat-deploy 2.4.0 / rocketh 0.26.4 — npm latest 2026-11-18; hardhat-deploy v2 NO deprecado a favor de rocketh (ambos activos y co-desarrollados), v2 dentro del monorepo rocketh con subpath `hardhat-deploy/extensions` ([releases](https://github.com/wighawag/rocketh/releases)); 2.0.30 / 0.23.1 — chain ID validation from rocketh 0.23.0 ([commit](https://github.com/wighawag/rocketh/commit/daa5edc)); 0.23.1 relaxes for local dev (31337/1337); 0.22.0: `legacy` TX type support ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.22.0)). hardhat-deploy 2.0.26 / rocketh 0.21.0 — `--is-fork` replaces `HARDHAT_FORK`, `env.capturedTransactions` ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)). v5.6 initialize() mandate via ERC1967ProxyUninitialized — hardhat-deploy already handles safe deploy; OZ deprecation: `-upgradeable` aliases removed in v6 — use canonical imports ([#5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906)); SafeERC20.tryGetDecimals() added)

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
pragma solidity 0.8.38;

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

> **Estado actual del repo (verificado 2026-11-24)**: CryptoDuels ya usa hardhat-deploy **v2** (kernel rocketh): `contracts/rocketh/deploy.ts` exporta `deployScript` y los scripts llaman `deployViaProxy(..., {proxyContract: 'UUPS'})` (ver `contracts/deploy/002_deploy_vault.ts`). El ejemplo v1 de abajo se conserva como referencia de API — el código nuevo usa `deployViaProxy` v2.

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
- `proxyContract: "UUPS"` — deploys ERC1967Proxy without ProxyAdmin (TransparentProxy + OZ v5 is BROKEN on Ronin)
- **chain ID validation** (rocketh 0.23.0 / hardhat-deploy 2.0.30): non-fork runs now reject if the RPC reports a chain ID different from config, instead of just warning ([commit](https://github.com/wighawag/rocketh/commit/daa5edc)). Affects Saigon/mainnet deploys and fork testing — ensure `chainId` in `hardhat.config.ts` exactly matches the target RPC. Error messages now redact private keys (`<redacted>`) instead of leaking them ([commit](https://github.com/wighawag/rocketh/commit/f001ace)). rocketh 0.23.1 = npm latest (2026-09-30): local dev chains (31337/1337) warn and continue on mismatch again, restoring `anvil --fork-url` as `localhost`; every other environment still refuses ([CHANGELOG](https://raw.githubusercontent.com/wighawag/rocketh/main/packages/rocketh/CHANGELOG.md)).
- `execute.init.methodName` — called once on first deploy only
- `execute.init.args` — passed to the initializer

**OZ v5 note on `upgradeToAndCall`**: OZ v5 removed the old `upgradeTo` — only `upgradeToAndCall` exists. If hardhat-deploy has trouble finding the method on upgrade, add `upgradeFunction`:

> **Hardhat 3.x note**: hardhat-deploy v2.x works on HH3; v1.x también funciona pero sin nuevas features. CryptoDuels está en v2 (kernel rocketh) — ver Section 6.1.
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

### 6.1. hardhat-deploy v2 (rocketh) — estado

> **Hardhat 3.x compatibility**: hardhat-deploy v2.x es fully ported a HH3; v1.x también funciona en HH3 pero sin nuevas features.

`hardhat-deploy` v2 es la rewrite sobre el kernel **rocketh**, portada a Hardhat 3. v2 se divide en módulos: `@rocketh/deploy`, `@rocketh/proxy` (UUPS vía `deployViaProxy`), `@rocketh/diamond`.

**Estado CryptoDuels (2026-11-24)**: el repo YA está en v2 — `deploy/*.ts` usa `deployScript` + `deployViaProxy` con `proxyContract: 'UUPS'`, y `contracts/package.json` pinnea `hardhat-deploy ^2.3.0` / `rocketh ^0.26.2` (npm latest 2.4.0 / 0.26.4, 2026-11-18; el rango `^` ya resuelve a las últimas en el siguiente install). `references/hardhat-deploy-v2-migration.md` se conserva como referencia histórica del cutover v1→v2 ya ejecutado.

**Nota histórica (v2.0.26 / rocketh 0.21.0)** ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)): v2.0.26 era el pin del repo hasta la migración a v2 ya ejecutada — fork run rechaza `--reset` (ADR 0014); `env.capturedTransactions`; `--is-fork` en vez de `HARDHAT_FORK`. **Estado actual (2026-11-24)**: `contracts/package.json` pinnea `^2.3.0` / `^0.26.2` y el cutover v1→v2 está hecho (`deployScript` + `deployViaProxy`, ver Section 6.1). El playbook de migración histórico vive en [`references/hardhat-deploy-v2-migration.md`](references/hardhat-deploy-v2-migration.md).

### 6.2. Hardhat 3.13.0–3.17.0 — new features (Aug–Sep 2026)

Hardhat v3.13.0 through v3.17.0 shipped non-breaking changes relevant to CryptoDuels contract development. No action required — all features are opt-in.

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

- **Templates updated to Solidity 0.8.34 + forge-std v1.16.2**: default Hardhat templates now ship with newer Solidity compiler and Foundry test deps ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)). CryptoDuels pins Solidity 0.8.38 + `evmVersion: 'prague'` in `hardhat.config.ts` (ADR-0028) — this only affects fresh `npx hardhat init` scaffolds, not existing projects. Faster Solidity test compilation reported.

#### HH 3.16.0 (Sep 7, 2026)

- **Opt-in `hardhat-slang-solx` plugin**: experimental Slang-based Solidity compiler integration. Does NOT replace solc — opt-in only via plugin registration ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)). CryptoDuels: no action needed. Monitor for future stable integration if Slang offers faster compilation or better error messages for the Solidity 0.8.38 contract set.

CryptoDuels: no breaking changes across 3.13→3.17. The `--tolerance` flag can be adopted in CI gas-snapshot tests to reduce flakiness.

#### HH 3.18.0 (2026-09-24)

Previous stable release. Superseded by 3.19.0 (2026-10-08).

- **Test profiles in Solidity tests**: test profiles (defined in `hardhat.config.ts`) can now be used with Solidity tests, enabling per-test-profile configurations (gas, coverage, forking) for Solidity test runs ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0), [test profiles guide](https://hardhat.org/docs/guides/testing/test-profiles)). CryptoDuels: can be adopted to run coverage vs. gas-snapshot tests under different profiles.
- **Mocha 12 in the `hardhat --init` mocha-ethers template**: the template now scaffolds with mocha@^12.0.0 ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0), PR #8624). CryptoDuels: no action needed (usa Vitest).

[Breaking] Pre-Byzantium hardforks (`chainstart`, `homestead`, `dao`, `tangerineWhistle`, `spuriousDragon`) removed from the accepted `hardfork`/`hardforkHistory` config values — EDR cannot execute them ([PR #8574](https://github.com/NomicFoundation/hardhat/pull/8574)). **No impact on CryptoDuels**: Ronin (OP Stack L2) operates post-Byzantium. Safe to upgrade.

#### HH 3.19.0 (2026-10-08, superseded by 3.20.0)

Experimental EIPs Amsterdam — all opt-in, no breaking changes.

- **EIPs Amsterdam EXPERIMENTALES**: EIP-7976, EIP-7981, EIP-7997, EIP-8024, EIP-8037 ([PR #8680](https://github.com/NomicFoundation/hardhat/pull/8680), [release](https://github.com/NomicFoundation/hardhat/releases)). EIP-7997 introduces a genesis-configurable CREATE2 factory deterministico — relevant for deterministic proxy deployment patterns.

#### HH 3.20.0 (2026-10-13)

Supersedes 3.19.0. No breaking changes.

- **Compilation perf improvement**: JSON parse/stringify optimization for solc output reading/writing ([PR #8565](https://github.com/NomicFoundation/hardhat/issues/8565)). Faster compilation on CI.
- **Expanded Amsterdam EIPs**: EIP-2780 (resource-based intrinsic transaction gas — [PR #8710](https://github.com/NomicFoundation/hardhat/pull/8710)), EIP-8246 (self-destruct burn retention in creation tx — [PR #8710](https://github.com/NomicFoundation/hardhat/pull/8710)). CryptoDuels: no self-destruct usage, but affects gas modeling in Amsterdam tests.
- **`lastFrameGas` and `snapshotGasLastFrame` cheatcodes** now record CREATE/CREATE2 frames — directly useful for gas snapshot testing of UUPS proxy deploys via CREATE2 in CI ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)).

#### HH 3.21.x (3.21.2, 2026-10-29)

Supersedes 3.20.0. No breaking changes for CryptoDuels ([releases](https://github.com/NomicFoundation/hardhat/releases)).

- **3.21.0 (2026-10-22)**: EIP-7954 experimental (initcode hasta 128 KiB, código desplegado hasta 64 KiB) — relevante solo si un día el `CryptoDuelsVault` supera el límite de 24 KiB, hoy no; Amsterdam en Hoodi; EDR v0.24.0; `viemChain` option en `hardhat-viem` 3.1.0 ([release 3.21.0](https://github.com/NomicFoundation/hardhat/releases/tag/3.21.0)).
- **Fix relevante para Ronin L2**: las redes OP simuladas ahora cobran el L1 data fee correctamente ([release 3.21.0](https://github.com/NomicFoundation/hardhat/releases/tag/3.21.0)). Antes de esto, los gas snapshots de `deployViaProxy` en una red OP simulada subestimaban el coste real de deploy.
- **3.21.1 (2026-10-26)**: cheatcodes mostrados por nombre en vez de raw selector, contabilidad completa de state gas EIP-8037, fix de gas accounting con `isolate`.
- **3.21.2 (2026-10-29)**: patch.

**CryptoDuels assessment**: safe to upgrade. Pin ^3.17.0 still no obligacion. El fix del L1 data fee en redes OP es la razón más fuerte para subir el pin antes del próximo deploy a Saigon.

#### HH 3.22.0 (2026-11-12)

Supersede 3.21.x. Aditivo, sin breaking changes para CryptoDuels ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)). El único cambio observable: `--coverage` ahora lanza error si no hay contratos instrumentados — las runs de coverage de `contracts/` deben tener contratos con coverage activado. `contracts/package.json` pinnea `^3.21.2`: el siguiente install resuelve ya a 3.23.0.

#### HH 3.23.0 (npm latest — 2026-11-26)

Supersede 3.22.0. Sin cambios UUPS/upgrade-relevantes reportados en el delta de esta familia; el pin `^3.21.2` lo admite por semver ([releases](https://github.com/NomicFoundation/hardhat/releases)). Hardhat 2.30.0 es el último hardfork que Hardhat 2 soporta — la migración a Hardhat 3 es la recomendación oficial; CryptoDuels ya está en v3.

#### hardhat-deploy 2.3.0 / rocketh 0.26.2 (2026-10-28)

hardhat-deploy v2 vive ahora dentro del monorepo rocketh, con subpath `hardhat-deploy/extensions`; `@rocketh/viem` 0.20.5 ([releases](https://github.com/wighawag/rocketh/releases)). **2026-11-18**: hardhat-deploy 2.4.0 / rocketh 0.26.4 — npm latest; hardhat-deploy v2 sigue activo (no deprecado a favor de rocketh). CryptoDuels pinnea `^2.3.0` / `^0.26.2`: fijar 2.4.0 / 0.26.4 explícitamente es una decisión de dependencias, no parte de este refresh.

#### Foundry 1.9.0 — impacto en tests de upgrade (2026-11-02)

[Release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0). Dos cambios afectan los tests de upgrade de `contracts/`:

- **`vm.getRecordedLogs()` ya no retorna logs de calls/creations revertidas.** Un test que verifique que `upgradeToAndCall` revierte y luego inspeccione logs con `getRecordedLogs()` deja de verlos; usar `vm.expectEmit` para los eventos que sí deben emitirse y `vm.expectRevert` para el revert.
- **`vm.deployCode` cobra el creation gas al caller** y aplica el límite de initcode y el state gas de Amsterdam. Un `snapshotGasLastCall` alrededor de un deploy de implementación UUPS cambia de valor: re-baseline el snapshot antes de compararlo.
- El debugger built-in fue reemplazado por SolDB (`--debug`); `--debug-layout` ya no existe. Ninguno de los dos está en el flujo del proyecto.

---

## 7. Upgrade Deploy Script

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

### Solidity 0.8.39 — storage corruption fix (2026-11-19)

Solidity 0.8.39 fixes a **security bug**: storage corruption when copy-assigning a recursive struct (a struct that contains itself by reference, e.g. a linked-list node) that contains a nested struct in storage ([release](https://www.soliditylang.org/blog/2026-11-19/solidity-0.8.39-release-announcement)).

**CryptoDuels impact**: applies potentially to UUPS V2 migration code that assigns complex storage structs (e.g. `Duel` with nested components) via `a = b` copy-assignment in storage. **Coherencia con `solidity-ronin`**: los structs actuales de `contracts/` son planos (ningún struct anida structs) — el bug no se manifiesta en el código vigente; regla: no introducir asignación storage→storage de structs que contengan structs anidados mientras el pin sea <0.8.39. Repo pin is **0.8.38** (`hardhat.config.ts` + ADR-0028) — the fix is NOT back-ported, so either avoid recursive-struct copy-assignment in the 0.8.38 contract set, or treat adopting 0.8.39 as a compiler-bump decision (ADR-0028 update + full recompile + `storage:check`), not part of UUPS routine work.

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

## Reference material

El contenido de profundidad de este documento vive en [`references/9-upgrade-execution-flow.md`](references/9-upgrade-execution-flow.md): 9. Upgrade Execution Flow, 10. Testing Upgrades, 11. Anti-Patterns, 12. Reference Map.
