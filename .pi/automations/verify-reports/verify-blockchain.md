# Verify-skills — Grupo blockchain (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Run de verify-skills (`--no-agents`, read-only) sobre las 4 skills del grupo blockchain,
ejecutado en 1 porción (grupo < 5 skills). Evidencia verificada contra código real
(`contracts/`, `subgraph/`, `packages/shared/`, `docs/`, `.github/workflows/`); falsos
positivos descartados tras grep directo. No se editó código ni skills durante la verificación.

Los conteos se derivan de la tabla detalle por regla (evidencia archivo:línea), que es la
fuente autoritativa de este run.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| solidity-ronin | 14 | 1 | 2 | 0 | 0 | 14/15 | Parcial |
| uups-proxy-patterns | 8 | 0 | 3 | 1 | 0 | 8/9 | Parcial |
| subgraph-indexing | 12 | 0 | 2 | 0 | 0 | 12/12 | OK (2 informativos) |
| gnosis-safe-multisig | 9 | 0 | 3 | 0 | 0 | 9/9 | OK (3 informativos) |

Total: 43 OK / 1 VIOLATION / 10 NOT_IMPL / 1 DRIFT / 0 UNKNOWN (55 reglas evaluadas).

## VIOLATION

- [x] `solidity-ronin` / `pragma-pinned` (severidad: error) — `contracts/scripts/cast-events-reference.sol:2`
  usa `pragma solidity ^0.8.28;` (pragma flotante) dentro del scope `contracts/**/*.sol`.
  Impacto bajo (script de referencia, no contrato de producción), pero incumple la regla
  de la skill. Acción sugerida: fijar `pragma solidity 0.8.28;` o excluir el script del scope. **(fixed 5616b26e)**

## DRIFT

- [x] `uups-proxy-patterns` / `oz-v5-imports` (severidad: warn) —
  `contracts/contracts/CryptoDuelsVaultAdmin.sol:4` importa `UUPSUpgradeable` desde
  `@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol` (ruta legacy) en
  vez de la ruta canónica OZ v5.5+. Resto de contratos: OK.

## NOT_IMPL (con evidencia)

- [x] `solidity-ronin` / `evm-version-pinned` (config) — `contracts/hardhat.config.ts` no
  declara `evmVersion: "amsterdam"` explícitamente (grep `amsterdam` sin resultados en el
  config). Riesgo: al subir de solc, el EVM default puede cambiar. **(regla actualizada: solc 0.8.28 no soporta amsterdam, changelog oficial)**
- [x] `solidity-ronin` / `nonce-mgmt` (pattern, informativo) — sin `getFeeData()` en
  `contracts/**/*.sol`; la gestión de fees vive fuera de los contratos (worker/operator). **(N/A)**
- [x] `uups-proxy-patterns` / `initializer-modifier` (pattern) — `contracts/contracts/CryptoDuelsVaultSkill.sol:59`
  usa `reinitializer(1)` en vez del modificador `initializer` (válido para una inicialización
  posterior, pero no coincide con el patrón que busca la regla). **(decisión en regla)**
- [x] `uups-proxy-patterns` / `proxy-deploy` (pattern) — ningún deploy script usa
  `proxyContract: 'UUPS'` (grep en `contracts/deploy/**/*.ts` sin resultados); el flujo real
  de deploy no pasa por ese patrón de hardhat-deploy. **(decisión en regla)**
- [x] `uups-proxy-patterns` / `proxiable-uuid` (pattern) — sin `proxiableUUID()` ni
  `eip1967.proxy.implementation` en `contracts/**/*.sol`. **(decisión en regla)**
- [x] `subgraph-indexing` / `graphql-first-limit` (pattern) — sin queries GraphQL de
  producción en `apps/web/src/` con `first:` (solo coincidencia CSS `FAQSection.tsx:105`). **(pre-impl en regla)**
- [x] `subgraph-indexing` / `not-for-live-state` (config) — ninguna doc aclara que el
  subgraph es solo histórico (no estado en vivo). **(already-ok)**
- [x] `gnosis-safe-multisig` / `initialize-with-safe` (pattern) — la inicialización usa
  `__AccessControl_init()` + `_grantRole(DEFAULT_ADMIN_ROLE, _owner)`
  (`contracts/contracts/CryptoDuelsVaultSkill.sol:65`), no `__Ownable_init(safeAddress)`. **(decisión en regla)**
- [ ] `gnosis-safe-multisig` / `timelock-guard` (config) — `docs/product/SAFE-RUNBOOK.md`
  documenta el timelock solo como TODOs pendientes (`[ ] Timelock configurado > 0`); sin
  implementación real. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [ ] `gnosis-safe-multisig` / `signing-verification` (config) — EIP-712 / `safe-tx-hashes`
  documentados como procedimientos operativos en `docs/product/SAFE-RUNBOOK.md:136-170`,
  no como código implementado. **(deferred — docs/verify-resolution-2026-09-30.md)**

## Comprobaciones anti-falso-positivo realizadas

- [x] `pragma-pinned` confirmada: la línea 2 del archivo existe con `^0.8.28` y el path
  cae dentro del scope declarado en `references/rules.yaml`.
- [x] `oz-v5-imports` confirmada: solo `CryptoDuelsVaultAdmin.sol` usa la ruta `-upgradeable`.
- [x] `graphql-first-limit` reclasificada a NOT_IMPL (la única coincidencia `first:` es CSS).
- [x] `no-active-duels-upgrade` (`gnosis-safe-multisig`) confirmada como OK:
  `contracts/scripts/safe/upgrade-vault-via-safe.ts:155` y
  `contracts/scripts/upgrade-vault-v10-vrf-stability.ts:160` verifican `activeDuelCount` antes
  de ejecutar.
- [x] `storage-layout-validation` (`uups-proxy-patterns`) confirmada como OK:
  `.github/workflows/contracts-tests.yml:115` ejecuta `pnpm run storage:check`.
- [x] `timelock-guard` y `signing-verification` reclasificadas a NOT_IMPL (documentación
  operativa/TODOs, no implementación).

## Salida del verificador

- Exit code 1 (1 VIOLATION severidad `error`), esperado — el fallo vive en el código del
  proyecto, no en las skills; la verificación de skills en sí terminó completa.
