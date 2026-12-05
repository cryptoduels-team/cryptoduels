---
name: solidity-ronin
description: >-
  Smart contract development on Ronin blockchain (now Ethereum L2 via OP Stack, migrated 2026-05-12)
  with Solidity 0.8.38 (project pin, `evmVersion: "prague"` — ADR-0028), UUPS proxy via hardhat-deploy,
  Ronin VRF integration, OpenZeppelin v5.7.0 (stable), Slither 0.11.x static analysis
  (Aderyn retired 2026-11-13 — npm publisher removed),
  Foundry v1.10.1 (test patterns). Sourcify verification. Hardhat ^3.21.2 (project pin) / 3.23.0 (latest).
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
  lastVerified: "2026-12-05"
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
| 2 | **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` | Same ProxyAdmin issue. `hardhat-deploy` (v2 / rocketh, ya portado a Hardhat 3) maneja UUPS correctamente en Ronin. **Hardhat ^3.21.2** (project pin). 3.15.0: templates default to Solidity 0.8.34 + forge-std v1.16.2 ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)); config parsing ported to Rust. 3.16.0: opt-in plugin `hardhat-slang-solx` (~5x compilation, does not replace solc) ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)). 3.17.0: no breaking from 3.16.x ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0)). 3.18.0: pre-Byzantium hardforks removed from `hardfork`/`hardforkHistory` — EDR cannot execute them ([PR](https://github.com/NomicFoundation/hardhat/pull/8574)); Solidity test profiles ([PR](https://github.com/NomicFoundation/hardhat/pull/8590)); EDR v0.22.0 ([PR](https://github.com/NomicFoundation/hardhat/pull/8635)); hardhat-mocha → mocha 12 ([PR](https://github.com/NomicFoundation/hardhat/pull/8624)); secp256k1 native in EDR ([PR](https://github.com/NomicFoundation/hardhat/pull/8595)).  3.19.0 (2026-10-08): experimental Amsterdam hardfork support — EIP-7976, EIP-7981, EIP-7997, EIP-8024, EIP-8037 ([PR #8680](https://github.com/NomicFoundation/hardhat/pull/8680)). 3.20.0 (2026-10-13): compilation perf improvement (JSON parse/stringify — [PR #8565](https://github.com/NomicFoundation/hardhat/issues/8565)); expanded Amsterdam EIPs (EIP-2780 resource-based gas, EIP-8246 self-destruct burn); `lastFrameGas`/`snapshotGasLastFrame` record CREATE2 frames for gas snapshot testing ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)). 3.21.0 (2026-10-22): EIP-7954 experimental, Amsterdam en Hoodi, EDR v0.24.0, y fix del L1 data fee en redes OP simuladas — relevante para Ronin ([release](https://github.com/NomicFoundation/hardhat/releases/tag/3.21.0)); 3.21.1: state gas EIP-8037 + gas accounting con isolate; 3.21.2 (2026-10-29, npm latest): patch ([releases](https://github.com/NomicFoundation/hardhat/releases)). El pin del repo es ^3.21.2 (bump 2026-11-x); sin upgrade obligatorio a 3.22/3.23.
  3.20.0 (2026-10-13): compilation perf improvement (JSON parse/stringify — [PR #8565](https://github.com/NomicFoundation/hardhat/issues/8565)); expanded Amsterdam EIPs: EIP-2780 (resource-based intrinsic gas, [PR #8710](https://github.com/NomicFoundation/hardhat/pull/8710)), EIP-8246 (self-destruct burn retention, [PR #8710](https://github.com/NomicFoundation/hardhat/pull/8710)); `lastFrameGas` and `snapshotGasLastFrame` cheatcodes now record CREATE/CREATE2 frames — useful for gas snapshot testing of UUPS proxy deploys ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)). 3.21.x (npm latest 3.21.2, 2026-10-29): EIP-7954 experimental (initcode 128 KiB, código 64 KiB), Amsterdam en Hoodi, EDR v0.24.0, `viemChain` en hardhat-viem 3.1.0, y fix del L1 data fee en redes OP simuladas ([releases](https://github.com/NomicFoundation/hardhat/releases)). No breaking changes. 3.22.0 (2026-11-12): aditivo — Amsterdam experimental ampliado (EIP-8038, cheatcodes `rollSlot`/`getSlotNumber`/`isIsolateMode`, tracer state gas); único cambio de comportamiento: `--coverage` sin contratos instrumentados ahora lanza error ([release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)). No toca el pin ^3.21.2. 3.23.0 (2026-11-26, npm latest): elimina `failurePersistFile` en fuzz; `maxTestRejects: 0` ahora desactiva el límite de rejects y requiere un timeout de fuzz — revisar fuzz config si el lockfile sube a 3.23 ([releases](https://github.com/NomicFoundation/hardhat/releases)). Nota: Hardhat 2.30.0 declaró el último hardfork soportado por la línea 2 — la migración oficial es a Hardhat 3, que el repo ya completó ([releases](https://github.com/NomicFoundation/hardhat/releases)). |
| 3 | **VRF has NO subscriptions** — pay with `msg.value` directly | Ronin VRF ≠ Chainlink VRF. No `VRFCoordinatorV2`, no subscription IDs, no LINK. |
| 4 | **VRF callback is `_fulfillRandomSeed(bytes32, uint256)`** (internal) | The coordinator calls `rawFulfillRandomSeed` externally, which routes to this internal override. |
| 5 | **EIP-1559 active en L2 — floor de 20 gwei ELIMINADO** | NEVER hardcode gas price. Use `provider.getFeeData()`. En la sidechain el floor era 20 gwei. **Post-hardfork L2 OP Stack: basefee cae a micro-gwei**. Para VRF: hacer `gasPriceToFulfill` configurable. No usar literales de gwei hardcodeados. |
| 6 | **No `selfdestruct`** | Blacklisted by Ronin guidelines. |
| 7 | **No returnbomb** | Do not return arbitrary amounts of data to callers. |
| 8 | **CREATE2 factory canónico `0x4e59b...` YA disponible** | El blacklist se levantó con el hardfork L2 (completado 12 mayo 2026). Puedes usar el factory canónico de Arachnid directamente. La alternativa `0x47211409ff98f42834203db289387c71e2275eae` sigue funcionando. |
| 9 | **Sourcify URL needs trailing slash** | `https://sourcify.roninchain.com/server/` — without `/` it 404s. |
| 10 | **EVM version — pineada a `prague`, no a `amsterdam`** | El pin del proyecto es `evmVersion: 'prague'` en `contracts/hardhat.config.ts` ([ADR-0028](../../docs/adr/0028-solc-0.8.38-and-prague-evm.md)). Ronin L2 demuestra soporte de **Prague**: los block headers de Saigon llevan `requestsHash` (EIP-7685), `blobGasUsed`/`excessBlobGas`/`parentBeaconBlockRoot` (Cancun, EIP-4844) y `withdrawalsRoot` (Shanghai), verificado contra el bloque 56.833.230 el 2026-10-25. **Osaka y Amsterdam NO se pinean**: no añaden campos de bloque, así que no se pueden probar desde los headers, y apuntar a un fork por encima de la cadena produce bytecode que puede fallar en runtime. Nunca dejes el default del compilador: fija `evmVersion` explícito. |
| 11 | **El proyecto SÍ compila con `viaIR: true` — la versión del compilador es crítica** | `contracts/hardhat.config.ts` tiene `viaIR: true` con `optimizer.runs: 200`: es lo que deja el vault en 21.454 bytes frente al límite EIP-170 de 24.576 (con la pipeline legacy eran 24.806). Con IR activo, **cualquier** bug del optimizador de Yul aplica a todo el código, no solo al que usa assembly. Por eso el pin es **0.8.38**: corrige **SOL-2026-7** (`YulOptimizerKnowledgeBaseStaleBookkeeping`), que afecta a 0.8.19–0.8.37 y puede sustituir una lectura por un valor obsoleto o eliminar una escritura necesaria ([ADR-0028](../../docs/adr/0028-solc-0.8.38-and-prague-evm.md)). Nunca bajes de 0.8.38 mientras `viaIR` siga activo. |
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
pragma solidity 0.8.38;  // Project pin (ADR-0028) — viaIR + evmVersion prague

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

## Solidity Version Notes (pin actual: 0.8.38)

The project targets `pragma solidity 0.8.38` with `evmVersion: "prague"` and `viaIR: true` ([ADR-0028](../../docs/adr/0028-solc-0.8.38-and-prague-evm.md)). Key awareness for older and newer versions:

| Version | Notable Change | Impact |
|---------|---------------|--------|
| 0.8.29 | Custom storage layouts (`layout at`), Osaka EVM, EOF backend (experimental) | Low — none used |
| 0.8.30 | Default EVM → `prague` | **Pin `evmVersion: "cancun"`** explicitly; Prague opcodes not yet supported on Ronin L2 |
| 0.8.31 | Default EVM → `osaka` (Fusaka network, string es `osaka`), CLZ opcode (EIP-7939), deprecation warnings for 0.9.0 (`send`/`transfer`, ABI coder v1, `virtual` modifiers) | Pin EVM version; review 0.9.0 deprecations NOW |
| 0.8.32–33 | Bugfix: storage array copy bug, hotfix backwards-compat regression | Low — upgrade no urgente |
| **0.8.34** | **Critical IR bugfix**: `delete` on transient + persistent same-type vars in `--via-ir` mixed opcodes | Upgrade si usas `--via-ir` + transient storage deletes |
| **0.8.37** (afectada por SOL-2026-7: no usar con `viaIR`) | **Security fix**: `delete` over bytes array element no longer zeroes full 32-byte word (memory corruption) — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.37). **Security fix**: Named params of custom errors now encoded in declaration order (not call-site order) — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.37). **Security fix**: Optimizer Yul reserved too little memory space for mutually recursive functions — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.37). **Feature**: `block.slotnum` (EIP-7843, EVM Amsterdam) — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.37). Old EVM versions deprecated: `constantinople`, `petersburg`, `istanbul`, `berlin` — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.37) | 0.8.37 queda **descartada** como pin: está dentro del rango de SOL-2026-7 (0.8.19–0.8.37) y el proyecto compila con `viaIR: true`. El pin es 0.8.38 (ADR-0028). `block.slotnum` requiere EVM Amsterdam, que Ronin **no** declara: no lo uses. |
| **0.8.36** | **EOF backend experimental removed** (EOF rejected from Fusaka, no longer experimental) — [source](https://soliditylang.org/blog/2026/07/09/solidity-0.8.36-release-announcement). **Default EVM version changed: `osaka` → `amsterdam`** — [source](https://github.com/argotorg/solidity/releases/tag/v0.8.36). **SSA CFG experimental gains stack-to-memory spilling** — fixes stack-too-deep without `--via-ir` ([source](https://soliditylang.org/blog/2026/07/09/solidity-0.8.36-release-announcement)). **solc optimizer disabled by default** — Foundry v1.0.0 (2026-02-10) changed solc optimizer from enabled→disabled by default, affects gas reports in tests — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0) | El proyecto pinea `prague`, no `amsterdam` (ADR-0028): Prague es lo que los headers de Saigon demuestran. Revisar gas reports si usas Foundry v1.0+ (optimizer disabled cambia gas numbers). SSA CFG experimental: si tienes stack-too-deep, habilitar `--experimental-eof` para probar. |
| **0.8.39** (latest, 2026-11-19) | **Security fix SOL-2026-8**: storage corruption al sobreescribir (por copia) un struct recursivo en storage que contiene un struct anidado — el fix añade un runtime overlap check (afecta 0.4.9–0.8.38, pipelines evmasm e IR). Sin breaking de compilación. Aviso nuevo: límites post-amsterdam EIP-7954 (64 KiB runtime / 128 KiB initcode) en vez de EIP-170/3860 — [release](https://www.soliditylang.org/blog/2026/11/19/solidity-0.8.39-release-announcement) · [advisory](https://www.soliditylang.org/blog/2026/11/19/overlapping-recursive-storage-struct-copy-corruption-bug/) | El pin del repo (0.8.38) precede al fix: los structs de `contracts/` son planos (`TierConfig`, `QueueEntry`, `DuelIntent`, `Duel`, `RequestStatus`, `Proof` — ningún struct anida structs), por lo que el bug no se manifiesta en el código actual. Regla: no introducir asignación storage→storage de structs que contengan structs anidados mientras el pin sea <0.8.39. El bump a 0.8.39 es no-breaking (sin breaking de compilación), pero cambiar el pin es una decisión de ADR, no un fix del skill. |
| **Foundry v1.0.0** | **`testFail*` pattern removed entirely** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **`expectRevert` cheatcode disabled for internal calls by default** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **solc optimizer disabled by default** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0). **New lints**: `protected-vars`, `unsafe ecrecover`, `unsafe ERC721 mint`, `selector collisions`, `enumerable loop removal`, `boundary tautology compositions`, `balance reentrancy` — [source](https://github.com/foundry-rs/foundry/releases/tag/nightly-5aff6cd84d44310087aacca088500cc147f5a0bf) | CryptoDuels: si usas `testFail*` en tests Foundry, migrar a `vm.expectRevert`. Si usas `expectRevert` en llamadas internas, habilitar con flag. Gas reports de tests cambian con optimizer disabled. Revisar lints nuevos. |
| **Foundry v1.7.1** ( Forge/Anvil update ) | **`error()` cheatcode replaced by `err()`** — [source](https://github.com/foundry-rs/foundry/releases/tag/v1.7.1). **`solc 0.8.35` keyword warning fix** — `ERC7201` comptime builtin now emits keyword warning instead of syntax error ([#14615](https://github.com/foundry-rs/foundry/pull/14615)). **`reverter-address` enforcement for CREATE frames** ([#14619](https://github.com/foundry-rs/foundry/pull/14619)). **`expectEmit` reverts now preserved** ([#14615](https://github.com/foundry-rs/foundry/pull/14615)). | **MIGRATE `error()` → `err()`** en tests Foundry. Si usas `vm.error()` para reverts, cambia a `vm.err()`. `expectEmit` comportamiento corregido — si tienes tests que dependen de la vieja behavior, ajustar. Slither 0.11.6 soporta `ERC7201` comptime builtin — compatible si agregas contratos ERC7201. |
| **Foundry v1.8.7** (2026-10-29) | Patch sobre 1.8.6: arregla regresiones del compile cache con dynamic test linking y RUSTSEC fixes — [release](https://github.com/foundry-rs/foundry/releases/tag/v1.8.7). | Upgrade sin riesgo desde cualquier 1.8.x. Sin cambios de comportamiento para CryptoDuels. |
| **Foundry v1.9.0** (2026-11-02) | **Breaking**: `--debug` abre SolDB y elimina el debugger built-in; `--debug-layout` eliminado; `--dump` escribe bundle SolDB. **`Vm.Gas`**: nuevo campo `gasStateUsed`; `gasTotalUsed` ahora excluye state gas por encima del reservoir. `--resume` falla si hay revert grabado con operaciones pendientes (`--broadcast --start-fresh` para rerun). `always_use_create_2_factory = true` cambia la dirección de deploy. Anvil mina inmediato por defecto (`--transaction-coalescing-window 5` restaura batching). `vm.deployCode` cobra creation gas al caller y aplica límite de initcode + state gas Amsterdam. `Vm.getRecordedLogs` ya no retorna logs de calls/creations revertidas — [release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0). **Nuevo**: SolDB debugger, fork reuse (`createSelectFork` en `setUp` ~26x más rápido), invariant shrinking hasta 35x, `forge properties` y `forge exploit`, snapshot fuzzing, `vm.storeTransient`/`vm.loadTransient`. | CryptoDuels no tiene scripts de debug ni tests que dependan de logs de calls revertidas: upgrade seguro. **Sí aplica**: si un test lee `Vm.getRecordedLogs()` después de un `try/catch` que revierte, ese log ya no aparece — usar `vm.expectEmit` en su lugar. Gas snapshots cambian por `gasStateUsed`/EIP-8037: re-baseline los snapshots de deploy UUPS antes de comparar. |
| **Foundry v1.10.1** (latest stable, 2026-11-26) | **`vm.bound` cambia el RNG por seed** — el replay de fuzz persistente puede divergir entre runs; gas de `expectRevert` halting revertido al de 1.9.0 ([release](https://github.com/foundry-rs/foundry/releases/tag/v1.10.1)). | El repo sigue en 1.8.x (pin): el bump a 1.10 atraviesa las breaking de 1.9.0 documentadas arriba (SolDB debugger, `Vm.getRecordedLogs`, gas snapshots) — decisión de dependencias, no del skill. |  
| **forge-std v1.17.0** (2026-09-30) | Supera el SHA `bf647bd6` del proyecto, que corresponde a **v1.16.2** (2026-06-30) — [release](https://github.com/foundry-rs/forge-std/releases/tag/v1.17.0). **Breaking**: `Vm.Gas` gana `gasStateUsed`, los inicializadores explícitos del struct necesitan actualizarse. **Nuevo**: librería `StdSecp256k1`, cheatcodes `getChainId`/`resolveEnv`, subpath `Config` para chain config sin RPC. | El pin del proyecto es un SHA en `package.json` (`github:foundry-rs/forge-std#bf647bd6`), no un tag. Mantener el SHA hasta que exista una tarea de dependencias: actualizar a `v1.17.0` es un cambio de `package.json` + `pnpm install`, fuera del alcance de este refresh. Si algún test inicializa `Vm.Gas` con literal posicional, el bump lo romperá. |
| **OZ v5.7** | **Stable** (2026-07-29, [release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)): Create3, RateLimiter, SimulateCall, ERC1967Clones are now stable. **EIP712 ShortString constraint** (≤31 bytes) — breaking change ([#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)). **`at()` → `pos()` deprecated** in Checkpoints/EnumerableMap/EnumerableSet ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)). **ERC721 `transfer`** now uses 3-arg `IERC721Transfer` struct. SafeERC20.tryGetDecimals(), AccessManager.canCall fix, ERC4337 draft removal — all stable. | No breaking changes for CryptoDuels: no EIP712 usage, no direct ERC721 inheritor. Create3, RateLimiter, SimulateCall now stable — consider using for Safe upgrade flow (`SimulateCall`) and future deterministic deploys (`Create3`). Migrate `at()` → `pos()` when convenient. |

**Action**: Pin `solc: '0.8.38'` + `evmVersion: 'prague'` + `viaIR: true` en hardhat config explícitamente (ADR-0028). Al actualizar: nunca heredes el EVM default del compilador — el proyecto fija `prague` a propósito (ADR-0028) — y revisa la lista de deprecaciones 0.9.0. La solc latest estable es `0.8.39` (2026-11-19, security fix de storage recursion — ver tabla); el pin del repo sigue siendo `0.8.38` (2026-10-22, security fix del Yul optimizer + preparación Glamsterdam; advierte `swapn`/`dupn`/`exchange` como futuras reserved keywords — [release](https://github.com/ethereum/solidity/releases/tag/v0.8.38)). Security fixes en 0.8.37: `delete` bytes array memory corruption, custom error param encoding order, optimizer Yul recursive memory. Foundry latest es v1.10.1 (2026-11-26); el proyecto sigue en 1.8.x — el bump pasa por las breaking de 1.9.0 (`Vm.getRecordedLogs`, gas snapshots, debugger SolDB) y 1.10.1 (`vm.bound` RNG por seed) (ver tabla). Hardhat ^3.21.2 (project pin; latest 3.23.0, 2026-11-26, ver tabla): 3.21.0 añade EIP-7954 experimental (initcode 128 KiB, código 64 KiB), Amsterdam en Hoodi, EDR v0.24.0 y `viemChain` en hardhat-viem; 3.21.1 corrige cheatcode display, state gas EIP-8037 y gas accounting con `isolate`; 3.21.2 es patch ([releases](https://github.com/NomicFoundation/hardhat/releases)). **Relevante para Ronin**: 3.21.0 corrige que las redes OP simuladas cobren el L1 data fee correctamente ([release 3.21.0](https://github.com/NomicFoundation/hardhat/releases/tag/3.21.0)) — impacta tests de coste de gas en `contracts/`. Pre-Byzantium hardforks eliminados (no impacta Ronin: el proyecto pinea `prague`), Solidity test profiles. El pin del repo es ^3.21.2 (bump 2026-11-x); sin upgrade obligatorio a 3.22/3.23. rocketh 0.23.0: validacion de chain-ID ahora RECHAZA si RPC no coincide — 0.23.1 la relaja para cadenas locales de desarrollo (31337/1337) — revisar config de tests (CryptoDuels no ha adoptado 0.23.x/2.0.30, sigue en 0.21.0/2.0.26 en el lockfile). rocketh 0.22.0: `legacy` transaction support. Latest npm a 2026-10-28: rocketh 0.26.2 / hardhat-deploy 2.3.0 ([releases](https://github.com/wighawag/rocketh/releases)).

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

## Static Analysis — Slither 0.11.x

Usar Slither como analisis estatico principal. **Aderyn está retirado**: upstream [README](https://github.com/cyfrin/aderyn) indica literalmente "Aderyn is retired and no longer maintained. There are no supported installation or upgrade paths." — sin nuevas releases ni soporte. **El retiro se completó en el review de skills 2026-11-30**: el script `security:aderyn`, el workflow `.github/workflows/aderyn.yml` y el gate local del pre-commit fueron eliminados. La opinión estática es Slither + revisión de dominio (ver `aderyn-analysis` skill como referencia histórica).

| Herramienta | Version | Proposito | Comando base |
|-------------|---------|-----------|-------------|
| **Slither** | 0.11.6+ | Analisis estatico — detecta anti-patterns, vulnerabilidades, centralization risks | `bash scripts/security-slither-wsl.sh` (desde root del repo) |
| **Aderyn** | ~~0.6.8+~~ RETIRADO | Upstream retirado (README oficial, sin soporte) | Deuda declarada en repo — script y workflow existentes |

> Slither es una herramienta Python (`slither-analyzer` pip), no un paquete npm. `pnpm dlx slither` siempre falla. El repo lo ejecuta a través de `scripts/security-slither-wsl.sh` (invocado por [`.github/workflows/slither.yml`](https://github.com/cryptoduels/cryptoduels/blob/main/.github/workflows/slither.yml)). El script configura un venv con Python ≤ 3.13 (0.11.6 crashea en 3.14) e instala `slither-analyzer==0.11.6` via pip.

**Slither 0.11.6** (latest, 2026-07-28, [release](https://github.com/crytic/slither/releases/tag/0.11.6)): soporte para `solc 0.8.35` ERC7201 comptime builtin ([PR #3015](https://github.com/crytic/slither/pull/3015)), soporte Hardhat v3 y Sourcify, y 17-27% mas rapido en el transitive closure. Detectores nuevos relevantes para los flujos de fondos de CryptoDuels: `msg-value-in-nonpayable`, `reentrancy-balance` (chequeos de balance dentro de funciones mutables) y `unindexed-event-address` (afecta los logs estructurados de movimientos de fondos). Flags nuevos: `--warn-unused-ignores` (detecta `slither-disable` innecesarios — util porque el repo arrastra supresiones por los false positives de UUPS) y el printer `entry-points` (lista las externals que cambian estado). `similar-names` fue eliminado en 0.11.0 por lento. Compatibilidad con OZ v5.7 — verificar false positives en UUPS + Ronin. Slither MCP server disponible para integrar en CI/CD.

**Ronin-specific false positives comunes**:
- `solc-version` — False positive: el detector compara con el último release y el pin del proyecto es deliberado (0.8.38 + `prague`, ADR-0028). Ignorar solo mientras el pin sea 0.8.38 o superior.
- `immutable-state` — False positive in `feeReceiverRON`, `feeReceiverTreasury` — diseño deliberado.
- `self-destruct` — Deteccion correcta, NO usar `selfdestruct` nunca (Regla #6).

**CI recommended**:
```bash
# Desde root del repo (workflow .github/workflows/slither.yml)
bash scripts/security-slither-wsl.sh "$PWD" "$PWD/skellier-results.json"
```

Ver `slither-analysis` skill para configuracion avanzada de detectores, false positive handling para UUPS + OZ v5, Ronin-specific patterns, y triage-by-severity.
Ver `aderyn-analysis` skill para configuracion centralization risks, report interpretation, y auditor-mode — aunque Aderyn está retirado, la skill existe como referencia histórica.

## Solidity Format — `forge fmt` (K&R, strict)

La casa usa **`forge fmt`** (K&R de Foundry), adoptado globalmente 2026-12-05 con
bytecode verificado intacto. El gate (`pnpm check:forge-fmt`) es ESTRICTO:
cualquier diff bloquea, y una ejecución rota (forge ausente, rc=1 sin diffs
parseables) falla cerrado. `forge fmt` en local antes del commit — segundos.
Reglas completas y fail-closed: [references/forge-fmt.md](references/forge-fmt.md).

## Deploy & Verify

### Deploy with hardhat-deploy

**Version note**: CryptoDuels pins `hardhat-deploy: ^2.3.0` and `rocketh: ^0.26.2` (`contracts/package.json`), resolved from lockfile. Deployment uses `contracts/package.json` scripts that encode preflight + compile + deploy.

```bash
pnpm --filter contracts run deploy:saigon    # testnet (preflight → compile → deploy)
pnpm --filter contracts run deploy:mainnet   # mainnet (preflight → compile → deploy)
```

**hardhat-deploy 2.4.0 / rocketh 0.26.4** (npm latest, 2026-11-18, [CHANGELOG](https://raw.githubusercontent.com/wighawag/rocketh/main/packages/hardhat-deploy/CHANGELOG.md) · [rocketh releases](https://github.com/wighawag/rocketh/releases)). hardhat-deploy NO está deprecado a favor de rocketh: ambos activos y mantenidos.

> **Historic notes** (outdated versions kept for reference):
> - **hardhat-deploy 2.3.0 / rocketh 0.26.2** (2026-10-28, npm latest anterior): baseline del lockfile del repo.
> - **rocketh 0.23.0** (2026-09-27, minor): non-fork runs **reject** startup on chain-id mismatch ([daa5edc](https://github.com/wighawag/rocketh/commit/daa5edc)). Private keys redacted in errors (`<redacted>`) ([f001ace](https://github.com/wighawag/rocketh/commit/f001ace)).
> - **rocketh 0.23.1** (2026-09-30, patch): restored `anvil --fork-url` on dev chains ([CHANGELOG](https://raw.githubusercontent.com/wighawag/rocketh/main/packages/rocketh/CHANGELOG.md)).
> - **hardhat-deploy 2.0.30** (patch): bumped rocketh to 0.23.0 ([CHANGELOG](https://raw.githubusercontent.com/wighawag/rocketh/main/packages/hardhat-deploy/CHANGELOG.md)).
> - **rocketh 0.22.0** (minor): `legacy` transaction support (`transactionType: 'legacy'`) ([release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.22.0)).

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

hardhat-deploy no tiene script dedicado para Sourcify; el comando canonico usa el binario local:

```bash
pnpm --filter contracts exec hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
```

Nunca `pnpm dlx hardhat` — `dlx` descarga una copia aislada fuera del proyecto. Usa el hardhat local instalado en `node_modules/` de `contracts/`.

**Note trailing slash** in the endpoint URL. Without it: 404 error.

## Addresses Quick Reference

| Contract | Mainnet (2020) | Testnet Saigon (202601) |
|----------|----------------|------------------------|
| **USDC** | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| **VRF Coordinator** | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| **Chain ID** | 2020 | 202601 |
| **RPC HTTP** | `https://api.roninchain.com/rpc` | `https://saigon-testnet.roninchain.com/rpc` |

> **RPC rate limits (docs.roninchain.com, 2026-11-24)**: los RPCs públicos están rate-limitados; para producción usar RPCs dedicados con SLA — [source](https://docs.roninchain.com/developers/network/). Afecta el worker (watchContractEvent/getLogs) y el deploy en mainnet.

## Reference material

El contenido de profundidad de este documento vive en [`references/ronin-l2-migration-op-stack-completado-1.md`](references/ronin-l2-migration-op-stack-completado-1.md): Ronin L2 Migration (OP Stack) — COMPLETADO 12 mayo 2026, Reference Map, Project Docs (source of truth).
