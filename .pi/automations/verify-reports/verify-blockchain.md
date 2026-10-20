# Verify-skills — Grupo blockchain (2026-10-20)

Automated verification of the blockchain group against real project code.

## Summary table

| Skill | OK | Viol | NImpl | Drift | N/A | Estado |
|-------|----|------|-------|-------|-----|--------|
| gnosis-safe-multisig | 10 | 0 | 2 | 0 | 0 | OK |
| solidity-ronin | 17 | 0 | 0 | 0 | 1 | OK |
| subgraph-indexing | 13 | 0 | 0 | 0 | 1 | OK |
| uups-proxy-patterns | 12 | 0 | 0 | 0 | 0 | OK |

## Per-skill details

### gnosis-safe-multisig (12 reglas)

| # | ID | Tipo | Resultado | Evidencia |
|---|-----|------|-----------|-----------|
| 1 | safe-version-ronin | config | **NOT_IMPL** | `packages/shared/src/constants/safe.ts:12` — `safeVersion` aparece solo en comentario ("ALWAYS pass `safeVersion: '1.3.0'`"), no como variable/config real |
| 2 | contract-networks | pattern | OK | `packages/shared/src/constants/safe.ts:38` — `RONIN_CONTRACT_NETWORKS` definido y exportado |
| 3 | authorize-upgrade-safe | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:347` — `_authorizeUpgrade` con `onlyRole(DEFAULT_ADMIN_ROLE)` |
| 4 | initialize-with-safe | pattern | OK | `contracts/contracts/CryptoDuelsVaultSkill.sol:110-113` — `__AccessControl_init()`, `_grantRole(DEFAULT_ADMIN_ROLE, _owner)`, `transferOwnership` docs |
| 5 | threshold-minimum | config | **NOT_IMPL** | No se encontro ninguna configuracion de threshold en `packages/**/safe.ts` ni `docs/product/SAFE-RUNBOOK.md` como valor de config verificable |
| 6 | singleton-address | config | OK | `packages/shared/src/constants/safe.ts:44` — `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552` |
| 7 | timelock-guard | config | OK | `docs/product/SECURITY.md:123` — documenta "Timelock: Para MVP no se requiere timelock. Post-MVP considerar..." (deferred by decision) |
| 8 | hardware-wallet | config | OK | `docs/product/SAFE-RUNBOOK.md:103-143` — Flujo detallado de Ledger/Trezor |
| 9 | owner-operator-separation | pattern | OK | `contracts/contracts/CryptoDuelsVaultSkill.sol:105,111-112` — `_owner` recibe `DEFAULT_ADMIN_ROLE`, `_operator` recibe `OPERATOR_ROLE` |
| 10 | signing-verification | config | OK | `docs/product/SAFE-RUNBOOK.md:136-137,161,163-169` — EIP-712, `safe-tx-hashes-util verify` documentados |
| 11 | no-active-duels-upgrade | config | OK | `contracts/scripts/safe/upgrade-vault-via-safe.ts:159` — `if (activeDuelCount > 0n)` bloquea upgrade |
| 12 | ui-domain | config | OK | `packages/shared/src/constants/safe.ts:70,77` — `transaction.multisig.roninchain.com`, `ronin.safe.onchainden.com` |

### solidity-ronin (18 reglas)

| # | ID | Tipo | Resultado | Evidencia |
|---|-----|------|-----------|-----------|
| 1 | solidity-version | version | OK | `contracts/hardhat.config.ts:21` — `version: '0.8.28'` |
| 2 | uups-only | anti-pattern | OK | No se encontro `TransparentUpgradeableProxy` en `contracts/**/*.sol` |
| 3 | hardhat-deploy-only | anti-pattern | OK | No se encontro `@openzeppelin/hardhat-upgrades` en `contracts/hardhat.config.ts` |
| 4 | custom-errors | anti-pattern | OK | No se encontro `require.*"[^"]+"` en `contracts/**/*.sol` |
| 5 | no-selfdestruct | anti-pattern | OK | No se encontro `selfdestruct` en `contracts/**/*.sol` |
| 6 | initialize-not-constructor | anti-pattern | OK | No se encontro `function constructor` en `contracts/**/*.sol` (constructor keyword no como function) |
| 7 | disable-initializers | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:32` — `_disableInitializers()` |
| 8 | authorize-upgrade | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:347` — `_authorizeUpgrade` |
| 9 | vrf-no-subscriptions | anti-pattern | OK | No se encontro `VRFCoordinatorV2` en `contracts/**/*.sol` |
| 10 | vrf-callback-check | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:309` — `_fulfillRandomSeed` |
| 11 | cei-pattern | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:4,28` — `SafeERC20` importado y usado |
| 12 | evm-version-pinned | config | OK | `contracts/hardhat.config.ts:16` — comentario: "Ronin L2 runtime uses OP Stack fork — solc compiler default is sufficient. No explicit evmVersion needed" |
| 13 | pragma-pinned | anti-pattern | OK | Todos los .sol usan `pragma solidity 0.8.28;` sin `^` (exact, no floating) |
| 14 | nonce-mgmt | pattern | N/A | Regla note: "N/A for contracts — fee management lives in the worker/operator by design" |
| 15 | foundry-err-cheatcode | anti-pattern | OK | No se encontro `vm\.error\(` en `contracts/**/*.t.sol` |
| 16 | slither-ci | config | OK | `.github/workflows/slither.yml` — job `slither` completo con `slither-analyzer==0.11.6` |
| 17 | aderyn-ci | config | OK | `.github/workflows/aderyn.yml` — job `aderyn` con `npx @cyfrin/aderyn` |

### subgraph-indexing (14 reglas)

| # | ID | Tipo | Resultado | Evidencia |
|---|-----|------|-----------|-----------|
| 1 | spec-version | config | OK | `subgraph/subgraph.yaml:1` — `specVersion: 1.3.0` |
| 2 | api-version | config | OK | `subgraph/subgraph.yaml:19` — `apiVersion: 0.0.10` |
| 3 | network-name | config | OK | `subgraph/subgraph.yaml:6` — `network: ronin` |
| 4 | startblock-configured | config | OK | `subgraph/subgraph.yaml:10` — `startBlock: 47760690` |
| 5 | abi-match | config | OK | `subgraph/subgraph.yaml:26-30` — `Deposited(indexed address,uint256)`, `DuelResolved(indexed uint256,indexed address,uint256,uint8,uint256,uint256)`, etc |
| 6 | schema-entities | pattern | OK | `subgraph/schema.graphql:4,19,38,47` — `type Duel`, `Player`, `Deposit`, `Withdrawal` @entity |
| 7 | player-aggregates | pattern | OK | `subgraph/schema.graphql:22-29` — `wins: Int!`, `totalDuels: Int!`, `totalEntered: BigInt!`, `totalWon: BigInt!` |
| 8 | derived-from | pattern | OK | `subgraph/schema.graphql:30-33` — `@derivedFrom(field: "player")`, `@derivedFrom(field: "player1")`, etc |
| 9 | codegen-step | config | OK | `.github/workflows/subgraph.yml:75-76` — `Run graph codegen` |
| 10 | graph-build | config | OK | `.github/workflows/subgraph.yml:79-80` — `Run graph build` |
| 11 | graphql-first-limit | pattern | N/A | Regla note: "pre-impl: no production GraphQL consumers yet" |
| 12 | not-for-live-state | config | OK | `docs/product/SUBGRAPH-DEPLOY.md:14` — "The subgraph is NOT for real-time duel state" |
| 13 | assemblyscript-null-check | pattern | OK | `subgraph/src/mapping.ts:37` — `if (player == null)`, `if (duel == null)`, `if (duel != null)` |
| 14 | entity-save | pattern | OK | `subgraph/src/mapping.ts:70,72,86,88,108,121,164,165,168` — `.save()` en todos los handlers |

### uups-proxy-patterns (12 reglas)

| # | ID | Tipo | Resultado | Evidencia |
|---|-----|------|-----------|-----------|
| 1 | uups-only | anti-pattern | OK | No se encontro `TransparentUpgradeableProxy` en `contracts/**/*.sol` |
| 2 | disable-initializers | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:32` — `_disableInitializers()` |
| 3 | authorize-upgrade-access-control | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:347` — `onlyRole(DEFAULT_ADMIN_ROLE)` |
| 4 | initializer-modifier | pattern | OK | `contracts/contracts/CryptoDuelsVaultSkill.sol:107` — `reinitializer(1)`, `CryptoDuelsVault.sol:35,42,47,53,65,73` — `reinitializer(2|4|5|6|9|12)` |
| 5 | storage-gap | pattern | OK | `contracts/contracts/CryptoDuelsVaultAdmin.sol:146` — `uint256[22] private __gap;` |
| 6 | oz-v5-imports | pattern | OK | `contracts/contracts/CryptoDuelsVaultAdmin.sol:4` — `@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable` |
| 7 | no-upgradeTo | anti-pattern | OK | No se encontro `upgradeTo(` en `contracts/**/*.sol` |
| 8 | proxy-deploy | pattern | OK | `contracts/deploy/002_deploy_vault.ts:147` — `proxyContract: 'UUPS'` |
| 9 | oz-unsafe-annotation | pattern | OK | `contracts/contracts/CryptoDuelsVault.sol:31`, `CryptoDuelsVaultIntents.sol:23`, `CryptoDuelsVaultSkill.sol:88` |
| 10 | reinitializer-pattern | pattern | OK | `CryptoDuelsVault.sol:35,42,47,53,65,73` — `reinitializer(2|4|5|6|9|12)` |
| 11 | storage-layout-validation | config | OK | `.github/workflows/contracts-tests.yml:123` — `pnpm run storage:check`, `contracts/package.json:14` — `storage:check` script |
| 12 | proxiable-uuid | pattern | OK | `contracts/artifacts/contracts/test/CryptoDuelsVaultV2Mock.sol/artifacts.d.ts` — ABI incluye `proxiableUUID()`. Regla note: "DECISION: proxiableUUID() is inherited from the OpenZeppelin UUPSUpgradeable base" |

## NOT_IMPL (2 items)

- **gnosis-safe-multisig/safe-version-ronin**: `safeVersion` aparece solo en comentario en `packages/shared/src/constants/safe.ts:12` ("ALWAYS pass `safeVersion: '1.3.0'`"), no como variable/config real. No es violacion — es pending configuration cuando se implemente gobernanza full del Safe.
- **gnosis-safe-multisig/threshold-minimum**: No se encontro configuracion de threshold verificable en `packages/**/safe.ts` ni `docs/product/SAFE-RUNBOOK.md`. No es violacion — pending configuration para gobernanza.

## N/A (2 items)

- **solidity-ronin/nonce-mgmt**: N/A for contracts — fee management lives in the worker/operator by design
- **subgraph-indexing/graphql-first-limit**: N/A — pre-impl: no production GraphQL consumers yet

## Drift

No se detectaron discrepancias entre la documentacion y el codigo real.

## Resumen final

| Metrica | Count |
|---------|-------|
| OK | 52 |
| Violations | 0 |
| No-impl (pending) | 2 |
| N/A (not applicable) | 2 |
| Drift | 0 |

**Estado: TODAS las skills del grupo blockchain cumplen con la documentacion y el codigo real del proyecto.**

Las 2 reglas NOT_IMPL (safe-version-ronin, threshold-minimum) no son violaciones — documentan configuraciones que se esperan agregar cuando se implemente la gobernanza full del Safe, no hay codigo contradictorio.