# Ronin L2 Migration (OP Stack) — Deep Reference

> Load this file only when working on L2 migration compatibility, gas model changes, or post-migration deploy strategy.

## Background

**Hardfork ejecutado: 12 mayo 2026, block 55,577,490 (~10h downtime). Ronin es ahora Ethereum L2.**

Ronin migró de Ethereum sidechain a full Ethereum L2 usando Optimism's OP Stack. The Governing Validators voted to adopt OP Stack over competing proposals from Arbitrum, Polygon, and ZKsync ("Ronin's Homecoming to Ethereum").

Key partners:
- **Optimism** — OP Stack core, Superchain membership
- **EigenLayer / EigenDA** — Data availability layer (NOT Ethereum calldata/blobs directly)
- **Boundless** — ZK validity proofs for fast withdrawals (future roadmap)
- **Conduit** — High-availability sequencing

## New Gas Model: Dual-Fee Structure

### Before (sidechain, pre-May 2026)
- Single fee: L2 execution gas × gas price
- Floor: effective gas price >= 20 gwei (Ronin-specific)
- RON as gas token

### After (OP Stack L2 — ACTIVE since 2026-05-12)
- **Two components**: L2 execution fee + L1 data fee
- RON remains the gas token (custom gas token feature of OP Stack)
- EIP-1559 active on L2 side; **`maxPriorityFeePerGas` floor = 20 gwei** (confirmed post-hardfork); `baseFee` dynamic, starts ~1 gwei

#### L2 Execution Fee
Same as current EVM execution. Gas costs per opcode are identical to Ethereum. The base fee is set by L2's own EIP-1559 mechanism and will likely be much lower than current 20 gwei floor (OP Stack L2s typically have micro-gwei base fees).

#### L1 Data Fee (NEW — this is the big change)
Every L2 transaction's data must be posted to L1 (Ethereum) for security. This incurs an additional fee:

```
l1DataFee = estimatedTxSize × l1FeeScalar
l1FeeScalar = baseFeeScalar × l1BaseFee × 16 + blobFeeScalar × l1BlobBaseFee
```

Key facts:
- L1 data fee can be **90–99% of total tx cost** during L1 congestion
- Ronin uses EigenDA (not raw Ethereum blobs), so L1 data costs may differ from standard OP Stack chains
- The `GasPriceOracle` predeploy at `0x420000000000000000000000000000000000000F` exposes `getL1Fee(bytes)` and `getL1FeeUpperBound()` for on-chain estimation
- The `L1Block` predeploy at `0x4200000000000000000000000000000000000015` exposes L1 block context (base fee, blob base fee, etc.)

#### Impact on CryptoDuels Transactions

| Transaction | L2 Execution | L1 Data Impact | Net Effect |
|-------------|-------------|----------------|------------|
| `deposit()` | ~60k gas | Small calldata (address + uint256) | Minimal increase |
| `withdraw()` | ~80k gas | Small calldata | Minimal increase |
| `createDuel()` | ~150k gas | Moderate calldata (struct params) | Moderate increase |
| VRF callback | ~200-500k gas | Small (coordinator→contract) | **See VRF section** |
| Deploy (proxy) | ~2M gas | **Large bytecode** | **Significant L1 data cost** |

## VRF Coordinator Compatibility

### Post-Hardfork State (2026-05-12+)

Ronin VRF is **native** — NOT Chainlink. **Confirmed post-hardfork:**

1. **Coordinator address unchanged.** Mainnet `0x16a62a921e7fec5bf867ff5c805b662db757b778` / Saigon `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` — same addresses post-migration.

2. **`gasPriceToFulfill` recalibrated.** The old formula `basefee * 2 + 20 gwei` with micro-gwei L2 basefee yields ~22 gwei — barely above the 20 gwei priority floor. The live contract uses `block.basefee + vrfGasPriceOffset` (default 30 gwei), ensuring headroom. Official docs NOT yet updated — see vrf-integration.md note.

3. **`callbackGasLimit` = 500_000.** Still in use; re-measure dynamics before mainnet deploy.

4. **Block time 3s → ~2s** (~1.5× más rápido; 100–200ms era el target de marketing, no la cadencia desplegada). VRF callbacks arrive faster. Audit `CANCEL_DELAY` and `emergencyTimeoutBlocks` — both use `block.number`. `CANCEL_DELAY = 300 blocks` = ~10 min @ 2s/block (Saigon). Migrar a `block.timestamp` para ventanas semánticas en futuras versiones.

5. **VRF proof verification gas** (EC ops) is pure L2 execution — cheaper post-migration.

### Mitigation Strategy
```solidity
// Make VRF gas parameters configurable (already should be, but verify)
uint256 public callbackGasLimit;    // adjustable post-migration
uint256 public gasPriceMultiplier;  // adjustable post-migration

function setVRFParams(uint256 _callbackGas, uint256 _gasPriceMultiplier)
    external onlyRole(DEFAULT_ADMIN_ROLE)
{
    callbackGasLimit = _callbackGas;
    gasPriceMultiplier = _gasPriceMultiplier;
}
```

## Contract Compatibility Checklist

### What Stays Compatible (EVM equivalence)
- [x] All Solidity opcodes (OP Stack is EVM-equivalent)
- [x] `TSTORE`/`TLOAD` (transient storage) — available if OP Stack targets Cancun+ EVM
- [x] OpenZeppelin contracts (no chain-specific logic)
- [x] UUPS proxy pattern (no change)
- [x] `hardhat-deploy` tooling (deploy scripts work on any EVM chain)
- [x] USDC contract (ERC-20 standard, bridged separately)
- [x] Custom errors, events, modifiers

### Post-Hardfork Status (confirmed 2026-05-22)
- ✅ **VRF Coordinator address** — unchanged on mainnet + Saigon
- ✅ **Chain ID mainnet** — still `2020`; EIP-712 `DOMAIN_SEPARATOR` unaffected
- ⚠️ **`block.number` semantics** — blocks now ~2s (deployed; 100–200ms was the marketing target). `CANCEL_DELAY=300 blocks` ≈ 10 min @ 2s. `emergencyTimeoutBlocks` admin-tunable. Migrate timing to `block.timestamp` in future upgrades.
- ⚠️ **`block.basefee`** — returns L2-only base fee (not L1 data component). Gas estimation via `block.basefee` must add priority floor.
- ✅ **Gas price floor (effective total)** — removed. `maxPriorityFeePerGas` floor of 20 gwei persists.
- ⚠️ **VRF `gasPriceToFulfill`** — recalibrated; use `block.basefee + vrfGasPriceOffset` (see vrf-integration.md)
- ⚠️ **RPC endpoints** — Skynet RPC sunset. Use Alchemy/Chainstack/dRPC or Ronin public RPC (rate-limited)
- ⚠️ **Sourcify verification** — re-verify post-migration; endpoint may need update

### What's New (OP Stack predeploys available post-migration)
- `GasPriceOracle` at `0x420...000F` — query L1 fee component on-chain
- `L1Block` at `0x420...0015` — read L1 block context (base fee, timestamp, number)
- `L2CrossDomainMessenger` — L1↔L2 messaging (bridge)
- `L1StandardBridge` / `L2StandardBridge` — token bridging
- Native ETH bridging (if Ronin adds ETH support alongside RON)

## Deploy Strategy (post-hardfork — eres aquí)

1. **VRF**: `vrfGasPriceOffset` default 30 gwei en deploy/reinitializeV2. Ajustar via `setVrfGasPriceOffset` si Ronin publica fórmula oficial.
2. **RPC**: Skynet sunset — usar Alchemy/Chainstack/dRPC. Actualizar backend + `.env`.
3. **Sourcify**: Re-verificar con `pnpm rocketh-verify -e <network> sourcify --endpoint https://sourcify.roninchain.com/server/`
4. **Gas monitoring**: L1 data fee puede ser 90–99% del costo total durante congestion L1. Usar `GasPriceOracle` predeploy para estimación on-chain.
5. **UUPS upgrade**: Documentar storage layout antes. Deploy nueva implementación. Llamar `upgradeToAndCall` desde Gnosis Safe. Ejecutar reinitializerVN si aplica.
6. **Timing**: Auditar toda lógica con `block.number` — bloques ~2s (desplegado; 100–200ms era el target de marketing). Migrar a `block.timestamp` en próximos upgrades.

## Gas Optimization Shifts

### Current Priority (sidechain)
Optimize L2 execution gas (SLOAD, SSTORE, loops).

### Post-Migration Priority (OP Stack L2)
Optimize **calldata size** — this drives L1 data fee:
- Smaller function signatures and packed parameters
- Fewer storage writes matter less (L2 execution is cheap)
- **Deploy bytecode size** matters more (large L1 data cost)
- Consider `solc --optimize --optimize-runs=200` to balance bytecode size vs. execution gas

### New Optimization: `GasPriceOracle` Usage
```solidity
import {GasPriceOracle} from "@eth-optimism/contracts-bedrock/src/L2/GasPriceOracle.sol";

// Available post-migration at 0x420000000000000000000000000000000000000F
// Use to estimate L1 fee component for gas-sensitive operations
```

## Action Items (post-hardfork 2026-05-22)

| Priority | Action |
|----------|--------|
| **NOW** | Update RPC endpoints in backend/frontend — Skynet sunset |
| **NOW** | Verify VRF end-to-end on Saigon with new `vrfGasPriceOffset` formula |
| **NOW** | Re-verify contracts on Sourcify post-migration |
| **Ongoing** | Monitor L1 data fee — may be 90–99% of total tx cost during L1 congestion |
| **Next upgrade** | Migrate `block.number` timing to `block.timestamp` in `cancelDuel` / `emergencyCancel` |
| **Future** | Evaluate Superchain interop (cross-L2 bridging, shared sequencing) |

## Sources

- [Ronin Blog: Powering Ronin's Homecoming to Ethereum with the OP Stack](https://blog.roninchain.com/p/powering-ronins-homecoming-to-ethereum)
- [Optimism Blog: Ronin is Coming Home to Ethereum](https://www.optimism.io/blog/ronin-is-coming-home-to-ethereum-with-optimism-s-op-stack)
- [OP Stack Predeploys Specification](https://specs.optimism.io/protocol/predeploys.html)
- [Base Documentation: Network Fees](https://docs.base.org/base-chain/network-information/network-fees)
- [Ronin VRF Documentation](https://docs.roninchain.com/developers/tools/vrf)
- [OP Stack Ecotone Gas Cost Explained](https://medium.com/quarkchain-official/op-stack-ecotone-upgrade-gas-cost-explained-affcb78abf1f)
