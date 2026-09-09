# UUPS Proxy with hardhat-deploy on Ronin

## Why hardhat-deploy (not @openzeppelin/hardhat-upgrades)

Ronin blacklists the `ProxyAdmin` contract that OZ's `TransparentUpgradeableProxy` auto-deploys. Since `@openzeppelin/hardhat-upgrades` uses `TransparentProxy` by default and its UUPS path still creates auxiliary contracts, use `hardhat-deploy` which handles UUPS cleanly.

## hardhat.config.ts

```typescript
import "hardhat-deploy";
import "@nomicfoundation/hardhat-toolbox";

const config: HardhatUserConfig = {
    solidity: {
        version: "0.8.28",
        settings: {
            optimizer: { enabled: true, runs: 200 },
            evmVersion: "cancun",
        },
    },
    namedAccounts: {
        deployer: { default: 0 },
        operator: { default: 1 },
    },
    networks: {
        saigon: {
            url: "https://saigon-testnet.roninchain.com/rpc",
            chainId: 202601,
            accounts: [process.env.DEPLOYER_PRIVATE_KEY!],
        },
        ronin: {
            url: process.env.RONIN_RPC_URL || "https://api.roninchain.com/rpc",
            chainId: 2020,
            accounts: [process.env.DEPLOYER_PRIVATE_KEY!],
        },
    },
};
```

## Deploy Script Pattern (UUPS)

```typescript
// deploy/002_deploy_vault.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const USDC: Record<number, string> = {
    2020: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
    202601: "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77",
};

const VRF_COORDINATOR: Record<number, string> = {
    2020: "0x16a62a921e7fec5bf867ff5c805b662db757b778",
    202601: "0xa60c1e07fa030e4b49eb54950adb298ab94dd312",
};

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts, getChainId} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();
    const chainId = parseInt(await getChainId());

    const gameResolver = await deployments.get("GameResolver");

    await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            execute: {
                init: {
                    methodName: "initialize",
                    args: [
                        deployer,
                        process.env.OPERATOR_ADDRESS!,
                        process.env.FEE_RON_ADDRESS!,
                        process.env.FEE_TREASURY_ADDRESS!,
                        process.env.FEE_OPS_ADDRESS!,
                        gameResolver.address,
                        USDC[chainId],
                    ],
                },
            },
        },
        log: true,
    });
};

func.tags = ["CryptoDuelsVault"];
func.dependencies = ["GameResolver"];
export default func;
```

**Key fields in `proxy`:**
- `proxyContract: "UUPS"` — tells hardhat-deploy to use ERC1967 proxy without ProxyAdmin
- `execute.init.methodName` — the initializer function name
- `execute.init.args` — arguments to pass to the initializer

## Upgrade Script Pattern

```typescript
// deploy/003_upgrade_vault_v2.ts
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();

    // hardhat-deploy detects the existing proxy and deploys new implementation
    await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            // No execute.init — initialize was already called
        },
        log: true,
    });
};

func.tags = ["CryptoDuelsVaultV2"];
export default func;
```

**Storage safety for upgrades:**
- NEVER remove or reorder existing storage variables
- ONLY append new variables at the end
- Use `uint256[50] private __gap;` in base contracts to reserve slots
- Reduce `__gap` size when adding new variables to maintain total slot count

## Contract Structure for UUPS

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

contract CryptoDuelsVault is Initializable, UUPSUpgradeable {
    // Storage variables — order matters, append only
    uint256 public duelCounter;
    mapping(address => uint256) public balances;
    // ... more storage

    uint256[50] private __gap; // Reserve slots for future upgrades

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
        _disableInitializers(); // Prevent initialize on implementation
    }

    function initialize(...) external initializer {
        __UUPSUpgradeable_init();
        // ... init logic
    }

    function _authorizeUpgrade(address newImplementation)
        internal
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {}
}
```

**Note on VRFConsumer**: The VRF coordinator address is passed to `VRFConsumer` constructor (immutable). Since UUPS implementation contracts DO have constructors (unlike TransparentProxy), this works. The `_disableInitializers()` call prevents the implementation from being initialized directly.

## Verification After Deploy

```bash
# Verify both proxy and implementation
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
```

hardhat-deploy stores deployment artifacts in `deployments/<network>/`. These contain the proxy address and implementation address for verification.

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Using `@openzeppelin/hardhat-upgrades` | Use `hardhat-deploy` with `proxy: { proxyContract: "UUPS" }` |
| Forgetting `_disableInitializers()` in constructor | Add it to prevent implementation initialization |
| Reordering storage variables in V2 | Only append new variables at the end |
| Not using `__gap` in base contracts | Add `uint256[50] private __gap;` |
| Calling `initialize()` on implementation directly | `_disableInitializers()` prevents this |
| Missing `initializer` modifier | Function can be called multiple times without it |
