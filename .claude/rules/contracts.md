---
description: Smart contract conventions and Ronin gotchas for Solidity development
paths:
  - "contracts/**"
---

# Smart Contracts Conventions

## Solidity Patterns

- Custom errors (no `require` strings). Checks-effects-interactions pattern.
- `initialize()` no constructor (UUPS proxy). Storage gaps en contratos base.
- Fees: `fee = (2 * entryAmount * feeBps) / 10000` sobre pot total.
- `withdraw()` y `cancelDuel()` NEVER se pausan.
- `inDuel` mapping obligatorio — NEVER dos duelos simultaneos por jugador.
- Verificar `duel.status == ACTIVE` en callback VRF (late callbacks).
- Emitir eventos para TODA operacion que mueva fondos o cambie estado. Los eventos son la audit trail on-chain.

## Ronin Gotchas (CRITICO)

1. **Solo UUPS** — TransparentProxy + OZ v5 ROTO en Ronin.
2. **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` (ProxyAdmin no whitelisted).
3. **VRF NO subscription** — `msg.value` directo. Override `_fulfillRandomSeed(bytes32, uint256)` (internal).
4. **EIP-1559 activo** — Floor 20 gwei + basefee. NEVER hardcodear gas.
5. **No `selfdestruct`**, no `returnbomb`.
6. **CREATE2 `0x4e59b...` blacklisted** — Usar `0x47211...`.
7. **Sourcify** — URL con trailing slash: `.../server/`.

## Addresses

| Contrato | Mainnet | Testnet (Saigon) |
|----------|---------|------------------|
| **USDC** | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| **VRF** | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| **Chain ID** | 2020 | 202601 |
