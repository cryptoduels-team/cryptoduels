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

## Ronin Gotchas (CRITICO) — post L2 hardfork (2026-05-12, block 55,577,490)

1. **Solo UUPS** — TransparentProxy + OZ v5 ROTO en Ronin.
2. **`hardhat-deploy`** — NEVER `@openzeppelin/hardhat-upgrades` (ProxyAdmin no whitelisted).
3. **VRF NO subscription** — `msg.value` directo. Override `_fulfillRandomSeed(bytes32, uint256)` (internal).
4. **EIP-1559 post-L2** — modelo OP Stack. Hay dos floors distintos en Ronin, no los confundas:
   - `maxPriorityFeePerGas` floor de **20 gwei** → **SE MANTIENE post-L2** (Ronin docs confirma). El operator wallet sigue obligado a 20 gwei mínimo de propina.
   - `effective gas price` floor (legacy pre-L2: `base_fee + priority >= 20 gwei` total) → **ELIMINADO con el hardfork**. El total ya no tiene piso fijo; `base_fee` es dinámico empezando en ~1 gwei.

   NEVER hardcodear gas. Usar `provider.getFeeData()` o `eth_maxPriorityFeePerGas`. La Gas API de Ronin pasó de `slow/standard/fast` a `medium/high` post-hardfork.
5. **No `selfdestruct`**, no `returnbomb`.
6. **CREATE2 standard factory disponible** — `0x4e59b44847b379578588920cA78FbF26c0B4956C` ya no esta blacklisted (blacklist levantado en el hardfork). Alternativa `0x47211409ff98f42834203db289387c71e2275eae` sigue funcionando.
7. **Sourcify** — URL con trailing slash: `.../server/`. Comando rocketh: `pnpm rocketh-verify -e <network> sourcify --endpoint https://sourcify.roninchain.com/server/`.
8. **VRF gas formula recalibrada post-L2** — `CryptoDuelsVault` V2 usa `gasPriceToFulfill = block.basefee + vrfGasPriceOffset`. `vrfGasPriceOffset` es storage tunable (default 30 gwei vía `reinitializeV2` o `initialize` para fresh deploys; admin puede ajustarlo via `setVrfGasPriceOffset` con bound `[1, 500] gwei`). La fórmula vieja `basefee*2 + 20 gwei` daba ~22 gwei en L2 (basefee es micro-gwei) — por debajo del priority floor 20 gwei → callbacks atascados. Si Ronin VRF docs publican fórmula oficial distinta, ajustar `vrfGasPriceOffset` sin necesidad de otro upgrade. Pendiente: `callbackGasLimit` (500_000 actual) — re-medir L2 dynamics pre-mainnet.
9. **`eth_getLogs` split point** — mainnet block 55,577,490 (Saigon 45,528,550). Queries no pueden abarcar pre/post hardfork. Hacer 2 batches si se necesita historial completo.
10. **Skynet RPC SUNSET** — confirmado. Usar third-party (Alchemy/Chainstack/dRPC) o el RPC publico de Ronin (rate-limited).

## Addresses

| Contrato | Mainnet | Testnet (Saigon) |
|----------|---------|------------------|
| **USDC** | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| **VRF** | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| **Chain ID** | 2020 | 202601 |
