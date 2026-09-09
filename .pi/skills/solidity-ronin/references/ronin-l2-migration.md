# Ronin L2 Migration (OP Stack) — Deep Reference

> Load this file only when working on L2 migration compatibility, gas model changes, or post-migration deploy strategy.

## Background

Ronin is transitioning from an Ethereum sidechain to a full Ethereum L2 using Optimism's OP Stack. The Governing Validators voted to adopt OP Stack over competing proposals from Arbitrum, Polygon, and ZKsync. The migration (called "Ronin's Homecoming to Ethereum") targets **Q1–Q2 2026** completion via a final hardfork.

Key partners:
- **Optimism** — OP Stack core, Superchain membership
- **EigenLayer / EigenDA** — Data availability layer (NOT Ethereum calldata/blobs directly)
- **Boundless** — ZK validity proofs for fast withdrawals (future roadmap)
- **Conduit** — High-availability sequencing

## New Gas Model: Dual-Fee Structure

### Before (current sidechain)
- Single fee: L2 execution gas × gas price
- Floor: 20 gwei base fee (Ronin-specific)
- RON as gas token

### After (OP Stack L2)
- **Two components**: L2 execution fee + L1 data fee
- RON remains the gas token (custom gas token feature of OP Stack)
- EIP-1559 still active on L2 side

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

### Current State
Ronin VRF is a **native service** — NOT Chainlink. The VRF Coordinator is deployed at known addresses and charges `0.01 USD (in RON)` per request plus oracle gas.

### Post-Migration Risks

1. **Coordinator contract address may change.** The hardfork may redeploy system contracts at new addresses. The VRF Coordinator is NOT an OP Stack predeploy — it's Ronin-specific. Sky Mavis must explicitly migrate it.

2. **`callbackGasLimit` needs re-evaluation.** Currently recommended at 500,000. Post-migration:
   - L2 execution gas pricing changes (likely cheaper per unit)
   - The VRF oracle's `fulfillment_gas_fee` formula changes: `gas_price` on L2 will be lower, but total cost includes L1 data component
   - The oracle may need to account for L1 data fee when estimating `msg.value` required
   - **Action**: Monitor Ronin docs for updated VRF fee formula post-migration

3. **`gasPriceToFulfill` parameter changes.** Currently `basefee * 2 + 20 gwei`. Post-migration, L2 base fees will be much lower (sub-gwei). This parameter needs recalibration.

4. **VRF proof verification gas.** The elliptic curve operations in VRF proof verification are pure L2 execution — no L1 data component. This part may actually get cheaper.

5. **Block time changes.** Current Ronin: 3s blocks. Post-migration: 100–200ms blocks. VRF callback timing will be faster, but `block.number` semantics may differ (OP Stack L2 blocks ≠ L1 blocks).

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

### What May Break or Need Updates
- [ ] **VRF Coordinator address** — may change; make configurable or use registry pattern
- [ ] **`block.number` semantics** — OP Stack L2 block numbers ≠ L1 block numbers. If any logic depends on block number for timing (e.g., `CancelTooEarly`), verify it still works with faster block times
- [ ] **`block.basefee`** — will return L2 base fee only (not L1 component). Any gas estimation logic using `block.basefee` must account for this
- [ ] **Gas price floor** — current 20 gwei Ronin floor will likely be removed. Code hardcoding this value breaks
- [ ] **`msg.value` for VRF** — fee calculation changes; the RON amount needed per VRF request may differ
- [ ] **Chain ID** — may change from 2020 (mainnet). EIP-712 signatures, `DOMAIN_SEPARATOR`, and any chain-ID-dependent logic must be verified
- [ ] **RPC endpoints** — will change. All backend/frontend config must update
- [ ] **Sourcify verification** — endpoint may change or add OP Stack-specific verification

### What's New (OP Stack predeploys available post-migration)
- `GasPriceOracle` at `0x420...000F` — query L1 fee component on-chain
- `L1Block` at `0x420...0015` — read L1 block context (base fee, timestamp, number)
- `L2CrossDomainMessenger` — L1↔L2 messaging (bridge)
- `L1StandardBridge` / `L2StandardBridge` — token bridging
- Native ETH bridging (if Ronin adds ETH support alongside RON)

## Deploy Strategy

### Pre-Migration (NOW → hardfork)
1. **Deploy on current Ronin mainnet** as planned
2. **Make VRF parameters configurable** via admin functions (not hardcoded)
3. **Avoid hardcoding**: gas price floor, chain ID, VRF coordinator address, RPC URLs
4. **Use UUPS proxy** — enables post-migration upgrades without redeployment
5. **Document storage layout** — critical for upgrade compatibility

### During Migration (hardfork window)
1. **Pause the system** (`pause()`) before hardfork block
2. **Verify all contracts** are accessible at same addresses post-hardfork
3. **Test VRF** — send a test request, verify callback works
4. **Verify USDC** — check balance, transfer, approve still work
5. **Unpause** after verification

### Post-Migration
1. **Update VRF parameters** if fee model changed
2. **UUPS upgrade** if any logic needs changes (e.g., L1 fee awareness)
3. **Re-verify on Sourcify** if endpoint changes
4. **Update backend** — new RPC endpoints, chain ID, gas estimation
5. **Monitor gas costs** — L1 data fee adds variability; may need to adjust tier economics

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

## Timeline & Action Items for CryptoDuels

| Phase | Timing | Action |
|-------|--------|--------|
| **Pre-migration** | Now | Deploy on current chain. Make VRF params configurable. Document storage layout. |
| **Pre-migration** | 1 month before hardfork | Test contracts on Ronin L2 testnet (when available). Verify VRF, USDC, proxy upgrades. |
| **Migration window** | Hardfork day | Pause system. Monitor hardfork. Verify contract state post-migration. |
| **Post-migration** | Week 1 | Test VRF end-to-end. Update gas parameters. Verify Sourcify. Unpause. |
| **Post-migration** | Month 1 | Monitor gas costs. Adjust tier economics if L1 data fee impacts margins. |
| **Post-migration** | Ongoing | Evaluate Superchain interop opportunities (cross-L2 bridging, shared sequencing). |

## Sources

- [Ronin Blog: Powering Ronin's Homecoming to Ethereum with the OP Stack](https://blog.roninchain.com/p/powering-ronins-homecoming-to-ethereum)
- [Optimism Blog: Ronin is Coming Home to Ethereum](https://www.optimism.io/blog/ronin-is-coming-home-to-ethereum-with-optimism-s-op-stack)
- [OP Stack Predeploys Specification](https://specs.optimism.io/protocol/predeploys.html)
- [Base Documentation: Network Fees](https://docs.base.org/base-chain/network-information/network-fees)
- [Ronin VRF Documentation](https://docs.roninchain.com/developers/tools/vrf)
- [OP Stack Ecotone Gas Cost Explained](https://medium.com/quarkchain-official/op-stack-ecotone-upgrade-gas-cost-explained-affcb78abf1f)
