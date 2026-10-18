# Verify-skills — Grupo blockchain (2026-10-13)

Run 6 · automatización `.pi/automations/update-skills-blockchain.md` · verificación inline (verify-skills --no-agents) por sub-agente gentle-ai-verify · skills: gnosis-safe-multisig, solidity-ronin, subgraph-indexing, uups-proxy-patterns.

## Tabla resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gnosis-safe-multisig | 9 | 0 | 2 | 1 | 0 | 75% | Parcial |
| solidity-ronin | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| subgraph-indexing | 10 | 0 | 0 | 0 | 1 | 100% | Completo |
| uups-proxy-patterns | 10 | 0 | 0 | 0 | 0 | 100% | Completo |

**VIOLATION: ninguna.** 0 reglas de código contradicen el repo.

## Items verificados (OK — selección con evidencia)

- [x] `_authorizeUpgrade` gated por `DEFAULT_ADMIN_ROLE` — `contracts/contracts/CryptoDuelsVault.sol:310`
- [x] `_disableInitializers()` en constructor — `CryptoDuelsVault.sol:30`
- [x] UUPS-only: 0 matches `TransparentUpgradeableProxy`; `proxyContract: 'UUPS'` en `contracts/deploy/002_deploy_vault.ts:88`
- [x] 0 matches `@openzeppelin/hardhat-upgrades` (hardhat-deploy obligatorio)
- [x] pragma exacto `0.8.28` (0 matches `pragma solidity ^`) — `contracts/hardhat.config.ts:21`
- [x] Safe v1.3.0 canonical en Ronin: `safeVersion: '1.3.0'` + singleton `0xd9Db…9552` — `packages/shared/src/constants/safe.ts:12,44`
- [x] `RONIN_CONTRACT_NETWORKS` obligatorio — `safe.ts:38`
- [x] Threshold 2-of-3, timelock, hardware wallet, verificación `safe_tx_hash` EIP-712, dominio `ronin.safe.onchainden.com` — `docs/product/SAFE-RUNBOOK.md:64,11,103,137,233`
- [x] No upgrade con duelos activos: guard `activeDuelCount > 0n` — `contracts/scripts/safe/upgrade-vault-via-safe.ts:159`
- [x] Subgraph: `specVersion: 1.3.0`, `apiVersion: 0.0.10`, `network: ronin`, `startBlock: 47760690` — `subgraph/subgraph.yaml:1,7,11,14`
- [x] Entities Duel/Player/Deposit/Withdrawal + agregados + `@derivedFrom` — `subgraph/schema.graphql:4,22,38,47,24-29,32-35`
- [x] Null-checks y `.save()` en mapping — `subgraph/src/mapping.ts:25,112,171` y 8 llamadas `.save()`
- [x] CI: codegen+build (`subgraph.yml:76,80`), slither (`slither.yml:62,129`), aderyn (`aderyn.yml:50,87`), storage:check (`contracts-tests.yml:115`)
- [x] Storage gaps `uint256[28] __gap` — `contracts/contracts/CryptoDuelsVaultAdmin.sol:96`; `reinitializer(1..9)` en Vault/VaultSkill
- [x] 0 matches `selfdestruct`, `upgradeTo(`, `require("...")` con string, `VRFCoordinatorV2`, `vm.error(`

## NOT_IMPL (con evidencia)

- [ ] gnosis-safe-multisig / `initialize-with-safe`: `CryptoDuelsVaultSkill.sol:80-92` usa AccessControl (`__AccessControl_init()` + `_grantRole(DEFAULT_ADMIN_ROLE, _owner)`), no `__Ownable_init(safeAddress)`. La separación Safe↔Vault se logra post-deploy vía `transferOwnership`. La regla asume un patrón Ownable que el repo no usa. → acción futura: retargetear la regla al patrón real (AccessControl + transferencia post-deploy) o documentar la decisión.
- [ ] gnosis-safe-multisig / `owner-operator-separation`: sin frase explícita "separate/distinct" en `packages/shared/src/constants/safe.ts` ni docs; separación existente en código (`_owner` vs `_operator`) pero no verbalizada en los targets de la regla. → follow-up menor de documentación.
- [ ] solidity-ronin / `evm-version-pinned`: `contracts/hardhat.config.ts:25` declara "No explicit evmVersion needed" — solc 0.8.28 no soporta `evmVersion: "amsterdam"`. No-verificable por limitación de compilador; la nota de la regla ya lo documenta. (N/A justificado; `nonce-mgmt` también N/A — vive en worker.)

## DRIFT

- [ ] gnosis-safe-multisig / relay-kit 6.1.1 + Safe4337Pack: documentado en SKILL.md (líneas 38/94/105) pero `@safe-global/*` NO es dependencia del repo (solo `safe-apps-sdk` transitiva). Es knowledge para integración futura de gas sponsorship, no estado actual. → correcto como documentación; no confundir con implementación.

## UNKNOWN

- [ ] subgraph-indexing / `not-for-live-state`: el target de la regla incluye `packages/subgraph/**/*.md`, directorio inexistente (el repo usa `subgraph/`). La nota RESOLVED apunta a `docs/product/SUBGRAPH-DEPLOY.md`. → follow-up: corregir el path target de la regla en `references/rules.yaml`.

## No verificable desde rules.yaml (integridad)

- Foundry v1.8.5 y Envio v3.14.0 son herramientas CLI externas (no dependencias del repo): su versión se valida contra fuentes upstream (releases.atom, envio.dev/changelog), no contra package.json.
- relay-kit/Safe4337Pack no tiene superficie de código en el repo (vedi DRIFT).
