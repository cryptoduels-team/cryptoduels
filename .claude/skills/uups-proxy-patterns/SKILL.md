---
name: uups-proxy-patterns
description: >-
  UUPS proxy deployment and upgrade patterns for CryptoDuels on Ronin.
  OpenZeppelin v5 UUPSUpgradeable with hardhat-deploy, initialize() pattern,
  storage gaps and layout compatibility, _authorizeUpgrade with onlyOwner,
  ERC1967 storage slots, upgrade execution flow, storage-safe migrations,
  and Ronin-specific constraint (TransparentProxy + OZ v5 BROKEN).
  Triggers on UUPS, proxy, upgrade, initialize, _authorizeUpgrade,
  UUPSUpgradeable, storage gap, ERC1967, hardhat-deploy proxy,
  upgradeToAndCall, implementation, initializer.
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
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# UUPS Proxy Patterns — CryptoDuels on Ronin

> Verified: 2026-03-20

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

**Formula**: `bytes32(uint256(keccak256('<key>')) - 1)` — subtracting 1 ensures no known hash preimage can collide with contract storage slot 0..N.

**How it works**: The proxy delegates all calls via `delegatecall` to the implementation stored at the implementation slot. The proxy's own storage (at slots 0..N) belongs to the implementation's data — the proxy itself holds only ERC1967 metadata at the pseudo-random slots.

---

## 4. Contract Pattern

Full reference implementation: [`references/upgrade-examples.md`](references/upgrade-examples.md)

### Minimal correct pattern

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// OZ v5.6+ (Feb 2026): Initializable and UUPSUpgradeable are no longer transpiled.
// They now live in @openzeppelin/contracts (not -upgradeable). Aliases still work but
// will be REMOVED in the next major. Update imports proactively.
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
// Future-proof imports (v5.6+ canonical):
// import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
// import {UUPSUpgradeable} from "@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";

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
- `_disableInitializers()` in constructor — locks the bare implementation, preventing attacker takeover
- `/// @custom:oz-upgrades-unsafe-allow constructor` — suppresses OZ plugin warning about constructor usage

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

## 8. Pre-Upgrade Checklist

| # | Check | Detail |
|---|---|---|
| 1 | Storage layout compatible | Append-only. No reorder, remove, or type change. Run `hardhat-storage-layout` diff. |
| 2 | No active duels | `activeDuelCount == 0` — drain state before upgrade |
| 3 | New implementation tested on Saigon | Full flow: deploy V1 → upgrade to V2 → verify state preserved |
| 4 | Sourcify verification pending for new impl | Submit to `https://sourcify.roninchain.com/server/` before executing |
| 5 | Safe owners online | 2-of-3 threshold requires all signers available |
| 6 | Rollback impl address noted | Record current implementation address from `deployments/` artifacts |
| 7 | Balance invariant checked | `sum(balances) + sum(escrows) == USDC.balanceOf(proxy)` before and after |
| 8 | `_disableInitializers` in new impl | Verify new implementation constructor locks re-initialization |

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
| Calling `initialize()` twice | `initializer` modifier reverts | Protected by `initializer` — but test explicitly |
| Reordering storage variables in V2 | Corrupts all stored data | Append-only, never reorder |
| Removing a storage variable | Corrupts downstream slots | Replace with `uint256 private _deprecated_varName` |
| No `__gap` in base contracts | No room to add vars in base contract later | Always add `uint256[50] private __gap` |
| Not reducing `__gap` when adding vars | Total slot count changes, may collide | Reduce gap size by the number of new slots added |
| Using `upgradeTo` with OZ v5 | Removed in v5 — only `upgradeToAndCall` exists | Use `upgradeToAndCall(addr, "0x")` |
| Skipping Saigon test for mainnet upgrade | Unknown state preservation bugs | Always test upgrade flow on Saigon first |
| Upgrading with active duels | State inconsistency during mid-duel upgrade | Drain `activeDuelCount` to 0 first |
| Not committing `deployments/` artifacts | hardhat-deploy loses proxy address, re-deploys fresh | Always commit `deployments/<network>/` to git |
| OZ v5.6+ imports from `-upgradeable` for stateless contracts | Aliases will be removed in next major | Use `@openzeppelin/contracts` for `Initializable`, `UUPSUpgradeable`, `ReentrancyGuard` |

> **OWASP SC Top 10:2026 — #10 Proxy & Upgradeability** (new entry). Proxy vulnerabilities are now a dedicated OWASP Smart Contract category. Key risks: uninitialized implementation, storage collision, unauthorized upgrade. CryptoDuels mitigates via `_disableInitializers()`, `_authorizeUpgrade` with role check, and append-only storage. Run `slither-check-upgradeability` before every upgrade.

---

## 12. Reference Map

| Skill / File | When to read |
|---|---|
| [`references/upgrade-examples.md`](references/upgrade-examples.md) | Full Vault.sol V1/V2 code, deploy scripts, upgrade test |
| `solidity-ronin/SKILL.md` | Contract architecture, OZ v5 import patterns, VRF, custom errors |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat.config.ts, deploy script deep dive |
| `deploy-ronin/SKILL.md` | Pre-deploy checklist, post-deploy init, Saigon → mainnet pipeline |
| `gnosis-safe-multisig/SKILL.md` | Proposing upgrade tx via Safe SDK, multisig.roninchain.com |
| `defi-security/SKILL.md` | Uninitialized implementation attack, storage collision, upgrade security |
