# Contracts — Smart Contract Conventions

## Solidity Patterns

- Custom errors (no `require`). Checks-effects-interactions. `initialize()` no constructor (UUPS).
- `withdraw()` y `cancelDuel()` NEVER se pausan. `inDuel` obligatorio — NEVER dos duelos simultaneos.
- Verificar `duel.status == ACTIVE` en callback VRF. Emitir eventos para toda operacion que mueva fondos.

## Ronin Gotchas (CRITICO — post L2 hardfork 2026-05-12)

- Solo UUPS (TransparentProxy + OZ v5 ROTO). Solo `hardhat-deploy`. VRF NO subscription — `msg.value` directo.
- EIP-1559 post-L2: `maxPriorityFeePerGas` floor 20 gwei mantiene. NEVER hardcodear gas — `provider.getFeeData()`.
- VRF gas: `gasPriceToFulfill = block.basefee + vrfGasPriceOffset` (default 30 gwei, tunable).
- `eth_getLogs` split: mainnet 55,577,490 / Saigon 45,528,550. Skynet RPC SUNSET. Detalle en skills `solidity-ronin`, `deploy-ronin`.

## Addresses

| Contrato | Mainnet | Saigon |
|----------|---------|--------|
| USDC | `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| VRF | `0x16a62a921e7fec5bf867ff5c805b662db757b778` | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |
| Chain ID | 2020 | 202601 |

## Skills

| Skill | Trigger |
|-------|---------|
| `aderyn-analysis` | Aderyn static analysis |
| `blockchain-game-security` | full-stack security rules |
| `contract-invariant-testing` | invariant, property-based tests |
| `contract-security` | seguridad, vulnerabilidades, auditorias |
| `deploy-ronin` | deploys, .env, Sourcify, post-deploy |
| `foundry-fuzz-testing` | Foundry forge, fuzz, invariant |
| `gnosis-safe-multisig` | multisig, upgrades via Safe |
| `slither-analysis` | Slither static analysis |
| `solidity-ronin` | Solidity, UUPS, VRF, hardhat-deploy |
| `solidity-testing` | Hardhat tests, coverage, gas |
| `uups-proxy-patterns` | upgradeable contracts, upgrades |
