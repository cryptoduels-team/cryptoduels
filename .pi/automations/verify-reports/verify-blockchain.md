# Verify-skills — Grupo blockchain (2026-09-14)

Ejecución: Fase 6 de `update-skills-blockchain.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Targets: `contracts/`, `contracts/deploy/`. Alcance: 11 skills, 189 reglas.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 11 | 0 | 3 | 0 | 0 | 79% | Completo |
| contract-invariant-testing | 12 | 0 | 8 | 0 | 0 | 60% | Parcial |
| defi-security | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| deploy-ronin | 11 | 0 | 7 | 0 | 0 | 61% | Parcial |
| foundry-fuzz-testing | 3 | 0 | 21 | 2 | 0 | 12% | Pre-impl |
| gnosis-safe-multisig | 10 | 0 | 2 | 0 | 0 | 83% | Completo |
| slither-analysis | 11 | 0 | 10 | 0 | 0 | 52% | Parcial |
| solidity-ronin | 14 | 0 | 3 | 0 | 0 | 82% | Completo |
| solidity-testing | 7 | 1 | 8 | 1 | 0 | 41% | Violation! |
| subgraph-indexing | 1 | 0 | 12 | 0 | 0 | 8% | Pre-impl |
| uups-proxy-patterns | 10 | 0 | 2 | 0 | 0 | 83% | Completo |

Totales: 107 OK | 1 VIOLATION | 76 NOT_IMPL | 3 DRIFT | 2 INFO. Coverage del grupo: 57% (107/187).

## VIOLATION (1 real)

- [ ] `solidity-testing/no-magic-indices` (warn) — `contracts/test/vault-vrf-gas-formula.test.ts:368` usa el índice mágico `duel[7]` en vez de destructurar el struct. Confirmado real (coincide con el run 2026-09-08).

## NOT_IMPL — Gaps reales (agrupados)

- [ ] **CI de seguridad ausente**: sin `.github/workflows` que ejecute slither/aderyn/echidna, sin `contracts/slither.config.json`, sin SARIF — 10 reglas de `slither-analysis` + 3 de `aderyn-analysis` + `contract-invariant-testing/slither-version`, `echidna-version`.
- [ ] **`foundry-fuzz-testing`**: 21 reglas sin implementar (VRF late/double callback, `vm.deal`, `vm.expectRevert`, `expectEmit`, `ffi`, `assumeNoRevert`, `err`, `storage hooks`, `cast events`, seeds deterministas, foundryup pin en CI). Pre-implementación, no regresión.
- [ ] **`subgraph-indexing`**: 12 reglas — el subgraph no está implementado (0% pre-impl, esperado).
- [ ] **`contract-invariant-testing`**: corpus dir, `fulfillTwice`, `isolate`, pins CI sin configurar.
- [ ] **`deploy-ronin`**: `contracts/scripts/post-deploy/*` no existe (ownership-transfer, allowlist-mainnet, rollback-script, hardhat-grep-exclude-ci, hardhat-verify-programmatic, deployments en .gitignore, sourcify trailing slash).
- [ ] **`gnosis-safe-multisig`**: sin `initialize` con Safe ni hardware wallet en el flujo documentado.
- [ ] **`solidity-testing`**: sin `gas-stats`/snapshot, sin `networkHelpers`, sin `seed` en `[fuzz]`, sin `mock-vrf`/`reentrancy-attacker` dedicados, sin coverage target.
- [ ] **`uups-proxy-patterns`**: sin validación de storage layout ni `proxiableUUID` explícito (hardhat-deploy UUPS lo gestiona — validar).

## Falsos positivos / defectos de regla descartados (Fase C)

- [x] `aderyn-analysis/state-change-without-event` — regex `balances\[|duel\[|inDuel\[` captura lecturas y escrituras (`CryptoDuelsVault.sol:129` es un write correcto con evento); acotar regex.
- [x] `aderyn-analysis/require-with-string`, `defi-security/custom-errors`, `solidity-ronin/custom-errors` — **0** `require("...")` en `contracts/contracts/*.sol` (grep directo y `require.*"[^"]+"` → 0 matches). El regex produce un falso VIOLATION.
- [x] `slither-analysis/unprotected-upgrade` — `_authorizeUpgrade` tiene `onlyRole` (`CryptoDuelsVault.sol:490`); es la protección, no la vulnerabilidad (anti-pattern → pattern).
- [x] `slither-analysis/cei-vrf-callback` — `_fulfillRandomSeed` implementa CEI correctamente (`Vault:287`).
- [x] `slither-analysis/custom-storage-layout` — `__gap` es el patrón estándar UUPS (`CryptoDuelsVaultAdmin.sol:76`).
- [x] `slither-analysis/msg-value-in-nonpayable` — `msg.value` está en funciones `payable` (`Vault:277,493`).
- [x] `slither-analysis/unindexed-event-address`, `costly-loop` — regex falso positivo.
- [x] `contract-invariant-testing/forge-reinit` — matchea `remappings = [` en `foundry.toml:7` (correcto, reproducibilidad).
- [x] `foundry-fuzz-testing/foundry-version` — el `expect` con doble escape (`1\\.8\\.[01]`) no matchea; el valor real `foundry_version: "1.8.1"` SÍ cumple.
- [x] `uups-proxy-patterns/oz-v5-imports` — en OZ v5 `@openzeppelin/contracts-upgradeable` sigue siendo el paquete correcto para `initializer` (posible FP; verificar changelog).
- [x] `contract-invariant-testing` (7 reglas `invariant-*`, `handler-pattern`, `ghost-variables`, `multi-actor`) — los invariantes EXISTEN en `contracts/foundry/invariant/` (`AccountingInvariant.t.sol`, `InDuelConsistency.t.sol`, `FeeExactness.t.sol`, `VRFIdempotency.t.sol`, `Handler.t.sol`); las reglas apuntan a `contracts/test/invariant/`.
- [x] `defi-security/oz-v560-proxy-init` — target matchea 0; `deployViaProxy` + `initialize` están en `contracts/deploy/002_deploy_vault.ts`.

## DRIFT (3)

- [ ] `solidity-testing/oz-contracts-version` — repo usa `@openzeppelin/contracts@^5.6.1`; la skill espera 5.7 (`^5.6.1` no resuelve a 5.7.x). Upgrade pendiente si se requieren features 5.7.
- [ ] `foundry-fuzz-testing/evm-version` — repo usa `evm_version = "osaka"` (`contracts/foundry.toml:13`); la regla espera `cancun|prague`. `osaka` es válido en solc 0.8.28+ → actualizar la regla.
- [ ] `foundry-fuzz-testing/solc-version` — sin `solc_version` en `foundry.toml` (el pin vive en `hardhat.config.ts`).

## Notas

- `defi-security` es la única skill 100% conforme (17 reglas). `subgraph-indexing` y `foundry-fuzz-testing` están en pre-implementación documentada.
- El ruido de `slither-analysis` (6 VIOLATION) y `aderyn-analysis`/`require-string` proviene de `rules.yaml`, no del código: anti-patterns con tipo o regex incorrectos.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-blockchain.md (incluido en el PR).
