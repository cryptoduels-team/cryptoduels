# Verify-skills — Grupo blockchain (2026-11-10)

Run de `update-skills --deep --group blockchain` (PR #1656). Verificación read-only
contra el código real del repo con la metodología de `.pi/skills/verify-skills/SKILL.md`
(ejecutada inline con `--no-agents`, 1 sub-agente para las 4 skills del grupo).

Script base: `pnpm check:rules` (`scripts/skills/check-rules.mjs`).

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gnosis-safe-multisig | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| solidity-ronin | 16 | 0 | 1 | 0 | 0 | 94% | Completo |
| subgraph-indexing | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| uups-proxy-patterns | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

- **Violaciones (severity: error): 0**
- **Drift de versión: 0**
- **Coverage gap (`references/rules.yaml` ausente): 0** — las 4 skills tienen `rules.yaml` válido.

## NOT_IMPL (pre-implementación documentada, no defectos)

### `solidity-ronin/nonce-mgmt` — N/A por diseño

- **Regla:** `getFeeData` presente en el target de la regla.
- **Evidencia:** `rg 'getFeeData' contracts/contracts/` → 0 matches.
- **Causa:** el `rules.yaml` de la skill ya lo declara: *"N/A for contracts — fee management
  lives in the worker/operator by design; contracts cannot call getFeeData. Applicable to
  `scripts/**` only."* Un contrato no puede llamar a `provider.getFeeData()`.
- **Acción:** ninguno; la regla es inaplicable a su target actual por diseño.

### `subgraph-indexing/graphql-first-limit` — sin consumidores GraphQL aún

- **Regla:** `first:` en las queries GraphQL de `apps/web/`.
- **Evidencia:** `rg 'first:' apps/web/src/` devuelve coincidencias, pero todas son
  pseudo-clases CSS de Tailwind (`first:pt-0`, `first:pb-0`).
  `rg 'from.*urql|from.*apollo|from.*graphql-request' apps/web/src/` → 0 matches.
  `apps/web/src/` usa TanStack Query, no un cliente GraphQL.
- **Causa:** pre-implementación, ya registrada en `docs/verify-resolution-2026-09-30.md`
  (*"pre-impl: no production GraphQL consumers yet"*).
- **Acción:** ninguno; se convierte en VIOLATION el día que exista un consumidor real.

## Falsos positivos descartados

- [x] `subgraph-indexing/graphql-first-limit` — `first:pt-0` / `first:pb-0` son CSS Tailwind,
  no GraphQL. Descartado como falso positivo del grep y reclasificado a NOT_IMPL.

## Detalle

### gnosis-safe-multisig — 12/12 OK

- [x] `safe-version-ronin` — `safeVersion: '1.3.0'` en `packages/shared/src/constants/safe.ts:17`
- [x] `contract-networks` — `RONIN_CONTRACT_NETWORKS` export en `packages/shared/src/constants/safe.ts:55`
- [x] `authorize-upgrade-safe` — `onlyRole(DEFAULT_ADMIN_ROLE)` en `contracts/contracts/CryptoDuelsVault.sol:151`
- [x] `initialize-with-safe` — `__AccessControl_init()` en `contracts/contracts/CryptoDuelsVaultSkill.sol:108`; `DEFAULT_ADMIN_ROLE` en `contracts/scripts/post-deploy/transfer-ownership.ts`
- [x] `threshold-minimum` — 2-of-3 MVP → 3-of-5 post-revenue en `docs/product/SAFE-RUNBOOK.md`
- [x] `singleton-address` — `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552` en `packages/shared/src/constants/safe.ts:58`
- [x] `timelock-guard` — sección 5 de `docs/product/SAFE-RUNBOOK.md`
- [x] `hardware-wallet` — Ledger/Trezor en sección 3 de `docs/product/SAFE-RUNBOOK.md`
- [x] `owner-operator-separation` — `_owner`/`_operator`/`DEFAULT_ADMIN_ROLE`/`OPERATOR_ROLE` en `CryptoDuelsVaultSkill.sol:55-56,74,109-110`
- [x] `signing-verification` — EIP-712 + `safe-tx-hashes` + `decode-tx` en `docs/product/SAFE-RUNBOOK.md:28-37`
- [x] `no-active-duels-upgrade` — gate `activeDuelCount > 0n` en `contracts/scripts/upgrade-vault-v11-duel-expiration.ts` y `upgrade-vault-via-safe.ts`
- [x] `ui-domain` — `ronin.safe.onchainden.com` en `packages/shared/src/constants/safe.ts:74-78` y `docs/product/RONIN.md`

### solidity-ronin — 16 OK, 1 NOT_IMPL

- [x] `solidity-version` — `version: '0.8.38'` en `contracts/hardhat.config.ts:30`
- [x] `uups-only` — 0 matches de `TransparentUpgradeableProxy` en `contracts/contracts/*.sol`
- [x] `hardhat-deploy-only` — 0 matches de `@openzeppelin/hardhat-upgrades` en `contracts/hardhat.config.ts`
- [x] `custom-errors` — 0 matches de `require.*"[^"]+"` en `contracts/contracts/*.sol`
- [x] `no-selfdestruct` — 0 matches en `contracts/contracts/*.sol`
- [x] `initialize-not-constructor` — 0 matches de `constructor` de inicialización en `contracts/contracts/*.sol`
- [x] `disable-initializers` — `_disableInitializers()` en `contracts/contracts/CryptoDuelsVault.sol:21`
- [x] `authorize-upgrade` — `_authorizeUpgrade` en `contracts/contracts/CryptoDuelsVault.sol:151`
- [x] `vrf-no-subscriptions` — 0 matches de `VRFCoordinatorV2` en `contracts/contracts/*.sol`
- [x] `vrf-callback-check` — `_fulfillRandomSeed` en `contracts/contracts/CryptoDuelsVault.sol:187`
- [x] `cei-pattern` — `SafeERC20` import + `using SafeERC20` en `contracts/contracts/CryptoDuelsVault.sol:7,40`
- [x] `evm-version-pinned` — `evmVersion: 'prague'` en `contracts/hardhat.config.ts:34`
- [x] `pragma-pinned` — 0 matches de `pragma solidity ^` en `contracts/contracts/*.sol`
- [ ] `nonce-mgmt` — NOT_IMPL: N/A por diseño (ver arriba)
- [x] `foundry-err-cheatcode` — 0 matches de `vm.error(` en `contracts/`
- [x] `slither-ci` — `.github/workflows/slither.yml`
- [x] `aderyn-ci` — `.github/workflows/aderyn.yml`

### subgraph-indexing — 13 OK, 1 NOT_IMPL

- [x] `spec-version` — `specVersion: 1.3.0` en `subgraph/subgraph.yaml:1`
- [x] `api-version` — `apiVersion: 0.0.10` en `subgraph/subgraph.yaml:12`
- [x] `network-name` — `network: ronin` en `subgraph/subgraph.yaml:4`
- [x] `startblock-configured` — `startBlock: 56756660` en `subgraph/subgraph.yaml:8`
- [x] `abi-match` — `Deposited`/`Withdrawn` en `subgraph/subgraph.yaml:16-17`
- [x] `schema-entities` — `Duel`/`Player`/`Deposit`/`Withdrawal` en `subgraph/schema.graphql`
- [x] `player-aggregates` — `wins`/`totalDuels`/`totalEntered`/`totalWon` en `subgraph/schema.graphql`
- [x] `derived-from` — `@derivedFrom(field: "player")` en `subgraph/schema.graphql:23-26`
- [x] `codegen-step` — `graph codegen` en `.github/workflows/subgraph.yml`
- [x] `graph-build` — `graph build` en `.github/workflows/subgraph.yml`
- [ ] `graphql-first-limit` — NOT_IMPL: sin consumidores GraphQL (ver arriba)
- [x] `not-for-live-state` — `docs/product/SUBGRAPH-DEPLOY.md:13`
- [x] `assemblyscript-null-check` — `if (player == null)` / `if (duel == null)` en `subgraph/src/mapping.ts`
- [x] `entity-save` — 14 llamadas `.save()` en `subgraph/src/mapping.ts`

### uups-proxy-patterns — 12/12 OK

- [x] `uups-only` — 0 matches de `TransparentUpgradeableProxy` en `contracts/contracts/*.sol`
- [x] `disable-initializers` — `contracts/contracts/CryptoDuelsVault.sol:21`
- [x] `authorize-upgrade-access-control` — `onlyRole(DEFAULT_ADMIN_ROLE)` en `contracts/contracts/CryptoDuelsVault.sol:151`
- [x] `initializer-modifier` — `reinitializer(1)` en `contracts/contracts/CryptoDuelsVaultSkill.sol:103` (aceptado por nota del rules.yaml)
- [x] `storage-gap` — `uint256[22] private __gap;` en `contracts/contracts/CryptoDuelsVaultAdmin.sol:35`
- [x] `oz-v5-imports` — `UUPSUpgradeable` desde `@openzeppelin/contracts-upgradeable/...` en `CryptoDuelsVaultAdmin.sol:2`
- [x] `no-upgradeTo` — 0 matches de `upgradeTo(` en `contracts/contracts/*.sol`
- [x] `proxy-deploy` — `proxyContract: 'UUPS'` en `contracts/deploy/002_deploy_vault.ts`
- [x] `oz-unsafe-annotation` — `@custom:oz-upgrades-unsafe-allow constructor` en `CryptoDuelsVault.sol`, `CryptoDuelsVaultAdmin.sol`, `CryptoDuelsVaultIntents.sol`
- [x] `reinitializer-pattern` — `reinitializer(1)`…`reinitializer(12)` en `CryptoDuelsVault.sol` y `CryptoDuelsVaultSkill.sol`
- [x] `storage-layout-validation` — `pnpm run storage:check` en `.github/workflows/contracts-tests.yml`
- [x] `proxiable-uuid` — heredado de `UUPSUpgradeable` (`CryptoDuelsVaultAdmin.sol:2`)

## Notas

- Las 4 skills del grupo están en estado `Completo` con coverage ≥ 93%.
- Los 2 NOT_IMPL son pre-implementación documentada, no defectos de código ni de skill.
- El refresh de este run no introdujo reglas nuevas en `rules.yaml`; solo actualizó
  versiones y notas de frescura en `SKILL.md`, así que la superficie verificable no cambió.
