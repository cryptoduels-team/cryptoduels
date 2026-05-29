# Soft Launch Strategy & TDS Registration

> Carga este archivo SOLO cuando estés planificando el lanzamiento mainnet (T-2 a T-4 semanas pre-launch). Para deploys testnet o de dev, NO es relevante.

## Soft Launch Strategy

Control risk during initial mainnet launch by capping deposits and restricting tiers.

### TVL Cap

Add `maxTVL` to the Vault contract. Check in `deposit()`: `require(totalDeposited + amount <= maxTVL, ExceedsMaxTVL())`. Admin function: `setMaxTVL(uint256) onlyOwner` + emit `MaxTVLUpdated`.

| Phase | maxTVL | Duration | Advance when |
|-------|--------|----------|--------------|
| Soft launch | 10,000 USDC | 2–4 weeks | Zero incidents, 50+ unique players |
| Growth | 50,000 USDC | 4–8 weeks | Stable ops, audit complete |
| Open | `type(uint256).max` | Ongoing | Full confidence |

### Tier Activation

Start with low tiers only. Admin function: `setTierActive(uint8 tierId, bool active) onlyOwner` — requires `tiers[tierId].amount > 0`, emits `TierActiveUpdated`.

| Phase | Active tiers | Entry amounts |
|-------|-------------|---------------|
| Soft launch | Tier 1 only | 1–5 USDC |
| Growth | Tiers 1–2 | 1–25 USDC |
| Open | All tiers | 1–100 USDC |

### Monitoring Alerts

| Alert | Threshold | Action |
|-------|-----------|--------|
| TVL warning | 80% of maxTVL | Notify team — prepare to raise cap or pause deposits |
| TVL critical | 95% of maxTVL | Immediate decision: raise cap or pause new deposits |
| Tier volume spike | >20 duels/hour on a single tier | Review for abuse patterns |

### Post-deploy init for soft launch

```bash
# Set initial TVL cap (10,000 USDC = 10_000_000_000 in 6 decimals)
npx hardhat run scripts/post-deploy/004_set_max_tvl.ts --network ronin
# Configure only Tier 1 as active (Tier 2–3 with active=false)
npx hardhat run scripts/post-deploy/001_set_tiers.ts --network ronin
```

### Post-L2 Mainnet Considerations (12 mayo 2026)

- **Block times nuevos**: ~2s (~1.5× más rápido que los ~3s pre-L2; 100-200ms era el target de marketing, no la cadencia desplegada). El frontend debe re-medir polling intervals — `useBlockNumber({ watch: true })` ahora dispara algo más seguido. Ajustar `query.refetchInterval` a >= 2s para no saturar el RPC.
- **Tokenomics shift**: RON inflation < 1% (vs 20% previo), marketplace fees 0.5% → 1.25%. NO afecta Vault directamente, pero el costo en USD del `feeReceiverRON` cambia.
- **Proof of Distribution rewards**: builders activos reciben rewards on-chain automáticos. CryptoDuels potencialmente califica — verificar con Sky Mavis post-L2.

## Ronin Trusted Domain System (TDS)

TDS registration makes CryptoDuels appear as **verified** ("Mavis' Friends") in Ronin Wallet. Without it, users see a **yellow "Unverified" warning banner** when connecting — kills trust and conversion.

| Status | User experience |
|--------|----------------|
| **Not registered** | Yellow warning: "This site is not verified by Ronin" |
| **Registered** | Green verified badge — project name and logo shown, no warning |

### Registration process

1. **Prepare assets**: project name, domain (`cryptoduels.gg`), description, logo (`logo.png` — PNG, 1:1 ratio, 256×256 min, 1024×1024 max, <2MB), deployed contract addresses
2. **Fork and submit PR** to [ronin-chain/dapp-directory](https://github.com/ronin-chain/dapp-directory) — antiguo `axieinfinity/ronin-ecosystem-projects` ya inactivo
3. **Estructura en `/projects/cryptoduels/`**: `logo.png` + `data.json` con `name`, `description`, `websites`, `contracts` (addresses + labels), `categories: ["game"]`, `social`
4. **Review**: Sky Mavis reviews — typically **1–2 weeks** for approval
5. **Merge**: verified status propagates to Ronin Wallet within hours

### Timeline

| Action | When |
|--------|------|
| Prepare assets | During Saigon testing phase |
| Submit TDS PR | **Before mainnet launch** — at least 2 weeks ahead |
| Approval | 1–2 weeks after submission |
| Go live | Only after TDS approval (recommended) |

**Not a hard requirement** — the dApp works without TDS, but UX suffers. Submit as soon as mainnet contract addresses are known. Do NOT launch marketing until TDS is approved.
