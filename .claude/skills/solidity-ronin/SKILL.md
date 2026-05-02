---
name: solidity-ronin
description: >-
  Smart contract development on Ronin blockchain with Solidity 0.8.28, UUPS proxy via hardhat-deploy,
  Ronin VRF integration, OpenZeppelin v5 upgradeable, and Sourcify verification.
  Use when writing Solidity contracts, deploying to Ronin/Saigon, integrating VRF, or working with
  hardhat-deploy and UUPS proxies. Triggers on .sol files, hardhat.config, deploy/ scripts,
  CryptoDuelsVault, GameResolver, VRF, UUPS, proxy, Ronin, Saigon.
trigger: "cuando trabajes con Solidity, contratos, UUPS, VRF, Ronin, hardhat-deploy"
scope: contracts
auto_invoke:
  - "escribir contratos Solidity"
  - "deploy en Ronin/Saigon"
  - "integrar VRF"
  - "proxy UUPS con hardhat-deploy"
  - "verificar en Sourcify"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "contracts/**/*.sol"
    - "**/hardhat.config.*"
    - "**/deploy/**"
    - "**/GameResolver*"
    - "**/CryptoDuelsVault*"
  bashPattern:
    - "hardhat compile"
    - "hardhat deploy"
    - "hardhat sourcify"
    - "solidity"
  priority: 90
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/gas-optimization.md` — load only when optimizing gas costs
> - `references/testing-patterns.md` — load only when writing Hardhat tests
> - `references/uups-hardhat-deploy.md` — load only when setting up UUPS proxy deployment scripts
> - `references/vrf-integration.md` — load only when implementing VRF request/callback logic
> - `references/ronin-l2-migration.md` — load only when working on L2 migration compatibility, gas model changes, or post-migration strategy
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Solidity on Ronin — CryptoDuels Smart Contract Skill

## Ronin Gotchas (CRITICAL — overrides general knowledge)

> **Verificado: 2026-05-01** (refresh mensual blockchain). Hardfork L2 inminente: 12 mayo 2026.

These rules override default Solidity/EVM knowledge. Violating any = broken deploy or lost funds.

| # | Rule | Why |
|---|------|-----|
| 1 | **UUPS only** — NEVER `TransparentUpgradeableProxy` + OZ v5 | OZ v5 auto-creates ProxyAdmin, which is NOT whitelisted on Ronin. Deploy fails silently. |
| 2 | **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` | Same ProxyAdmin issue. `hardhat-deploy` (v2 / rocketh, ya portado a Hardhat 3) maneja UUPS correctamente en Ronin. |
| 3 | **VRF has NO subscriptions** — pay with `msg.value` directly | Ronin VRF ≠ Chainlink VRF. No `VRFCoordinatorV2`, no subscription IDs, no LINK. |
| 4 | **VRF callback is `_fulfillRandomSeed(bytes32, uint256)`** (internal) | The coordinator calls `rawFulfillRandomSeed` externally, which routes to this internal override. |
| 5 | **EIP-1559 active** — floor **21 gwei** mínimo VRF + dynamic base_fee | NEVER hardcode gas price. Use `provider.getFeeData()`. **El mínimo VRF subió de 20 → 21 gwei** (verified Ronin docs 2026-05). Recomendado: `basefee * 2 + 20 gwei` (cumple ≥21 gwei en condiciones normales). |
| 6 | **No `selfdestruct`** | Blacklisted by Ronin guidelines. |
| 7 | **No returnbomb** | Do not return arbitrary amounts of data to callers. |
| 8 | **CREATE2 factory `0x4e59b...` blacklisted (HASTA hardfork L2)** | Por ahora: usar alternativa `0x47211409ff98f42834203db289387c71e2275eae`. **Sky Mavis confirmó que el blacklist se levanta en el hardfork L2 (12 may 2026)** — post-hardfork puedes usar el factory canónico de Arachnid. |
| 9 | **Sourcify URL needs trailing slash** | `https://sourcify.roninchain.com/server/` — without `/` it 404s. |
| 10 | **EVM version = Cancun (Ronin actual)** | Transient storage (`TSTORE`/`TLOAD`) disponible. Set `evmVersion: "cancun"` explícito. **Default solc 0.8.30 = `prague`, 0.8.31+ = `fusaka`** — Ronin actual NO soporta Prague/Fusaka, debes pinear `cancun` aunque el solc sea más nuevo. Post-hardfork L2 (OP Stack), el target EVM se alinea con Ethereum L1. |
| 11 | **Solidity 0.8.34 obligatorio si `--via-ir`** | Bug high-severity en 0.8.28–0.8.33 reportado por Hexens (feb 2026): borrar simultáneamente vars transient + persistent del mismo tipo en pipeline IR emite el opcode equivocado (`sstore`/`tstore` cruzados) por colisión de helpers Yul. **CryptoDuels NO usa `--via-ir` por defecto** — solo crítico si lo activamos. Update profiláctico recomendado. |
| 12 | **OZ v5.6 import shift (breaking en próxima major)** | Desde v5.5: `Initializable`, `UUPSUpgradeable`, `ReentrancyGuard`, `ReentrancyGuardTransient`, `ERC721Holder`, `ERC1155Holder` movidos a `@openzeppelin/contracts`. En v5.6+: ya **no transpilados** — los alias en `-upgradeable` redirigen pero **serán removidos en la próxima major (v6)**. Update imports ahora. `ReentrancyGuardUpgradeable` (variante stateful con `__ReentrancyGuard_init`) sigue en `contracts-upgradeable`. |
| 13 | **OZ v5.6 ECDSA change** | Signature malleability protection partly deprecated in v5.6. CryptoDuels no usa ECDSA directo en contratos (viem maneja firmas SIWE off-chain), pero awareness for future features. |
| 14 | **Hardfork L2 ventana congelada** | El **12 mayo 2026 (block 55,577,490, ~10h downtime)** se ejecuta el hardfork OP Stack. **NO ejecutes deploys/upgrades en esa ventana**. Pre-hardfork: pausar sistema. Post: re-validar VRF coord, USDC, RPC endpoints, chainId. |

## Contract Architecture

```
CryptoDuelsVault.sol (~400 lines)
├── Inherits: VRFConsumer, UUPSUpgradeable, PausableUpgradeable,
│             ReentrancyGuardUpgradeable, AccessControlUpgradeable
├── Storage: balances, duels, vrfRequestToDuelId, tiers, inDuel
├── Functions: deposit, withdraw, createDuel, cancelDuel, _fulfillRandomSeed
├── Admin: setOperator, setGameResolver, setFeeReceiverOps, pause/unpause
└── Upgradeable via UUPS (owner = Gnosis Safe multisig)

GameResolver.sol (~150 lines)
├── Pure functions only (no storage, no gas for SSTORE)
├── resolve(uint8 gameType, uint256 seed) returns (uint8 winner)
├── CoinFlip: seed % 2 → 0=P1, 1=P2
├── Dice: (seed%6)+1 vs ((seed>>8)%6)+1, tiebreak (seed>>16)%2
└── HigherLower: (seed%100)+1 vs ((seed>>8)%100)+1, same tiebreak
```

**Key design**: Vault owns funds + VRF. GameResolver is stateless and replaceable via `setGameResolver()` without UUPS upgrade.

## UUPS Proxy Pattern

Use `hardhat-deploy` with `deploy()` specifying `proxy: { proxyContract: 'UUPS' }`. OpenZeppelin v5 `UUPSUpgradeable` requires `_authorizeUpgrade(address)` restricted to owner.

**Rules:**
- Use `initializer` modifier on `initialize()`, never a constructor
- Storage layout must be stable across upgrades (append-only, never reorder)
- Use `__gap` arrays in base contracts to reserve storage slots
- `_authorizeUpgrade` must be `onlyOwner` (Gnosis Safe)

> **Deep dive**: See [references/uups-hardhat-deploy.md](references/uups-hardhat-deploy.md)

## VRF Integration

Ronin VRF is native (not Chainlink). The contract must:
1. Inherit `VRFConsumer(vrfCoordinatorAddress)`
2. Call `_requestRandomness(msg.value, callbackGasLimit, gasPriceToFulfill, sender)` → returns `bytes32 reqHash`
3. Override `_fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)` (internal)
4. Send RON with the request as `msg.value` to pay the VRF fee

**Gas recommendation:** `callbackGasLimit = 500_000`, `gasPriceToFulfill = basefee * 2 + 20 gwei`.

> **Verificado 2026-05**: el mínimo VRF subió de 20 → **21 gwei** en Ronin. La fórmula `basefee*2 + 20 gwei` cumple porque basefee ≥ 0.5 gwei en condiciones normales. Si compilas/forwardeas un valor literal, asegúrate `gasPriceToFulfill ≥ 21e9`.

**Cost:** ~0.0175 RON por request con `callbackGasLimit=250k` a 22 gwei (`fulfillment_gas_fee = 22 gwei × (250k + 500k) = 0.015 RON` + `service_charge ≈ 0.0025 RON`). Con 500k callback (CryptoDuels): ~0.025 RON (~$0.10 USD a $4/RON). Oracle reembolsa gas no usado.

> **Deep dive**: See [references/vrf-integration.md](references/vrf-integration.md)

### Modulo Bias Analysis

- `seed % 2` (Coin Flip): **ZERO bias**. 2 divides 2^256 perfectly.
- `seed % 6` (Dice): bias = 6 / 2^256 ≈ 5.2 × 10^-77. Effectively zero.
- `seed % 52` (Card draw, future): bias = 52 / 2^256 ≈ 4.5 × 10^-76. Effectively zero.
- **General rule**: for N < 10^6, modulo bias on a 256-bit seed is negligible.
- **Anti-pattern**: using modulo with N > 2^128 (not our case).
- **MUST document this analysis in the audit package** — auditors will ask.

### VRF Attack Vectors

| Vector | Description | Mitigation |
|--------|-------------|------------|
| **Withholding** | Ronin validator refuses to deliver VRF callback | Timeout → cancel duel, return escrow |
| **Re-roll** | Validator reorgs block to get different seed | VRF proof is deterministic from block hash + request nonce. Reorg = same seed |
| **Coordinator compromise** | VRF coordinator private key leaks, attacker forges proofs | Risk accepted — same level as "Ronin chain compromised". Monitor VRF coordinator address for anomalies |
| **Re-request** | Contract requests VRF twice for the same duel | Guard: `require(duel.vrfRequestId == 0)` before requesting. Contract MUST NOT allow re-requesting |

## OpenZeppelin v5 Upgradeable Patterns

All OZ contracts must be the `-Upgradeable` variant. Import from `@openzeppelin/contracts-upgradeable`.

> **OZ v5.6 import change (Feb 2026)**: `Initializable`, `UUPSUpgradeable`, `ReentrancyGuard`, and `ReentrancyGuardTransient` are **no longer transpiled** as of v5.6.0. They live in `@openzeppelin/contracts` (non-upgradeable). Aliases in `contracts-upgradeable` still redirect but **will be removed in the next major version**. Update imports proactively:
> ```solidity
> // Before (v5.0–v5.4 style — deprecated, aliases will be removed)
> import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
> // After (v5.5+ style — canonical location)
> import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
> ```
> `ReentrancyGuardUpgradeable` (the stateful variant with `__ReentrancyGuard_init`) is still in `contracts-upgradeable` — this only affects the stateless base contracts.
>
> **v5.6.1 bugfix** (Feb 27, 2026): InteroperableAddress parsing overflow. Not relevant for CryptoDuels but worth knowing when upgrading OZ.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract CryptoDuelsVault is
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuardUpgradeable,
    AccessControlUpgradeable,
    VRFConsumer
{
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    function initialize(
        address _owner,
        address _operator,
        address _feeRON,
        address _feeTreasury,
        address _feeOps,
        address _gameResolver,
        address _usdc
    ) external initializer {
        __UUPSUpgradeable_init();
        __Pausable_init();
        __ReentrancyGuard_init();
        __AccessControl_init();

        _grantRole(DEFAULT_ADMIN_ROLE, _owner);
        _grantRole(OPERATOR_ROLE, _operator);
        // ... set storage
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
```

**Key points:**
- `SafeERC20` for all USDC transfers (wraps `transfer`/`transferFrom` with revert checks)
- `AccessControlUpgradeable` over `OwnableUpgradeable` for role-based access (OPERATOR_ROLE, DEFAULT_ADMIN_ROLE)
- `ReentrancyGuardUpgradeable` on `withdraw()` and VRF callback resolution
- `PausableUpgradeable` — `whenNotPaused` on `deposit()` and `createDuel()`. NEVER on `withdraw()` or `cancelDuel()`

## Custom Errors

Always use custom errors. Never `require(condition, "string message")` — custom errors save gas and are more informative.

```solidity
// Errors at contract level
error InsufficientBalance(address player, uint256 required, uint256 available);
error DuelNotActive(uint256 duelId, DuelStatus currentStatus);
error PlayerInDuel(address player);
error InvalidTier(uint8 tier);
error CancelTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
error UnauthorizedCaller();
error ZeroAddress();
error ZeroAmount();

// Usage
function withdraw(uint256 amount) external nonReentrant {
    if (amount == 0) revert ZeroAmount();
    uint256 bal = balances[msg.sender];
    if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);
    // ...
}
```

## Security Checklist

### Invariants (must ALWAYS hold)
1. `sum(balances[]) + sum(activeEscrows[]) == USDC.balanceOf(contract)`
2. A player cannot be in two duels simultaneously (`inDuel` mapping)
3. Only VRF coordinator can resolve duels (callback verification in `VRFConsumer`)
4. Fee never exceeds configured bps: `fee = pot * feeBps / 10000`

### Critical patterns
- **Checks-Effects-Interactions**: validate → update state → external call. Always.
- **Atomic balance re-check** in `createDuel()`: `if (balances[p1] < amount) revert ...` — the backend check is optimization only, NOT a security guarantee
- **`inDuel` guard**: Set `inDuel[p1] = true` in `createDuel`, reset in resolution/cancellation
- **Late VRF callback**: Check `duel.status == ACTIVE` in `_fulfillRandomSeed`. If cancelled, skip silently.
- **Pause scope**: `withdraw()` and `cancelDuel()` NEVER paused — users must always access their funds
- **Fee wallets**: `feeReceiverRON` and `feeReceiverTreasury` are IMMUTABLE (set once in `initialize`). Only `feeReceiverOps` is mutable.
- **`initializer` modifier**: Ensures `initialize()` runs exactly once

### Fee calculation
```solidity
uint256 pot = 2 * tier.amount;
uint256 fee = (pot * tier.feeBps) / 10000;
uint256 prize = pot - fee;

// Distribute fee to 3 wallets
uint256 feeRON = (fee * 2000) / 10000;       // 20%
uint256 feeTreasury = (fee * 2000) / 10000;   // 20%
uint256 feeOps = fee - feeRON - feeTreasury;  // 60% (remainder avoids rounding loss)
```

## Solidity Version Notes (post-0.8.28)

The project targets `pragma solidity 0.8.28`. Key awareness for newer versions:

| Version | Notable Change | Impact |
|---------|---------------|--------|
| 0.8.29 | Custom storage layouts, Osaka EVM, EOF backend (experimental) | Low — none used |
| 0.8.30 | Default EVM → `prague` | Pin `evmVersion: "cancun"` explicitly if targeting Cancun |
| 0.8.31 | Default EVM → `fusaka`, CLZ opcode, deprecation warnings for 0.9.0 (`send`/`transfer`, ABI coder v1) | Pin EVM version; review 0.9.0 deprecations |
| 0.8.32–33 | Bugfix releases only | Low |
| **0.8.34** | **Critical IR bugfix**: `delete` on transient + persistent same-type vars in `--via-ir` mixed opcodes | Upgrade if using `--via-ir` + transient storage deletes |

**Action**: Pin `solc: "0.8.28"` in hardhat config explicitly. If upgrading, review EVM version default changes.

## Gas Optimization

Key techniques for Ronin (EVM Cancun, ~20 gwei floor):

- **Storage packing**: Pack `Duel` struct fields to minimize slots. `address` (20) + `uint8` (1) + `uint8` (1) + `bool` (1) fit in one slot.
- **`unchecked` blocks**: Use for arithmetic that provably cannot overflow (e.g., loop counters, fee remainder)
- **Custom errors > require strings**: ~100 gas savings per revert
- **Avoid redundant SLOADs**: Cache storage reads in memory variables
- **`immutable` for constructor-set values**: `feeReceiverRON`, `feeReceiverTreasury`

> **Deep dive**: See [references/gas-optimization.md](references/gas-optimization.md)

## Testing

Use Hardhat + Chai/Mocha with `loadFixture` for test isolation. Mock VRF coordinator for callback testing.

**Test structure:**
```
test/
├── CryptoDuelsVault.test.ts     -- deposit, withdraw, createDuel, resolution, cancellation
├── CryptoDuelsVault.fees.test.ts -- fee calculation, distribution to 3 wallets
├── CryptoDuelsVault.security.test.ts -- reentrancy, access control, edge cases
├── GameResolver.test.ts          -- all game types, tiebreakers, edge seeds
└── helpers/
    ├── fixtures.ts               -- loadFixture deployments
    └── vrf-mock.ts               -- mock VRF coordinator
```

> **Deep dive**: See [references/testing-patterns.md](references/testing-patterns.md)

## Deploy & Verify

### Deploy with hardhat-deploy

```bash
cd contracts && npx hardhat deploy --network saigon    # testnet
cd contracts && npx hardhat deploy --network ronin      # mainnet
```

Deploy scripts go in `deploy/` directory with numbered prefixes:

```typescript
// deploy/001_deploy_game_resolver.ts
import {HardhatRuntimeEnvironment} from "hardhat/types";
import {DeployFunction} from "hardhat-deploy/types";

const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();

    await deploy("GameResolver", {
        from: deployer,
        log: true,
    });
};

func.tags = ["GameResolver"];
export default func;
```

```typescript
// deploy/002_deploy_vault.ts
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
    const {deployments, getNamedAccounts} = hre;
    const {deploy} = deployments;
    const {deployer} = await getNamedAccounts();

    const gameResolver = await deployments.get("GameResolver");

    await deploy("CryptoDuelsVault", {
        from: deployer,
        proxy: {
            proxyContract: "UUPS",
            execute: {
                init: {
                    methodName: "initialize",
                    args: [
                        deployer,           // owner
                        process.env.OPERATOR_ADDRESS,
                        process.env.FEE_RON_ADDRESS,
                        process.env.FEE_TREASURY_ADDRESS,
                        process.env.FEE_OPS_ADDRESS,
                        gameResolver.address,
                        USDC_ADDRESS,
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

### Verify with Sourcify

```bash
cd contracts && npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
```

**Note trailing slash** in the endpoint URL. Without it: 404 error.

## Addresses Quick Reference

| Contract | Mainnet (2020) | Testnet Saigon (202601) |
|----------|----------------|------------------------|
| **USDC** | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| **VRF Coordinator** | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| **Chain ID** | 2020 | 202601 |
| **RPC HTTP** | `https://api.roninchain.com/rpc` | `https://saigon-testnet.roninchain.com/rpc` |

## Ronin L2 Migration (OP Stack) — confirmado 12 mayo 2026

Ronin migra de sidechain a Ethereum L2 con **OP Stack de Optimism**. **Fecha confirmada: 12 mayo 2026, block #55,577,490, ~10h downtime**. RON sigue como gas token (custom gas token de OP Stack). DA via EigenDA. Block times post-hardfork: **100–200ms** (vs 3s actuales).

**Cambios económicos paralelos al hardfork (contexto)**:
- **Inflación RON: >20% → <1%** (Proof of Distribution reemplaza emisiones a validadores pasivos por recompensas a builders activos según Builder Score: gas generado, treasury revenue, TVL, mindshare).
- **Marketplace fee 0.5% → 1.25%** al Treasury.
- **CREATE2 factory canónico (`0x4e59b...`) deja de estar blacklisted** post-hardfork.
- **Block time 3s → 100–200ms** — invariantes de tiempo basadas en `block.number` cambian dramáticamente. Si usas `CancelTooEarly` u otras ventanas con block deltas, recalibra: lo que ahora es ~5min (100 blocks × 3s) post-hardfork será ~10–20s. Considera migrar a `block.timestamp` para timing semántico.

### New Gas Model: Dual-Fee Structure

Post-migration, every transaction pays **two fees**:

| Component | Description | Impact |
|-----------|-------------|--------|
| **L2 execution fee** | Same EVM opcodes, EIP-1559 on L2. Base fee will drop from 20 gwei floor to micro-gwei range. | Execution gets **cheaper** |
| **L1 data fee** (NEW) | Cost to post tx data to Ethereum via EigenDA. Driven by tx calldata/bytecode size × L1 base fee. | Adds **variable cost** based on L1 congestion |

The L1 data fee can be **90–99% of total cost** during L1 congestion. Post-migration, **optimize calldata size over opcode gas**.

**On-chain estimation** available via OP Stack predeploy `GasPriceOracle` at `0x420000000000000000000000000000000000000F`.

### VRF Impact

Ronin VRF is native (not an OP Stack predeploy) — Sky Mavis must explicitly migrate it.

| Risk | Detail | Mitigation |
|------|--------|------------|
| Coordinator address change | Hardfork may redeploy at new address | Make VRF coordinator address configurable via admin setter |
| `callbackGasLimit` recalibration | L2 gas pricing changes; 500k may be too high/low | Make configurable; monitor post-migration |
| `gasPriceToFulfill` invalid | Current `basefee * 2 + 20 gwei` assumes 20 gwei floor | Recalculate with new sub-gwei L2 base fee |
| `msg.value` for VRF fee | Fee formula may change with new gas model | Monitor Ronin docs for updated VRF pricing |
| `block.number` semantics | 100–200ms blocks vs current 3s; block numbers ≠ L1 blocks | Audit any block-number-dependent timing logic (e.g., `CancelTooEarly`) |

### Contract Compatibility

**Safe (EVM-equivalent):** All Solidity opcodes, OZ contracts, UUPS proxy, `hardhat-deploy`, USDC (ERC-20), custom errors/events, `TSTORE`/`TLOAD`.

**Needs verification post-migration:**
- VRF Coordinator address
- Chain ID (may change from 2020) — affects EIP-712 `DOMAIN_SEPARATOR`
- `block.basefee` returns L2-only base fee (not L1 component)
- Gas price floor (20 gwei) — likely removed
- RPC endpoints — will change
- Sourcify verification endpoint

### Deploy Strategy

1. **Now**: Deploy on current chain. Make VRF params configurable (not hardcoded). Use UUPS proxy for post-migration upgrades. Document storage layout.
2. **Pre-hardfork**: Test on Ronin L2 testnet when available. Verify VRF, USDC, proxy upgrades work.
3. **Hardfork window**: `pause()` system. Verify contracts accessible at same addresses. Test VRF callback. Verify USDC. `unpause()`.
4. **Post-migration**: Update VRF gas params. UUPS upgrade if logic changes needed. Re-verify Sourcify. Monitor gas costs and adjust tier economics if L1 data fee impacts margins.

> **Deep dive**: See [references/ronin-l2-migration.md](references/ronin-l2-migration.md)

## Reference Map

| File | When to read |
|------|-------------|
| [references/uups-hardhat-deploy.md](references/uups-hardhat-deploy.md) | Writing deploy scripts, configuring UUPS proxy, upgrading contracts |
| [references/vrf-integration.md](references/vrf-integration.md) | Implementing VRF request/callback, estimating VRF costs, debugging VRF |
| [references/gas-optimization.md](references/gas-optimization.md) | Optimizing storage layout, reducing gas in hot paths |
| [references/testing-patterns.md](references/testing-patterns.md) | Writing tests, mocking VRF, test structure, fixtures |
| [references/ronin-l2-migration.md](references/ronin-l2-migration.md) | L2 migration compatibility, gas model changes, VRF post-migration, deploy strategy |

## Project Docs (source of truth)

| Doc | Content |
|-----|---------|
| `docs/SPEC.md` | Full contract spec, functions, structs, events |
| `docs/RONIN.md` | Ronin ecosystem, addresses, SDKs, RPC, guidelines |
| `docs/SECURITY.md` | Invariants, edge cases, audit checklist |
| `docs/ECONOMY.md` | Tiers, fee formula, distribution |
| `docs/GAMES.md` | Game resolution logic, plugin system |

**Always read the relevant doc BEFORE implementing.** Docs are the source of truth.
