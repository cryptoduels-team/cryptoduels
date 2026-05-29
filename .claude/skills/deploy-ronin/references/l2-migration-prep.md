# Ronin L2 Migration — Post-Hardfork Reference (OP Stack)

## Context

Ronin migró de DPoS sidechain a OP Stack L2 settled on Ethereum. "Ronin's homecoming to Ethereum" completado el 12 mayo 2026.

**Fuentes**: Ronin blog, CoinSpectator (2026-05-12), BlockchainGamerBiz, CryptoTimes.

## Timeline (completo)

| Milestone | Date | Status |
|-----------|------|--------|
| Saigon testnet → OP Stack | 5 feb 2026, block 45,528,550 | ✅ Completado |
| Mainnet → OP Stack L2 | 12 mayo 2026, block 55,577,490 | ✅ Completado |
| EigenDA integration | Activo post-hardfork | ✅ En producción |
| Uniswap v3 canonical DEX | Q2 2026 | En proceso |
| "Proof of Distribution" tokenomics | Q2 2026 | Pending |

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
| Mainnet | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | ✅ Sin cambios post-hardfork (confirmado mayo 2026) |
| Saigon | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` | ✅ Sin cambios post-hardfork |

**Confirmado**: las direcciones VRF no cambiaron con el hardfork L2. No se requiere acción. La abstracción vía env var sigue siendo buena práctica para futuros cambios.

**Si en el futuro cambiaran**: VRF coordinator se pasa vía env var en deploy scripts.
1. Actualizar `.env` con la nueva dirección VRF
2. Deploy upgrade que re-inicialice el coordinator (vía `reinitializer`)
3. O añadir `setVrfCoordinator()` admin function en V2 si no existe

### RPC Endpoints

Endpoints may change post-migration. Current endpoints might redirect or be deprecated.

**Action**: Monitor Ronin documentation. Update `.env` RPC URLs when new endpoints are announced.

### Block Times and Finality

| Aspect | Pre-L2 | Post-L2 (actual) |
|--------|---------|------------------|
| Block time | ~3 seconds | **~2s** (~1.5× más rápido; 100-200ms era el target de marketing) |
| Finality | DPoS finality (~6s) | L1 finality (~12 min para full security) |
| Soft finality | Instant (sequencer) | Instant (sequencer) |

**Impact on CryptoDuels**: Worker y frontend deben ajustar polling intervals — `useBlockNumber({ watch: true })` ahora dispara mucho más seguido. Ajustar `query.refetchInterval >= 2000ms`. VRF callbacks no se ven afectados (ya son async).

## What Stays the Same

| Aspect | Value | Guaranteed? |
|--------|-------|-------------|
| Chain ID (mainnet) | 2020 | Yes — OP Stack preserves chain ID |
| Chain ID (Saigon) | 202601 | Yes |
| RON as gas token | RON | Yes |
| USDC address | `0x0b7007...` | Yes — bridges maintain state |
| Contract state | All storage preserved | Yes — state migration is part of L2 transition |
| EVM compatibility | Full EVM (Cancun) | Yes — OP Stack is EVM-equivalent |

## Post-Hardfork Checklist (antes del primer mainnet deploy)

| # | Acción | Prioridad | Estado |
|---|--------|-----------|--------|
| 1 | Confirmar VRF coordinator address mainnet post-hardfork | Crítico | ✅ Confirmado sin cambios (mayo 2026) |
| 2 | RPC en `.env` apunta a Chainstack/dRPC/Dwellir/Moralis (Skynet SUNSET) | Crítico | Pendiente |
| 3 | Worker: polling intervals ajustados (~2s bloques post-L2) | Alto | Pendiente |
| 4 | Frontend: `query.refetchInterval >= 2000ms` | Alto | Pendiente |
| 5 | Verificar Sourcify funciona post-hardfork en Saigon | Medio | Endpoint sin cambios |
| 6 | Histórico `eth_getLogs` no span block 55,577,490 en mainnet | Medio | Pendiente |
| 7 | Test flujo completo en Saigon (post-L2) antes de mainnet | Crítico | Pendiente |
| 8 | L1 data fee (EigenDA) en presupuesto operacional | Bajo | Fees USDC, gas separado |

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

## Decisión: cuándo desplegar en Mainnet

La migración ya ocurrió. Para el primer deploy mainnet de CryptoDuels:

1. **Completar post-hardfork checklist** arriba (VRF address, RPC, polling).
2. **Test completo en Saigon** (ya es L2 — testbed legítimo): deposit → duel → withdraw.
3. **Solo tras Saigon limpio**: deploy mainnet con el mismo process de siempre.
4. **Re-verificar en Sourcify** post-deploy (endpoint sin cambios, funciona normalmente).

El hardfork NO afecta contratos ya desplegados en Saigon — el state se migró intacto.
