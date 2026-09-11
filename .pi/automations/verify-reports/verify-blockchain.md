# Verify-skills — Grupo blockchain (2026-09-08)

Ejecución: verify-skills --no-agents sobre 11 skills del grupo blockchain, dividido en 2 porciones (2 sub-agentes). Read-only — no se modificó código ni skills.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| solidity-ronin | 10 | 0 | 7 | 0 | 0 | 59% | Parcial |
| uups-proxy-patterns | 9 | 1 | 2 | 0 | 0 | 75% | Violation! |
| deploy-ronin | 5 | 0 | 12 | 0 | 0 | 29% | Parcial |
| gnosis-safe-multisig | 4 | 0 | 8 | 0 | 0 | 33% | Parcial |
| subgraph-indexing | 0 | 0 | 13 | 0 | 0 | 0% | Pre-impl |
| foundry-fuzz-testing | 12 | 0 | 13 | 1 | 0 | 46% | Parcial |
| solidity-testing | 7 | 1 | 8 | 1 | 0 | 41% | Violation! |
| contract-invariant-testing | 4 | 0 | 15 | 0 | 0 | 21% | Pre-impl |
| defi-security | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| slither-analysis | 5 | 0 | 15 | 0 | 0 | 25% | Pre-impl (6 VIOL = fp) |
| aderyn-analysis | 8 | 1 | 3 | 0 | 0 | 70% | Parcial (VIOL = fp) |

Totales: 81 OK / 2 VIOLATION reales (+7 fp) / 96 NOT_IMPL / 2 DRIFT / 0 Unk.

## VIOLATION (reales, requieren decisión)

- [ ] `solidity-testing` — regla `no-magic-indices` (warn): `contracts/test/vault-vrf-gas-formula.test.ts:368` usa índice mágico `duel[7]` en vez de nombre destructurado. Confirmado real.
- [ ] `uups-proxy-patterns` — regla `oz-v5-imports` (error): `contracts/CryptoDuelsVault.sol:4,5,7` importa de `@openzeppelin/contracts-upgradeable`. **Posible falso positivo**: en OZ v5, `contracts-upgradeable` sigue siendo el paquete correcto para contratos upgradeables con `initializer`. Verificar contra changelog de `@openzeppelin/contracts-upgradeable` antes de corregir.

## VIOLATION (falsos positivos — regex demasiado amplio en rules.yaml)

- [ ] `slither-analysis` — 6 VIOLATION marcados fp: `unprotected-upgrade` (CryptoDuelsVault.sol:490 tiene onlyRole), `unindexed-event-address` (regex matchea events indexados correctos), `costly-loop` (loops sin storage writes en invariant tests), `cei-vrf-callback` (implementa CEI correctamente), `custom-storage-layout` (`__gap` es el patrón correcto UUPS), `msg-value-in-nonpayable` (msg.value en función payable correcta). Acción sugerida: afilar regex en `slither-analysis/references/rules.yaml`.
- [ ] `aderyn-analysis` — regla `state-change-without-event` (warn, fp): regex `balances[|duel[|inDuel[` matchea también lecturas de mappings, no solo escrituras. Acción sugerida: distinguir writes de reads en el regex.

## DRIFT

- [ ] `solidity-testing` — regla `oz-contracts-version`: repo usa `@openzeppelin/contracts@^5.6.1` (contracts/package.json:22), skill espera 5.7. `^5.6.1` NO resuelve a 5.7.x. Upgrade pendiente si se requieren features de 5.7 (EIP712 shortString, at()→pos()).
- [ ] `foundry-fuzz-testing` — regla `evm-version`: repo usa `evm_version = "osaka"` (contracts/foundry.toml:13), regla espera `cancun|prague`. **No es un error**: osaka es válido en solc 0.8.28+ y es el EVM target del proyecto. Acción sugerida: actualizar la regla para aceptar `osaka`.

## NOT_IMPL destacados (por severidad)

- [ ] `deploy-ronin` — `fork-run-no-reset` (error, regla nueva de este refresh): aún no hay uso de `--is-fork`/ausencia de `--reset` en deploy scripts — la regla se aplicó esta semana; revisar scripts de fork.
- [ ] `deploy-ronin` — `tier-configuration` (error): `setTier` vive en `scripts/configure-tiers.ts` pero la regla apunta a `scripts/post-deploy/` inexistente. Actualizar target de la regla.
- [ ] `deploy-ronin` — `ownership-transfer` (error): sin `transferOwnership` en scripts.
- [ ] `foundry-fuzz-testing` — `solc-version` (error): sin `solc_version` en foundry.toml (el pin vive en hardhat.config.ts).
- [ ] `gnosis-safe-multisig` — `threshold-minimum` (error): sin configuración de threshold 2-of-3 documentada/encontrada.
- [ ] `slither-analysis` — sin CI de slither (`.github/workflows/` sin referencia a slither) ni `slither.config.json`.
- [ ] `aderyn-analysis` — `compile-before-aderyn` (aderyn.yml:53 corre aderyn sin `hardhat compile` previo), sin SARIF output, sin MCP server.
- [ ] `subgraph-indexing` — subgraph no implementado (0% — pre-impl, esperado).
- [ ] `contract-invariant-testing` — los 4 invariantes y handlers EXISTEN pero en `contracts/foundry/invariant/` mientras las reglas apuntan a `contracts/test/invariant/`. Los invariantes reales: AccountingInvariant.t.sol:53, InDuelConsistency.t.sol:51, FeeExactness.t.sol:49, VRFIdempotency.t.sol:53, Handler.t.sol:46. Acción sugerida: corregir targets en rules.yaml.

## Cobertura global

- Total reglas evaluadas: ~190 (97 porción 1 + ~93 porción 2)
- Coverage global porción 1: 41% (40/97)
- Coverage global porción 2: 47% (aprox.)
- defi-security: única skill con 100% de implementación.
- Los NOT_IMPL masivos en slither/CI rules reflejan ausencia de CI security pipeline, no drift de skills.

## Resultado

- Verify-skills: completado sobre 11/11 skills del grupo blockchain.
- 0 fallos de sub-agente — no se requieren reintentos.
