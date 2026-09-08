---
name: solidity-ronin
description: >-
  Smart contract development on Ronin blockchain (now Ethereum L2 via OP Stack, migrated 2026-05-12)
  with Solidity 0.8.28 (project pin) / 0.8.36 (latest compiler), UUPS proxy via hardhat-deploy,
  Ronin VRF integration, OpenZeppelin v5.7.0 (stable), Slither 0.11.x + Aderyn static analysis,
  Foundry v1.7.1 (test patterns). Sourcify verification.
  Use when writing Solidity contracts, deploying to Ronin/Saigon, integrating VRF, or working with
  hardhat-deploy and UUPS proxies. Triggers on .sol files, hardhat.config, deploy/ scripts,
  CryptoDuelsVault, GameResolver, VRF, UUPS, proxy, Ronin, Saigon, Create3, RateLimiter.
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
  lastVerified: "2026-09-08"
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

> **Verificado: 2026-08-25** (refresh post-merge). **Hardfork L2 COMPLETADO: 12 mayo 2026** (block 55,577,490). Ronin es ahora Ethereum L2 (OP Stack).

These rules override default Solidity/EVM knowledge. Violating any = broken deploy or lost funds.

| # | Rule | Why |
|---|------|-----|
| 1 | **UUPS only** — NEVER `TransparentUpgradeableProxy` + OZ v5 | OZ v5 auto-creates ProxyAdmin, which is NOT whitelisted on Ronin. Deploy fails silently. |
| 2 | **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` | Same ProxyAdmin issue. `hardhat-deploy` (v2 / rocketh, ya portado a Hardhat 3) maneja UUPS correctamente en Ronin. **Hardhat ^3.16.0** — latest stable (2026-09-07). 3.15.0: templates default to Solidity 0.8.34 + forge-std v1.16.2 ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)); config parsing ported to Rust (faster compilation). 3.16.0: new opt-in plugin `hardhat-slang-solx` (~5x faster compilation, does not replace solc) ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)). 3.14.0: gas snapshot cheatcode uses BigInt, Holesky testnet removed. **Sin breaking changes** desde 3.9.x. **hardhat-deploy 2.0.26** (2026-08-30): fork run now **rejects `--reset`** — prevents accidental deletion of deployment records ([rocketh 0.21.0](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0)); `env.capturedTransactions` for tx history per run; use `--is-fork` flag instead of `HARDHAT_FORK` env var ([hardhat-deploy 2.0.26](https://github.com/wighawag/rocketh/releases/tag/hardhat-deploy%402.0.26)). |
| 3 | **VRF has NO subscriptions** — pay with `msg.value` directly | Ronin VRF ≠ Chainlink VRF. No `VRFCoordinatorV2`, no subscription IDs, no LINK. |
| 4 | **VRF callback is `_fulfillRandomSeed(bytes32, uint256)`** (internal) | The coordinator calls `rawFulfillRandomSeed` externally, which routes to this internal override. |
| 5 | **EIP-1559 active en L2 — floor de 20 gwei ELIMINADO** | NEVER hardcode gas price. Use `provider.getFeeData()`. En la sidechain el floor era 20 gwei. **Post-hardfork L2 OP Stack: basefee cae a micro-gwei**. Para VRF: hacer `gasPriceToFulfill` configurable. No usar literales de gwei hardcodeados. |
| 6 | **No `selfdestruct`** | Blacklisted by Ronin guidelines. |
| 7 | **No returnbomb** | Do not return arbitrary amounts of data to callers. |
| 8 | **CREATE2 factory canónico `0x4e59b...` YA disponible** | El blacklist se levantó con el hardfork L2 (completado 12 mayo 2026). Puedes usar el factory canónico de Arachnid directamente. La alternativa `0x47211409ff98f42834203db289387c71e2275eae` sigue funcionando. |
| 9 | **Sourcify URL needs trailing slash** | `https://sourcify.roninchain.com/server/` — without `/` it 404s. |
| 10 | **EVM version — siempre pinear explícitamente** | Post-hardfork OP Stack, el target EVM se alinea con Ethereum L1 (Amsterdam actualmente). **Default solc 0.8.36 = `amsterdam`** (cambiado de `osaka` en 0.8.31). Si usas solc ≥ 0.8.30 sin pinear, compilarás para un EVM más nuevo del que soporta Ronin L2 hoy. Set `evmVersion: "amsterdam"` explícito. Verificar con docs.roninchain.com qué fork EVM soporta la red actualmente. |
| 11 | **Solidity 0.8.34 obligatorio si `--via-ir`** | Bug high-severity en 0.8.28–0.8.33 reportado por Hexens (feb 2026): borrar simultáneamente vars transient + persistent del mismo tipo en pipeline IR emite el opcode equivocado (`sstore`/`tstore` cruzados) por colisión de helpers Yul. **CryptoDuels NO usa `--via-ir` por defecto** — solo crítico si lo activamos. Update profiláctico recomendado. |
| 12 | **OZ v5.6 import shift (breaking en próxima major)** | Desde v5.5: `Initializable`, `UUPSUpgradeable`, `ReentrancyGuard`, `ReentrancyGuardTransient`, `ERC721Holder`, `ERC1155Holder` movidos a `@openzeppelin/contracts`. En v5.6+: ya **no transpilados** — los alias en `-upgradeable` redirigen pero **serán removidos en la próxima major (v6)**. Update imports ahora. `ReentrancyGuardUpgradeable` (variante stateful con `__ReentrancyGuard_init`) sigue en `contracts-upgradeable`. |
| 13 | **OZ v5.6 ECDSA change** | Signature malleability protection partly deprecated in v5.6. CryptoDuels no usa ECDSA directo en contratos (viem maneja firmas SIWE off-chain), pero awareness for future features. |
| 14 | **OZ v5.6.0: ERC1967Proxy/TransparentUpgradeableProxy require `initialize()`** | OZ v5.6.0 now mandates `initialize()` during construction of ERC1967Proxy and TransparentUpgradeableProxy — reverts with `ERC1967ProxyUninitialized` if not called ([PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906)). CryptoDuels uses UUPS (not TransparentProxy) but the upgrade path via `hardhat-deploy proxy: true` can be affected if proxy is created without initialization. |
| 15 | **Hardfork L2 completado — acciones pendientes NOW** | El hardfork OP Stack **se ejecutó el 12 mayo 2026 (block 55,577,490, ~10h downtime). Ronin es ahora Ethereum L2.** Acciones activas: (1) re-validar `gasPriceToFulfill` para VRF — el floor de 20 gwei desaparece en L2, basefee cae a micro-gwei; (2) verificar RPC endpoints en docs.roninchain.com; (3) re-verificar contratos en Sourcify post-migración; (4) auditar cualquier lógica de timing con `block.number` — bloques ahora 100–200ms. VRF coordinator y USDC confirmados sin cambio de address. |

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

**Gas recommendation (post-L2 migration):** `callbackGasLimit = 500_000`. Para `gasPriceToFulfill`: el floor fijo de 20 gwei ya no aplica en L2 (basefee puede ser micro-gwei). **Usar `block.basefee * 2 + 1 gwei` como mínimo**, y hacer el parámetro configurable vía admin setter. Monitorear docs.roninchain.com para el nuevo VRF fee formula post-migración.

> **Post-hardfork (2026-05-12)**: la fórmula `basefee*2 + 20 gwei` era válida en sidechain. En L2 OP Stack el `block.basefee` cae drásticamente — el componente `+20 gwei` puede ser excesivo o irrelevante. Hacer el multiplicador y el offset configurables.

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
> **OZ v5.6.1** (Feb 27, 2026): Last stable release. **SafeERC20.tryGetDecimals()** — attempts `getDecimals()` via `staticcall` and returns `bool` + optional `uint8`, preventing silent truncation on ERC-20s with variable decimals. Not used in CryptoDuels (USDC fixed 6 decimals) but useful if adding tokens with non-standard decimals. **Also in v5.6.1: InteroperableAddress** parsing overflow fix ([PR #6372](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6372)) — irrelevant for CryptoDuels. **No breaking changes** between v5.6.0 → 5.6.1.

> **OZ v5.7.0** (Jul 29, 2026): **Now stable** — was RC, now final. [Release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)
> - **EIP712 ShortString constraint** (≤31 bytes) — new breaking change, storage fallback removed ([#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631))
> - **`at()` → `pos()` deprecation** in Checkpoints, EnumerableMap, EnumerableSet ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494))
> - **Create3, RateLimiter, SimulateCall, ERC1967Clones** — all now stable (were RC)
> - **ERC721 transfer signature change** — 3-arg `IERC721Transfer` struct (breaking for external callers, not inheritors)
> - **SafeERC20.tryGetDecimals()** — safe decimals probe
> - **AccessManager.canCall** — `setAuthority` treatment change ([#6388](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6388))
> - **ERC4337Utils / IERC4337** — draft prefix dropped ([#6581](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6581))
> **CryptoDuels status**: `--skip` for the EIP712 constraint (no EIP712 usage), `--warn` for `at()` deprecation (migrate when convenient), `--note` for stable features (Create3, RateLimiter, SimulateCall, ERC1967Clones). No breaking changes impact current codebase.

> **OZ v5.6** (Feb 2026) breaking changes that don't affect CryptoDuels: `Strings.escapeJSON`, ERC1155/ERC1967Proxy init, `Memory.x` changes ([PRs #6344 #6170 #5906 #6348 #6340](https://github.com/OpenZeppelin/openzeppelin-contracts/pulls)). The only migration-impact change is the reorganization of which package certain contracts live in — see import shift below.

---

## OpenZeppelin v5.7.0 — Stable (2026-07-29)

> **OZ v5.7.0 stable** released 2026-07-29. [Release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0) · [Changelog](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)

### EIP712 ShortString constraint ([#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631))
`name` and `version` in EIP712 must now fit in a **ShortString** (≤31 bytes). If they don't, deployment fails with `ShortStringTooShort`. Previously, oversized strings fell back to storage slot 0 — now eliminated entirely. This is a **breaking change for contracts that use non-standard EIP712 names >31 bytes**. CryptoDuels doesn't use EIP712 directly (SIWE handles auth), but any future contract with EIP712 must ensure name/version ≤31 bytes.

### `at()` → `pos()` deprecation ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494))
`at()` deprecated in favor of `pos()` in:
- `Checkpoints` (e.g., `Checkpoints.uint256().latest().pos()`)
- `EnumerableMap` and `EnumerableSet`
Not breaking — `at()` still works with deprecation warnings. Migrate when convenient.

### Stable features (previously RC, now stable)

| Feature | Status | CryptoDuels relevance |
|---------|--------|----------------------|
| `Create3` library | ✅ stable | Deterministic proxy deployment — still useful for future UUPS deployments |
| `RateLimiter` library | ✅ stable | Token bucket + sliding window — useful for operator wallet rate limiting |
| `SimulateCall` | ✅ stable | Pre-flight simulation before upgrades — useful for Safe multi-sig upgrade flow |
| `ERC1967Clones` | ✅ stable | ERC1967Clones implementation — for clone deployments, not UUPS |

### Other v5.7 additions
- Same v5.6.1 features carried through: `SafeERC20.tryGetDecimals()`, `InteroperableAddress` overflow fix ([#6372](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6372))
- `AccessManager.canCall` treats `setAuthority` differently ([#6388](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6388))
- `ERC4337Utils` / `IERC4337` dropped `draft` prefix — ERC-4337 finalized ([#6581](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6581))

### ERC721 `transfer` signature change
`transfer`/`safeTransfer` now use a 3-argument signature with `IERC721Transfer` struct instead of old 1-param signature. This is a **breaking change for external callers but not for inheritors**. CryptoDuels doesn't directly inherit ERC721 so no impact.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;  // Project pin — update to 0.8.36+ with EVM pin check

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
  - OZ v5.6.x: `tryGetDecimals()` — safe decimals probe for tokens with variable decimals. Returns `(bool success, uint8 decimals)`. Not used in CryptoDuels (USDC fixed 6 decimals) but useful if adding multi-token vault.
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
| 0.8.29 | Custom storage layouts (`layout at`), Osaka EVM, EOF backend (experimental) | Low — none used |
| 0.8.30 | Default EVM → `prague` | **Pin `evmVersion: "cancun"`** explicitly; Prague opcodes not yet supported on Ronin L2 |
| 0.8.31 | Default EVM → `osaka` (Fusaka network, string es `osaka`), CLZ opcode (EIP-7939), deprecation warnings for 0.9.0 (`send`/`transfer`, ABI coder v1, `virtual` modifiers) | Pin EVM version; review 0.9.0 deprecations NOW |
| 0.8.32–33 | Bugfix: storage array copy bug, hotfix backwards-compat regression | Low — upgrade no urgente |
| **0.8.34** | **Critical IR bugfix**: `delete` on transient + persistent same-type vars in `--via-ir` mixed opcodes | Upgrade si usas `--via-ir` + transient storage deletes |
| **0.8.36** | **EOF backend experimental removed** (EOF rejected from Fusaka, no longer experimental) — [source](https://soliditylang.org/blog/2026/07/09/solidity-0.8.36-release-announcement). **Default EVM version changed: `osaka` → `amsterdam`** — [source](https://github.com/argotorg/solidity/releases/tag/v0.8.36). **SSA CFG experimental gains stack-to-memory spilling** — fixes stack-too-deep without `--via-ir` ([source](https://soliditylang.org/blog/2026/07/09/solidity-0.8.36-release-announcement)). **solc optimizer disabled by default** — Foundry v1.0.0 (2026-02-10) changed solc optimizer from enabled→disabled by default, affects gas reports in tests — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0) | **Pin `evmVersion: "amsterdam"` explicitly** — no `osaka`/`prague`/`cancun`. Revisar gas reports si usas Foundry v1.0+ (optimizer disabled cambia gas numbers). SSA CFG experimental: si tienes stack-too-deep, habilitar `--experimental-eof` para probar. |
| **Foundry v1.0.0** | **`testFail*` pattern removed entirely** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **`expectRevert` cheatcode disabled for internal calls by default** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **solc optimizer disabled by default** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **New lints**: `protected-vars`, `unsafe ecrecover`, `unsafe ERC721 mint`, `selector collisions`, `enumerable loop removal`, `boundary tautology compositions`, `balance reentrancy` — [source](https://github.com/foundry-rs/foundry/releases/tag/nightly-5aff6cd84d44310087aacca088500cc147f5a0bf) | CryptoDuels: si usas `testFail*` en tests Foundry, migrar a `vm.expectRevert`. Si usas `expectRevert` en llamadas internas, habilitar con flag. Gas reports de tests cambian con optimizer disabled. Revisar lints nuevos. |
| **Foundry v1.7.1** ( Forge/Anvil update ) | **`error()` cheatcode replaced by `err()`** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.7.1). **`solc 0.8.35` keyword warning fix** — `ERC7201` comptime builtin now emits keyword warning instead of syntax error ([#14615](https://github.com/foundry-rs/foundry/pull/14615)). **`reverter-address` enforcement for CREATE frames** ([#14619](https://github.com/foundry-rs/foundry/pull/14619)). **`expectEmit` reverts now preserved** ([#14615](https://github.com/foundry-rs/foundry/pull/14615)). | **MIGRATE `error()` → `err()`** en tests Foundry. Si usas `vm.error()` para reverts, cambia a `vm.err()`. `expectEmit` comportamiento corregido — si tienes tests que dependen de la vieja behavior, ajustar. Slither 0.11.6 soporta `ERC7201` comptime builtin — compatible si agregas contratos ERC7201. |
| **forge-std 1.16.2** (Jun 30, 2026) | Cheatcode updates, NatSpec improvements over 1.16.1. No breaking changes. Compatible con Foundry v1.7.1+ y Hardhat 3.13+. | Update `lib/forge-std` to 1.16.2. No migration needed — purely additive. |
| **OZ v5.7** | **Stable** (2026-07-29, [release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)): Create3, RateLimiter, SimulateCall, ERC1967Clones are now stable. **EIP712 ShortString constraint** (≤31 bytes) — breaking change ([#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)). **`at()` → `pos()` deprecated** in Checkpoints/EnumerableMap/EnumerableSet ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)). **ERC721 `transfer`** now uses 3-arg `IERC721Transfer` struct. SafeERC20.tryGetDecimals(), AccessManager.canCall fix, ERC4337 draft removal — all stable. | No breaking changes for CryptoDuels: no EIP712 usage, no direct ERC721 inheritor. Create3, RateLimiter, SimulateCall now stable — consider using for Safe upgrade flow (`SimulateCall`) and future deterministic deploys (`Create3`). Migrate `at()` → `pos()` when convenient. |

**Action**: Pin `solc: "0.8.28"` en hardhat config explícitamente. Al actualizar: siempre verificar EVM version default (`amsterdam` desde 0.8.36) y lista de deprecaciones 0.9.0. La solc latest estable es `0.8.36` (julio 2026). Foundry v1.0+: optimizer disabled cambia gas reports — ajustar tests.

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

## Static Analysis — Slither 0.11.x + Aderyn

Usar Slither + Aderyn como segundo opinion post-compilacion. El CI debe ejecutar ambos antes de deploy.

| Herramienta | Version | Proposito | Comando base |
|-------------|---------|-----------|-------------|
| **Slither** | 0.11.6+ | Analisis estatico — detecta anti-patterns, vulnerabilidades, centralization risks | `slither .` (desde carpeta `contracts/`) |
| **Aderyn** | latest | Analisis estatico complementario — deteccion de vulnerabilidades semânticas | `aderyn .` (desde carpeta `contracts/`) |

**Slither 0.11.6** (2026): Soporte para `solc 0.8.35` ERC7201 comptime builtin ([PR #3015](https://github.com/crytic/slither/pull/3015)). Compatibilidad con OZ v5.7 — verificar false positives en UUPS + Ronin. Slither MCP server disponible para integrar en CI/CD.

**Ronin-specific false positives comunes**:
- `solc-version` — False positive porque `0.8.28` < latest. Ignorar — 0.8.28 es la version estable en Ronin.
- `immutable-state` — False positive in `feeReceiverRON`, `feeReceiverTreasury` — diseño deliberado.
- `self-destruct` — Deteccion correcta, NO usar `selfdestruct` nunca (Regla #6).

**CI recommended**:
```bash
cd contracts
npx slither . --detectable-assertions 2>/dev/null | tee slither-report.md
npx aderyn . --output aderyn-report.md --json aderyn-report.json
```

Ver `slither-analysis` skill para configuracion avanzada de detectores, false positive handling para UUPS + OZ v5, Ronin-specific patterns, y triage-by-severity.
Ver `aderyn-analysis` skill para configuracion centralization risks, report interpretation, y auditor-mode.

## Deploy & Verify

### Deploy with hardhat-deploy

```bash
cd contracts && npx hardhat deploy --network saigon    # testnet
cd contracts && npx hardhat deploy --network ronin      # mainnet
```

**hardhat-deploy 2.0.26+ breaking change**: fork run now rejects `--reset` flag — prevents accidental deletion of deployment records. Use `--is-fork` instead of `HARDHAT_FORK` env var ([rocketh 0.21.0](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0), [hardhat-deploy 2.0.26](https://github.com/wighawag/rocketh/releases/tag/hardhat-deploy%402.0.26)).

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

## Ronin L2 Migration (OP Stack) — COMPLETADO 12 mayo 2026

Ronin migró de sidechain a Ethereum L2 con **OP Stack de Optimism**. **Hardfork ejecutado: 12 mayo 2026, block #55,577,490, ~10h downtime. Ronin es ahora Ethereum L2.** RON sigue como gas token (custom gas token de OP Stack). DA via EigenDA. Block times: **100–200ms** (vs 3s anteriores).

**Cambios económicos ya activos**:
- **Inflación RON: >20% → <1%** (Proof of Distribution — recompensas a builders activos según gas generado, TVL, mindshare).
- **Marketplace fee 0.5% → 1.25%** al Treasury. Sequencer profits también al Treasury.
- **CREATE2 factory canónico (`0x4e59b...`) ya disponible** — blacklist levantado.
- **Block time 3s → 100–200ms** — si tu contrato usa `block.number` para timing (e.g. `CancelTooEarly`), recalibra AHORA: 100 blocks = ~10–20s (antes ~5min). Migra a `block.timestamp` para ventanas semánticas.

### New OP Stack Predeploys (disponibles post-hardfork)

| Predeploy | Address | Uso |
|-----------|---------|-----|
| `GasPriceOracle` | `0x420000000000000000000000000000000000000F` | Estimar L1 data fee on-chain (`getL1Fee(bytes)`) |
| `L1Block` | `0x4200000000000000000000000000000000000015` | Leer contexto L1 (base fee, blob base fee, timestamp) |
| `L2CrossDomainMessenger` | — | Mensajería L1↔L2 (bridge) |

### New Gas Model: Dual-Fee Structure

Post-migration, every transaction pays **two fees**:

| Component | Description | Impact |
|-----------|-------------|--------|
| **L2 execution fee** | Same EVM opcodes, EIP-1559 on L2. Base fee will drop from 20 gwei floor to micro-gwei range. | Execution gets **cheaper** |
| **L1 data fee** (NEW) | Cost to post tx data to Ethereum via EigenDA. Driven by tx calldata/bytecode size × L1 base fee. | Adds **variable cost** based on L1 congestion |

The L1 data fee can be **90–99% of total cost** during L1 congestion. Post-migration, **optimize calldata size over opcode gas**.

**On-chain estimation** available via OP Stack predeploy `GasPriceOracle` at `0x420000000000000000000000000000000000000F`.

### VRF Impact (post-hardfork)

Ronin VRF es nativo (no OP Stack predeploy) — Sky Mavis lo migró con el hardfork.

| Estado | Detail | Acción |
|--------|--------|--------|
| ✅ Coordinator address sin cambio | Verificado post-hardfork: `0x16a62a921e7fec5bf867ff5c805b662db757b778` (mainnet) | Ninguna |
| ⚠️ `gasPriceToFulfill` inválido | `basefee*2+20gwei` asumía floor 20gwei de sidechain; L2 basefee es micro-gwei | **Recalibrar NOW** — hacer configurable via admin setter |
| ⚠️ `callbackGasLimit` pendiente de validar | L2 gas pricing cambia; 500k puede ser excesivo/insuficiente | Monitorear post-deploy; hacer configurable |
| ⚠️ `msg.value` for VRF fee | Fee formula puede cambiar con nuevo gas model L2 | Monitor docs.roninchain.com para VRF pricing actualizado |
| ✅ `block.number` semantics | Bloques 100–200ms; callback VRF es más rápido | Audit lógica de timeout (e.g., `CancelTooEarly`) si usa block deltas |

### Contract Compatibility (post-hardfork)

**Confirmado compatible:** All Solidity opcodes, OZ contracts, UUPS proxy, `hardhat-deploy`, USDC (ERC-20 address sin cambio), custom errors/events, `TSTORE`/`TLOAD`.

**Estado post-migración:**
- ✅ VRF Coordinator address — sin cambio (verificado)
- ✅ Chain ID mainnet — sigue siendo `2020` (confirmado, no cambió)
- ⚠️ `block.basefee` — retorna L2-only base fee, NO incluye L1 data component
- ✅ Gas price floor 20 gwei — eliminado (L2 basefee micro-gwei)
- ⚠️ RPC endpoints — verificar con docs.roninchain.com (pueden haber cambiado)
- ⚠️ Sourcify endpoint — re-verificar; puede haber cambiado post-migración
- ✅ EIP-712 `DOMAIN_SEPARATOR` — Chain ID `2020` sin cambio, no afecta

### Deploy Strategy (post-hardfork, eres aquí)

1. **NOW — primera prioridad**: Verificar que los contratos responden en la nueva L2. VRF coordinator y USDC confirmados sin cambio de address.
2. **NOW**: Recalibrar `gasPriceToFulfill` para VRF — basefee L2 es micro-gwei, el formula `basefee*2+20gwei` da valores erráticos. Hacer el parámetro configurable y ajustar.
3. **NOW**: Auditar toda lógica con `block.number` para timing — bloques ahora 100–200ms. Migrar a `block.timestamp`.
4. **Próximos días**: Re-verificar contratos en Sourcify (endpoint puede haber cambiado). Actualizar RPC endpoints en backend/frontend.
5. **Ongoing**: Monitorear L1 data fee — puede ser 90–99% del costo total tx durante congestion Ethereum. Usar `GasPriceOracle` predeploy en `0x420000000000000000000000000000000000000F` para estimación on-chain.
6. **Si necesitas UUPS upgrade**: Documentar storage layout antes. Deploy implementación nueva. Llamar `upgradeToAndCall` desde Gnosis Safe.

> **Proof of Distribution**: Post-hardfork, builders activos (contratos con gas generado, TVL, mindshare) reciben recompensas RON automáticas. Registrar CryptoDuels en el sistema de builder rewards en Ronin cuando esté live. Ver `app.roninchain.com/verified-contracts` para verificar contratos on-chain.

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
