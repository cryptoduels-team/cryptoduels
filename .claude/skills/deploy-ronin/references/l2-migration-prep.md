# Ronin L2 Migration Prep (OP Stack)

## Context

Ronin is migrating from its current DPoS sidechain architecture to an OP Stack L2 settled on Ethereum. This is Ronin's "homecoming to Ethereum" — bringing Ethereum-grade security while keeping Ronin's performance and ecosystem.

**Source**: Ronin official blog — "Ronin's Homecoming to Ethereum" (2025).

## Timeline

| Milestone | Date | Status (as of Mar 2026) |
|-----------|------|------------------------|
| Saigon testnet migration to OP Stack | Q4 2025 | Complete |
| Mainnet migration | Q1-Q2 2026 | Pending — monitor Ronin blog |
| EigenDA integration | Post-mainnet migration | Planned |

## Architecture Changes

### Before (Current)

```
Ronin Sidechain (DPoS, 22 validators)
├── Consensus: DPoS with finality gadget
├── DA: Ronin validators store all data
├── Bridge: Ronin Bridge (federated)
└── Gas: RON, EIP-1559 (floor 20 gwei)
```

### After (OP Stack L2)

```
Ronin L2 (OP Stack)
├── Consensus: Ethereum L1 (settlement + fraud proofs)
├── DA: EigenDA (cheaper than Ethereum calldata)
├── Bridge: Standard OP Stack bridge + legacy Ronin Bridge
├── Gas: RON, EIP-1559 + L1 data fee
└── Sequencer: Ronin-operated (same performance guarantees)
```

## What Changes for CryptoDuels

### Gas Model

**Current**: Single EIP-1559 fee (base_fee + priority_fee, floor 20 gwei).

**Post-migration**: Two-component fee:
1. **L2 execution fee**: Similar to current (base_fee + priority_fee)
2. **L1 data fee**: Additional cost for posting tx data to Ethereum/EigenDA

**Impact**: Transactions will cost slightly more due to L1 data fee. The increase should be minimal with EigenDA (much cheaper than posting to Ethereum directly).

**Action**: No code changes needed IF gas prices are not hardcoded (CryptoDuels uses dynamic gas via `--gasprice` flag and `provider.getFeeData()`).

### VRF Coordinator

The VRF coordinator contract addresses may change post-migration:

| Network | Current Address | Post-migration |
|---------|----------------|----------------|
| Mainnet | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | TBD — monitor Ronin docs |
| Saigon | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` | May already be updated |

**Action**: VRF coordinator is passed via env var in deploy scripts. If address changes:
1. Update `.env` with new VRF address
2. Deploy upgrade that re-initializes VRF coordinator (via `reinitializer`)
3. Or add `setVrfCoordinator()` admin function in V2 if not already present

### RPC Endpoints

Endpoints may change post-migration. Current endpoints might redirect or be deprecated.

**Action**: Monitor Ronin documentation. Update `.env` RPC URLs when new endpoints are announced.

### Block Times and Finality

| Aspect | Current | Post-migration |
|--------|---------|----------------|
| Block time | ~3 seconds | Similar (sequencer-controlled) |
| Finality | DPoS finality (~6s) | L1 finality (~12 min for full security) |
| Soft finality | Instant (sequencer) | Instant (sequencer) |

**Impact on CryptoDuels**: Minimal. We use VRF callbacks which already handle async resolution. Soft finality (sequencer confirmation) is sufficient for game UX.

## What Stays the Same

| Aspect | Value | Guaranteed? |
|--------|-------|-------------|
| Chain ID (mainnet) | 2020 | Yes — OP Stack preserves chain ID |
| Chain ID (Saigon) | 202601 | Yes |
| RON as gas token | RON | Yes |
| USDC address | `0x0b7007...` | Yes — bridges maintain state |
| Contract state | All storage preserved | Yes — state migration is part of L2 transition |
| EVM compatibility | Full EVM (Cancun) | Yes — OP Stack is EVM-equivalent |

## Pre-Migration Checklist

| # | Action | Priority | Status |
|---|--------|----------|--------|
| 1 | No hardcoded gas prices anywhere | Critical | Verify in contracts + scripts |
| 2 | VRF coordinator address is configurable (env var) | Critical | Already done in deploy scripts |
| 3 | RPC URLs are configurable (env var) | Critical | Already done in `.env` |
| 4 | No dependency on block time assumptions | Medium | Review timeout logic |
| 5 | Test full flow on Saigon post-migration | Critical | Do this BEFORE mainnet deploy |
| 6 | Monitor Ronin blog for mainnet date | Ongoing | Check monthly |
| 7 | Budget for L1 data fees in fee calculations | Low | Fees are in USDC, gas is separate |
| 8 | Verify Sourcify still works post-migration | Medium | Test on Saigon first |

## Monitoring Resources

- **Ronin Blog**: Official announcements on migration timeline
- **Ronin Discord**: Developer channels for early warnings
- **Saigon Explorer**: Test post-migration behavior
- **Ronin Docs**: Updated contract addresses and RPC endpoints

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| VRF address changes | Medium | High — breaks duel resolution | Env var abstraction + upgrade path |
| Gas costs increase significantly | Low | Medium — affects profitability | EigenDA keeps costs low; monitor |
| RPC endpoints change | Medium | Low — config update only | Env var abstraction |
| Bridge delays during migration | Low | Low — no bridge dependency in contracts | N/A |
| State migration issues | Very Low | Critical — contracts broken | Test on Saigon post-migration first |

## Decision: When to Deploy on Mainnet

Given the L2 migration timeline:

- **If deploying BEFORE migration**: Deploy normally. Contracts will be migrated automatically with all state preserved. Re-verify on Sourcify and run health checks after migration.
- **If deploying AFTER migration**: Deploy on Saigon (post-OP Stack) first. Verify gas costs, VRF, and all flows. Then deploy on mainnet.
- **If deploying DURING migration**: Wait. Do not deploy during the transition window.
