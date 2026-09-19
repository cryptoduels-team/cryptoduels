# Feature: verify-reports-gaps

## Objetivo
Implementar la totalidad de los gaps documentados en `.pi/automations/verify-reports/verify-backend.md` y `verify-blockchain.md`: 81 NOT_IMPL (5 backend + 76 blockchain), 1 VIOLATION, 3 DRIFT. Alcance absoluto aprobado por el director (grill 2026-09-19). Perspectiva Binance/Apple: integridad, confidencialidad, disponibilidad, escalabilidad. Cero pre-existing errors en archivos tocados; cero deuda arrastrada.

## Decisiones del grill
1. Alcance: **absoluto** — todos los NOT_IMPL, incluidos subgraph (The Graph/Goldsky) y corpus Foundry.
2. DRIFT OZ: **upgrade a ^5.7.x** con suite completa de contratos corriendo.
3. Subgraph: **The Graph/Goldsky** (schema + handlers + codegen + tests; deploy manual documentado).
4. VRF timeout: cablear el `vrfTimeoutMs` EXISTENTE del config (`config.env-validator.ts`, default 300s) al paso VRF del saga; exportar constante con nombre. Sin duplicar constantes.
5. ws-api-key: verificar capacidad del provider; header `X-API-Key` si es soportado, si no alinear regla al query param (documentando el tradeoff).
6. Los 28 defectos de regla `rules.yaml` (reporte backend) entran en scope: son deuda documentada del propio reporte.
7. Entrega: PRs encadenados por work-package (aceptado por el director en la opción de alcance absoluto).

## Work packages
- **WP1-backend (M)**: 5 NOT_IMPL worker con TDD RED→GREEN.
  - [x] T1.1 bulkhead drain/reject-on-clear (`apps/worker/src/infra/bulkhead.ts`)
  - [x] T1.2 siwe requireCanonical (`apps/worker/src/auth/siwe.ts`)
  - [x] T1.3 TICK_INTERVAL exportado (`apps/worker/src/matchmaking/tick.ts`)
  - [x] T1.4 (decisión: query param, regla se alinea en WP8) ws-api-key transporte (`apps/worker/src/operator/clients.ts`)
  - [x] T1.5 VRF timeout cableado al saga (`apps/worker/src/ws/saga/create-duel-saga.ts`)
- **WP2-contratos (M)**: VIOLATION + DRIFT.
  - [x] T2.1 duel[7] → destructuring (`contracts/test/vault-vrf-gas-formula.test.ts:368`)
  - [x] T2.2 solc_version en `contracts/foundry.toml` (0.8.28, alineado con hardhat.config.ts)
  - [x] T2.3 (403 hardhat + 4 forge tests verdes) OZ ^5.6.1 → ^5.7.x + suite completa verde
  - [x] T2.4 regla evm-version acepta osaka (rules.yaml)
- **WP3-ci-seguridad (M)**:
  - [ ] T3.1 workflow Slither + `contracts/slither.config.json` + SARIF
  - [ ] T3.2 aderyn config/ajustes si la regla lo exige
  - [ ] T3.3 foundryup pin en CI (reglas foundry-version/echidna-version)
- **WP4-foundry (XL)**: 21 reglas foundry-fuzz-testing + extras contract-invariant-testing/solidity-testing.
  - [ ] T4.1 corpus dirs + seeds deterministas + `[fuzz]` seed en foundry.toml
  - [ ] T4.2 cheatcode tests: vm.deal, expectRevert, expectEmit, ffi, assumeNoRevert, err, storage hooks, cast events
  - [ ] T4.3 VRF late/double callback tests (fulfillTwice, isolate)
  - [ ] T4.4 gas-stats/snapshot, networkHelpers, coverage target
  - [ ] T4.5 dedupe MockVRFCoordinator/ReentrancyAttacker (una sola fuente)
- **WP5-post-deploy (L)**: `contracts/scripts/post-deploy/` — ownership-transfer, allowlist-mainnet, rollback, hardhat-grep-exclude-ci, hardhat-verify-programmatic, deployments gitignore, sourcify trailing slash.
- **WP6-patrones (S)**: gnosis-safe (initialize con Safe, hardware wallet flow) + uups (storage layout validation, proxiableUUID).
- **WP7-subgraph (XL)**: schema.graphql (DuelCreated/DuelResolved/Deposited/Withdrawn), subgraph.yaml, handlers TS, codegen, tests de mapeo, docs de deploy Goldsky.
- **WP8-rules (M)**: 28 defectos de regla backend + alineación de reglas resueltas (ws-api-key, oz-version, invariant paths, solc-version) + actualizar ambos verify-reports al estado resultante.

## Criterios de aceptación
- TDD RED→GREEN en WP1 (tests nuevos que fallan antes, pasan después).
- Suite worker (`pnpm -w turbo run test` scope worker) y contratos (hardhat test + forge test) verdes tras cada WP.
- type-check + lint + biome limpios en archivos tocados; cero errores pre-existing nuevos.
- Cada WP cierra con work-unit commit convencional en la rama del feature.
- Verify-reports actualizados: cada item resuelto marcado con evidencia (commit/PR).

## Estado
- [x] WP1 — completado (TDD RED 11 fallos → GREEN 68 tests, tsc/biome limpios, commit 9d0e1f47)
- [x] WP2 — completado
- [ ] WP3 — pendiente
- [ ] WP4 — pendiente
- [ ] WP5 — pendiente
- [ ] WP6 — pendiente
- [ ] WP7 — pendiente
- [ ] WP8 — pendiente

## Evidencia de verificación
(registrar por WP: comandos ejecutados y resultado observado)

## Siguiente paso
P7 TDD RED para WP1 (delegar a gentle-ai-worker).
