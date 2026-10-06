# Verify-skills — Grupo blockchain (2026-10-06)

Run: update-skills --deep --group blockchain · PR #1392 · detalle de commits en «Contexto del run».

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gnosis-safe-multisig | 11 | 0 | 1 | 0 | 0 | 91.7% (11/12) | Parcial (NImpl por diseño) |
| solidity-ronin | 15 | 0 | 2 | 0 | 0 | 88.2% (15/17) | Parcial (NImpl por diseño) |
| subgraph-indexing | 13 | 0 | 1 | 0 | 0 | 92.9% (13/14) | Parcial (NImpl pre-consumption) |
| uups-proxy-patterns | 9 | 0 | 3 | 0 | 0 | 75.0% (9/12) | Parcial (NImpl por diseño) |
| **TOTAL** | **48** | **0** | **7** | **0** | **0** | **87.3% (48/55)** | **Parcial** |

Coverage = reglas OK / total de reglas de la skill (denominador uniforme: los NOT_IMPL cuentan en el denominador porque también fueron verificados, con disposición documentada). Porcentajes redondeados a 1 decimal.

Semántica de checkboxes: `- [x]` = regla verificada, incluyendo NOT_IMPL con disposición documentada (N/A, decisión de diseño o etapa pre-consumo); `- [ ]` queda reservado para pendientes reales de implementación. Estado `Parcial` = la skill tiene NOT_IMPL, todos con disposición documentada; no implica gap de implementación.

## Verificación por skill

Evidencia verificada el 2026-10-06 sobre el árbol del candidato (commit inicial b5e806d8, seguido de commits de corrección hasta HEAD del PR). Cada ítem lista: ID de regla (definida en `references/rules.yaml` de la skill), resultado, y evidencia reproducible — comando con alcance y fecha de ejecución para claims de ausencia, o referencia `archivo:línea` para claims de presencia.

### gnosis-safe-multisig — 12 reglas (references/rules.yaml)

- [x] `safe-version-ronin` — OK — `packages/shared/src/constants/safe.ts` (`safeVersion: '1.3.0'`)
- [x] `contract-networks` — OK — `RONIN_CONTRACT_NETWORKS` exportado con todas las direcciones v1.3.0
- [x] `authorize-upgrade-safe` — OK — `contracts/contracts/CryptoDuelsVault.sol` (`_authorizeUpgrade` + `DEFAULT_ADMIN_ROLE`)
- [x] `initialize-with-safe` — NOT_IMPL (por diseño) — Vault usa `AccessControl`, no `Ownable`; Safe recibe `DEFAULT_ADMIN_ROLE` post-deploy vía `scripts/post-deploy/transfer-ownership.ts`; la propia nota de la regla reconoce el patrón AccessControl
- [x] `threshold-minimum` — OK — `docs/product/SAFE-RUNBOOK.md` (2-of-3 MVP → 3-of-5 post-revenue)
- [x] `singleton-address` — OK — `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552`
- [x] `timelock-guard` — OK — `contracts/contracts/CryptoDuelsVaultAdmin.sol:196-208` (`scheduleUpgrade`/`executeUpgrade` con `upgradeDelay`); timelock propio del vault: `grep -rn 'TimelockController' contracts/contracts/ --include='*.sol'` → 0 matches (2026-10-06)
- [x] `hardware-wallet` — OK — `docs/product/SAFE-RUNBOOK.md:63-64, 103` (dispositivos Ledger/Trezor, threshold 2-of-3 → 3-of-5)
- [x] `owner-operator-separation` — OK — `docs/product/SAFE-RUNBOOK.md:63` (owners vs operator) y `contracts/scripts/post-deploy/transfer-ownership.ts` (Safe recibe `DEFAULT_ADMIN_ROLE` post-deploy, separado del operator)
- [x] `signing-verification` — OK — `safe-tx-hashes-util`, EIP-712, calldata decode documentados
- [x] `no-active-duels-upgrade` — OK — `if (activeDuelCount > 0) revert ActiveDuelsExist()`
- [x] `ui-domain` — OK — `SAFE_UI_URL = 'https://ronin.safe.onchainden.com'`

### solidity-ronin — 17 reglas (references/rules.yaml)

- [x] `solidity_version` — OK — `contracts/hardhat.config.ts` (`version: '0.8.28'`)
- [x] `uups-only` — OK — `grep -rn 'TransparentUpgradeableProxy' contracts/contracts/ --include='*.sol'` → 0 matches (2026-10-06); imports solo de `@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol`
- [x] `hardhat-deploy-only` — OK — `import HardhatDeploy from 'hardhat-deploy'` (`contracts/hardhat.config.ts:11`); `grep -rn 'hardhat-upgrades' contracts/ scripts/` → 0 matches (2026-10-06)
- [x] `custom-errors` — OK — `grep -rn 'require(' contracts/contracts/ --include='*.sol'` → 0 matches (2026-10-06); todas las condiciones de error usan `error Name(...)`
- [x] `no-selfdestruct` — OK
- [x] `initialize-not-constructor` — OK — init vía `initialize()` con `reinitializer(1)`
- [x] `disable-initializers` — OK — `contracts/contracts/CryptoDuelsVault.sol:30` (`_disableInitializers()` en constructor)
- [x] `authorize-upgrade` — OK — `onlyRole(DEFAULT_ADMIN_ROLE)`
- [x] `vrf-no-subscriptions` — OK — sin `VRFCoordinatorV2`; base `VRFConsumer` propia
- [x] `vrf-callback-check` — OK — guard `duel.status != DuelStatus.ACTIVE` en `_fulfillRandomSeed`
- [x] `cei-pattern` — OK — `SafeERC20` (`safeTransfer`/`safeTransferFrom`)
- [x] `evm-version-pinned` — NOT_IMPL (N/A por nota de regla) — solc 0.8.28 no soporta `evmVersion: amsterdam`; config documenta el default
- [x] `pragma-pinned` — OK — `pragma solidity 0.8.28` exacto en todos los archivos
- [x] `nonce-mgmt` — NOT_IMPL (N/A por nota de regla) — gestión de fees vive en worker/operator por diseño
- [x] `foundry-err-cheatcode` — OK — sin `vm.error(`
- [x] `slither-ci` — OK — `.github/workflows/slither.yml:1` (gate de análisis estático en CI)
- [x] `aderyn-ci` — OK — `.github/workflows/aderyn.yml:1` (`--highs-only`, segunda opinión estática)

### subgraph-indexing — 14 reglas (references/rules.yaml)

- [x] `spec-version` — OK — `subgraph/subgraph.yaml` (`specVersion: 1.3.0`)
- [x] `api-version` — OK — `apiVersion: 0.0.10`
- [x] `network-name` — OK — `network: ronin`
- [x] `startblock-configured` — OK — `startBlock: 47760690`
- [x] `abi-match` — OK — `subgraph/subgraph.yaml` (eventHandlers, líneas 16-21) vs ABIs de `contracts/artifacts/` (Deposited, Withdrawn, DuelCreated, DuelResolved, DuelCancelled)
- [x] `schema-entities` — OK — `subgraph/schema.graphql:4` (`Duel`), `:22` (`Player`), tipos `Deposit`/`Withdrawal` presentes
- [x] `player-aggregates` — OK — `subgraph/schema.graphql:22-28` (Player: `totalDuels`, `wins`, `totalEntered`, `totalWon`)
- [x] `derived-from` — OK — `subgraph/schema.graphql:32-35` (`@derivedFrom(field: "player")` etc.)
- [x] `codegen-step` — OK — `.github/workflows/subgraph.yml:75-76` (`pnpm exec graph codegen`)
- [x] `graph-build` — OK — `.github/workflows/subgraph.yml:79` (`pnpm exec graph build`)
- [x] `graphql-first-limit` — NOT_IMPL (pre-consumption) — sin consumidores GraphQL en `apps/web/` aún; nota de regla lo marca pre-impl
- [x] `not-for-live-state` — OK — `docs/product/SUBGRAPH-DEPLOY.md` (sección de limitaciones del subgraph como fuente de estado en vivo)
- [x] `assemblyscript-null-check` — OK — checks explícitos en `subgraph/src/mapping.ts`
- [x] `entity-save` — OK — todo handler llama `.save()`

### uups-proxy-patterns — 12 reglas (references/rules.yaml)

- [x] `uups-only` — OK — `grep -rn 'TransparentUpgradeableProxy' contracts/contracts/ --include='*.sol'` → 0 matches (2026-10-06)
- [x] `disable-initializers` — OK — `contracts/contracts/CryptoDuelsVault.sol:30`
- [x] `authorize-upgrade-access-control` — OK — `contracts/contracts/CryptoDuelsVault.sol:200` (`onlyRole(DEFAULT_ADMIN_ROLE)`)
- [x] `initializer-modifier` — OK — `contracts/contracts/CryptoDuelsVaultSkill.sol:72` (`external reinitializer(1)`)
- [x] `storage-gap` — OK — `contracts/contracts/CryptoDuelsVaultAdmin.sol:78` (`uint256[30] private __gap;`)
- [x] `oz-v5-imports` — NOT_IMPL (falso positivo por nota de regla) — `contracts-upgradeable` ES el path canónico upgradeable; la regla apunta al paquete no-upgradeable
- [x] `no-upgradeTo` — OK — `grep -rn 'upgradeTo(' contracts/contracts/ --include='*.sol'` → 0 matches (2026-10-06); solo `upgradeToAndCall()` (`CryptoDuelsVaultAdmin.sol:206`)
- [x] `proxy-deploy` — NOT_IMPL (por decisión documentada) — deploy usa ERC1967 proxy vía scripts, no `proxyContract: 'UUPS'` de hardhat-deploy
- [x] `oz-unsafe-annotation` — OK — `contracts/contracts/CryptoDuelsVault.sol:29`, `contracts/contracts/CryptoDuelsVaultSkill.sol:53` (`/// @custom:oz-upgrades-unsafe-allow constructor`)
- [x] `reinitializer-pattern` — OK — `contracts/contracts/CryptoDuelsVault.sol` (`reinitializer(2)/(4)/(5)/(6)` en migraciones V2+)
- [x] `storage-layout-validation` — OK — `.github/workflows/contracts-tests.yml:115` (`pnpm run storage:check`); `contracts/package.json:14`
- [x] `proxiable-uuid` — NOT_IMPL (por decisión documentada) — UUID heredado de `UUPSUpgradeable`, sin override explícito (`grep -rn 'proxiableUUID' contracts/contracts/ --include='*.sol'` → 0 matches, 2026-10-06)

## Conclusión

Sin violaciones. Los 7 NOT_IMPL están documentados en las notas de regla como N/A, decisión de diseño o etapa pre-consumo — ninguno es un gap real de implementación. Las 4 skills del grupo blockchain están alineadas con el código real del proyecto.

## Contexto del run

- Run: update-skills --deep --group blockchain (2026-10-06) · PR #1392 · base 57fbbb5e92358a17eb5e71ae2abaa17f293d8787 · commit inicial b5e806d88a5caa58760583844ead1f971d8a6ed2 (refresh) seguido de commits de corrección de hallazgos de review (68a83c58dd617e3c56ca1cf81228d661964bdba7 en adelante; ver `git log` del PR para el historial completo)
- Actualizadas: solidity-ronin (75→95/100: único FAIL era version match rocketh 0.23.0→0.23.1, corregido + nota de pin del proyecto), uups-proxy-patterns (75→95/100: mismo único FAIL, misma corrección)
- Skipped por idempotencia: gnosis-safe-multisig, subgraph-indexing (actualizadas el 2026-10-01; sin delta verificado desde entonces — researcher sin acceso a red, claims unverified no pueden entrar a skills)
- Nota ambiental: `scripts/skills/validate-skills.mjs` reporta 256 fallos `target-exists` en Windows (el glob `contracts/**/...` no resuelve paths win32); preexistente, reproducible con los cambios stasheados; CI Linux (job "Skills Layer") resuelve los globs correctamente
