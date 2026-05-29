# UUPS Upgrade Examples — CryptoDuels

Full working code for Vault V1, V2, deploy scripts, and upgrade tests.

> **Estado 2026-05-29**: Los contratos (secciones 1–2) son ejemplos pedagógicos del patrón V1→V2. El Vault real está en V5 (`reinitializeV5`, 18 slots usados). **Los scripts de deploy (secciones 3–4) usan la API de hardhat-deploy v1** — el proyecto migró a rocketh v2 (`deployViaProxy`). Para la API vigente ver SKILL.md §6 y `contracts/deploy/002_deploy_vault.ts`. Estas secciones se mantienen para entender la mecánica del patrón, no para copiar-pegar.

---

## 1. Vault.sol (V1) — Full UUPS Pattern

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

// Simplified VRFConsumer stand-in for example
interface IVRFConsumer {
    function _requestRandomness(uint256 fee, uint256 gasLimit, uint256 gasPrice, address sender)
        external payable returns (bytes32);
}

/// @title CryptoDuelsVault V1
/// @notice UUPS upgradeable vault for CryptoDuels P2P duels on Ronin
contract CryptoDuelsVault is
    Initializable,
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuardUpgradeable,
    AccessControlUpgradeable
{
    using SafeERC20 for IERC20;

    // =========================================================
    // Roles
    // =========================================================
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    // =========================================================
    // Storage — V1 (NEVER reorder or remove across upgrades)
    // =========================================================
    IERC20 public usdc;
    address public feeReceiverOps;
    address public gameResolver;

    mapping(address => uint256) public balances;
    mapping(address => bool) public inDuel;

    uint256 public duelCounter;

    // Reserve 44 slots for future V1 additions (6 used above)
    // Reduce this gap by the number of new slots added in each upgrade
    uint256[44] private __gap;

    // =========================================================
    // Errors
    // =========================================================
    error ZeroAddress();
    error ZeroAmount();
    error InsufficientBalance(address player, uint256 required, uint256 available);
    error PlayerAlreadyInDuel(address player);

    // =========================================================
    // Events
    // =========================================================
    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event GameResolverUpdated(address indexed newResolver);
    event FeeOpsUpdated(address indexed newReceiver);

    // =========================================================
    // Constructor — lock implementation
    // =========================================================
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    // =========================================================
    // Initializer — replaces constructor for the proxy
    // =========================================================
    function initialize(
        address owner,
        address operator,
        address feeOps,
        address resolver,
        address usdcAddress
    ) external initializer {
        if (owner == address(0) || operator == address(0) || feeOps == address(0)) revert ZeroAddress();
        if (resolver == address(0) || usdcAddress == address(0)) revert ZeroAddress();

        __UUPSUpgradeable_init();
        __Pausable_init();
        __ReentrancyGuard_init();
        __AccessControl_init();

        _grantRole(DEFAULT_ADMIN_ROLE, owner);
        _grantRole(OPERATOR_ROLE, operator);

        feeReceiverOps = feeOps;
        gameResolver = resolver;
        usdc = IERC20(usdcAddress);
    }

    // =========================================================
    // Core functions
    // =========================================================

    function deposit(uint256 amount) external whenNotPaused nonReentrant {
        if (amount == 0) revert ZeroAmount();
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        balances[msg.sender] += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @notice withdraw() is NEVER paused — players must always access funds
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 bal = balances[msg.sender];
        if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);
        balances[msg.sender] -= amount; // CEI: update state before transfer
        usdc.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    // =========================================================
    // Admin
    // =========================================================

    function setGameResolver(address resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (resolver == address(0)) revert ZeroAddress();
        gameResolver = resolver;
        emit GameResolverUpdated(resolver);
    }

    function setFeeReceiverOps(address receiver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (receiver == address(0)) revert ZeroAddress();
        feeReceiverOps = receiver;
        emit FeeOpsUpdated(receiver);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // =========================================================
    // UUPS upgrade guard — only DEFAULT_ADMIN_ROLE (= Gnosis Safe)
    // =========================================================
    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
```

---

## 2. VaultV2.sol — Storage-Safe Addition

Adding `emergencyWithdrawEnabled` and `upgradeTimestamp` to V2.
Both go at the end, and `__gap` is reduced by 2.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract CryptoDuelsVaultV2 is
    Initializable,
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuardUpgradeable,
    AccessControlUpgradeable
{
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    // =========================================================
    // Storage — V1 variables (UNCHANGED — same slots as V1)
    // =========================================================
    IERC20 public usdc;                           // slot 0
    address public feeReceiverOps;                // slot 1
    address public gameResolver;                  // slot 2
    mapping(address => uint256) public balances;  // slot 3
    mapping(address => bool) public inDuel;       // slot 4
    uint256 public duelCounter;                   // slot 5

    // =========================================================
    // Storage — V2 additions (appended at end, NEVER before existing vars)
    // =========================================================
    bool public emergencyWithdrawEnabled;         // slot 6 (new in V2)
    uint256 public upgradeTimestamp;              // slot 7 (new in V2)

    // Gap reduced from 44 to 42 (added 2 new slots)
    uint256[42] private __gap;

    // =========================================================
    // Errors (V1 + V2)
    // =========================================================
    error ZeroAddress();
    error ZeroAmount();
    error InsufficientBalance(address player, uint256 required, uint256 available);
    error PlayerAlreadyInDuel(address player);
    error EmergencyWithdrawDisabled();

    // =========================================================
    // Events
    // =========================================================
    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event GameResolverUpdated(address indexed newResolver);
    event FeeOpsUpdated(address indexed newReceiver);
    event UpgradedToV2(uint256 timestamp);       // V2 event

    // =========================================================
    // Constructor — CRITICAL: lock implementation
    // =========================================================
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    // =========================================================
    // No new initializer needed if no new init logic
    // If new init logic required, use reinitializer(2)
    // =========================================================
    // function initializeV2() external reinitializer(2) {
    //     upgradeTimestamp = block.timestamp;
    //     emit UpgradedToV2(block.timestamp);
    // }

    // =========================================================
    // V2 functions
    // =========================================================

    function deposit(uint256 amount) external whenNotPaused {
        if (amount == 0) revert ZeroAmount();
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        balances[msg.sender] += amount;
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        uint256 bal = balances[msg.sender];
        if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);
        balances[msg.sender] -= amount;
        usdc.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    /// @notice New V2 function: emergency withdraw when enabled by admin
    function emergencyWithdraw() external {
        if (!emergencyWithdrawEnabled) revert EmergencyWithdrawDisabled();
        uint256 bal = balances[msg.sender];
        if (bal == 0) revert ZeroAmount();
        balances[msg.sender] = 0;
        usdc.safeTransfer(msg.sender, bal);
        emit Withdrawn(msg.sender, bal);
    }

    function setGameResolver(address resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (resolver == address(0)) revert ZeroAddress();
        gameResolver = resolver;
        emit GameResolverUpdated(resolver);
    }

    function setFeeReceiverOps(address receiver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (receiver == address(0)) revert ZeroAddress();
        feeReceiverOps = receiver;
        emit FeeOpsUpdated(receiver);
    }

    function setEmergencyWithdraw(bool enabled) external onlyRole(DEFAULT_ADMIN_ROLE) {
        emergencyWithdrawEnabled = enabled;
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
```

---

## 3. 001_deploy_vault.ts — hardhat-deploy V1 Script

```typescript
// contracts/deploy/001_deploy_vault.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const USDC_ADDRESS: Record<number, string> = {
    2020:   "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc", // Ronin mainnet
    202601: "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77", // Saigon testnet
};

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts, getChainId} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();
    const chainId = parseInt(await getChainId());

    const usdc = USDC_ADDRESS[chainId];
    if (!usdc) throw new Error(`No USDC address for chainId ${chainId}`);

    const {
        OPERATOR_ADDRESS,
        FEE_OPS_ADDRESS,
    } = process.env;

    if (!OPERATOR_ADDRESS || !FEE_OPS_ADDRESS) {
        throw new Error("Missing required env vars: OPERATOR_ADDRESS, FEE_OPS_ADDRESS");
    }

    // GameResolver must be deployed first (see 000_deploy_game_resolver.ts)
    const gameResolver = await deployments.get("GameResolver");

    const result = await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            // OZ v5 uses upgradeToAndCall (not upgradeTo)
            upgradeFunction: {
                methodName: "upgradeToAndCall",
                upgradeArgs: ["{implementation}", "{data}"],
            },
            execute: {
                init: {
                    methodName: "initialize",
                    args: [
                        deployer,              // owner (transfer to Safe post-deploy on mainnet)
                        OPERATOR_ADDRESS,      // operator EOA
                        FEE_OPS_ADDRESS,       // fee receiver ops
                        gameResolver.address,  // game resolver
                        usdc,                  // USDC address
                    ],
                },
            },
        },
        log: true,
    });

    console.log(
        `CryptoDuelsVault proxy: ${result.address}`,
        `\nimplementation: ${result.implementation}`,
    );
};

func.tags = ["CryptoDuelsVault"];
func.dependencies = ["GameResolver"];
export default func;
```

---

## 4. 002_upgrade_vault_v2.ts — Upgrade Script

```typescript
// contracts/deploy/002_upgrade_vault_v2.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();

    // hardhat-deploy reads existing proxy address from deployments/<network>/CryptoDuelsVault.json
    // It deploys a new implementation and calls upgradeToAndCall from the deployer
    // NOTE: If ownership was transferred to Gnosis Safe, this script CANNOT execute the upgrade.
    //       In that case, use the Safe SDK to propose the upgradeToAndCall tx.
    const result = await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            upgradeFunction: {
                methodName: "upgradeToAndCall",
                upgradeArgs: ["{implementation}", "{data}"],
            },
            // No execute.init — initialize() was already called in V1 deploy
        },
        contract: "CryptoDuelsVaultV2", // deploy a different contract as the new implementation
        log: true,
    });

    console.log(
        `Upgraded CryptoDuelsVault to V2`,
        `\nProxy: ${result.address}`,
        `\nNew implementation: ${result.implementation}`,
    );
};

func.tags = ["CryptoDuelsVaultV2"];
func.dependencies = ["CryptoDuelsVault"];
export default func;
```

---

## 5. vault-upgrade.test.ts — Upgrade Test

Verifies that storage is preserved across the V1 → V2 upgrade.

```typescript
// contracts/test/CryptoDuelsVault.upgrade.test.ts
import {expect} from "chai";
import {ethers} from "hardhat";
import {loadFixture} from "@nomicfoundation/hardhat-toolbox/network-helpers";
import {CryptoDuelsVault, CryptoDuelsVaultV2, MockERC20} from "../typechain-types";

const USDC_DECIMALS = 6;
const toUsdc = (n: number) => ethers.parseUnits(String(n), USDC_DECIMALS);

async function deployV1Fixture() {
    const [owner, operator, feeOps, player1, player2] = await ethers.getSigners();

    // Deploy mock USDC
    const MockERC20Factory = await ethers.getContractFactory("MockERC20");
    const usdc = await MockERC20Factory.deploy("USD Coin", "USDC", USDC_DECIMALS) as MockERC20;

    // Deploy GameResolver (non-proxy)
    const GameResolverFactory = await ethers.getContractFactory("GameResolver");
    const gameResolver = await GameResolverFactory.deploy();

    // Deploy V1 implementation
    const VaultFactory = await ethers.getContractFactory("CryptoDuelsVault");
    const vaultImpl = await VaultFactory.deploy();

    // Deploy ERC1967 proxy pointing to V1 impl
    const initData = VaultFactory.interface.encodeFunctionData("initialize", [
        owner.address,
        operator.address,
        feeOps.address,
        await gameResolver.getAddress(),
        await usdc.getAddress(),
    ]);

    const ERC1967ProxyFactory = await ethers.getContractFactory("ERC1967Proxy");
    const proxy = await ERC1967ProxyFactory.deploy(
        await vaultImpl.getAddress(),
        initData,
    );

    const vault = VaultFactory.attach(await proxy.getAddress()) as CryptoDuelsVault;

    // Mint USDC to player1 and approve vault
    await usdc.mint(player1.address, toUsdc(1000));
    await usdc.connect(player1).approve(await vault.getAddress(), toUsdc(1000));

    return {vault, usdc, owner, operator, feeOps, player1, player2, proxy};
}

describe("CryptoDuelsVault — Upgrade V1 → V2", () => {
    it("preserves balances and roles after upgrade", async () => {
        const {vault, usdc, owner, player1} = await loadFixture(deployV1Fixture);

        // V1: deposit 100 USDC
        await vault.connect(player1).deposit(toUsdc(100));
        expect(await vault.balances(player1.address)).to.equal(toUsdc(100));

        // Verify V1 state
        expect(await vault.hasRole(await vault.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;

        // Deploy V2 implementation
        const VaultV2Factory = await ethers.getContractFactory("CryptoDuelsVaultV2");
        const vaultImplV2 = await VaultV2Factory.deploy();

        // Upgrade: owner calls upgradeToAndCall on the proxy
        await vault.connect(owner).upgradeToAndCall(
            await vaultImplV2.getAddress(),
            "0x",
        );

        // Attach V2 ABI to the same proxy address
        const vaultV2 = VaultV2Factory.attach(await vault.getAddress()) as CryptoDuelsVaultV2;

        // Verify all V1 state preserved
        expect(await vaultV2.balances(player1.address)).to.equal(toUsdc(100));
        expect(await vaultV2.hasRole(await vaultV2.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
        expect(await vaultV2.usdc()).to.equal(await usdc.getAddress());

        // Verify V2 new storage initialized to zero (not garbage)
        expect(await vaultV2.emergencyWithdrawEnabled()).to.be.false;
        expect(await vaultV2.upgradeTimestamp()).to.equal(0);
    });

    it("V2 new functions work after upgrade", async () => {
        const {vault, owner, player1} = await loadFixture(deployV1Fixture);

        // Deposit in V1
        await vault.connect(player1).deposit(toUsdc(50));

        // Upgrade to V2
        const VaultV2Factory = await ethers.getContractFactory("CryptoDuelsVaultV2");
        const vaultImplV2 = await VaultV2Factory.deploy();
        await vault.connect(owner).upgradeToAndCall(await vaultImplV2.getAddress(), "0x");

        const vaultV2 = VaultV2Factory.attach(await vault.getAddress()) as CryptoDuelsVaultV2;

        // V2: enable emergency withdraw
        await vaultV2.connect(owner).setEmergencyWithdraw(true);
        expect(await vaultV2.emergencyWithdrawEnabled()).to.be.true;

        // V2: player1 emergency withdraws
        const balBefore = await (await ethers.getContractAt("MockERC20", await vaultV2.usdc()))
            .balanceOf(player1.address);
        await vaultV2.connect(player1).emergencyWithdraw();
        const balAfter = await (await ethers.getContractAt("MockERC20", await vaultV2.usdc()))
            .balanceOf(player1.address);

        expect(balAfter - balBefore).to.equal(toUsdc(50));
        expect(await vaultV2.balances(player1.address)).to.equal(0);
    });

    it("implementation contract cannot be initialized directly", async () => {
        const VaultFactory = await ethers.getContractFactory("CryptoDuelsVault");
        const impl = await VaultFactory.deploy();
        const [owner, operator, feeOps, resolver, usdc] = await ethers.getSigners();

        // _disableInitializers() in constructor must prevent this
        await expect(
            impl.initialize(
                owner.address,
                operator.address,
                feeOps.address,
                resolver.address,
                usdc.address,
            )
        ).to.be.reverted;
    });

    it("unauthorized address cannot upgrade", async () => {
        const {vault, player1} = await loadFixture(deployV1Fixture);

        const VaultV2Factory = await ethers.getContractFactory("CryptoDuelsVaultV2");
        const vaultImplV2 = await VaultV2Factory.deploy();

        await expect(
            vault.connect(player1).upgradeToAndCall(await vaultImplV2.getAddress(), "0x")
        ).to.be.reverted;
    });
});
```
