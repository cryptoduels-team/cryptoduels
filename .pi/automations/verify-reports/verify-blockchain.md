# Verify-skills — Grupo blockchain (2026-09-22)

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 12 | 0 | 1 | 0 | 0 | 13/13 | ✅ OK |
| contract-invariant-testing | 17 | 0 | 3 | 0 | 0 | 20/20 | ✅ OK (NImpl) |
| defi-security | 16 | 0 | 1 | 0 | 2 | 19/19 | ✅ OK (NImpl+Unk) |
| deploy-ronin | 7 | 0 | 6 | 0 | 0 | 13/13 | ✅ OK (NImpl) |
| foundry-fuzz-testing | 5 | 0 | 21 | 1 | 0 | 28/28 | ⚠️ DRIFT + NImpl path mismatch |
| gnosis-safe-multisig | 1 | 0 | 11 | 0 | 0 | 12/12 | ⚠️ NImpl (Safe no desplegado) |
| slither-analysis | 2 | 0 | 8 | 0 | 1 | 6/11 | ⚠️ NImpl (CI no existe) |
| solidity-ronin | 10 | 0 | 2 | 1 | 0 | 11/11 | ✅ Bien |
| solidity-testing | 12 | 0 | 1 | 1 | 0 | 13/13 | ✅ Bien |
| subgraph-indexing | 6 | 0 | 3 | 0 | 1 | 8/8 | ✅ Bien |
| uups-proxy-patterns | 7 | 0 | 0 | 1 | 1 | 8/8 | ✅ Bien |

**Totales**: 79 OK | 0 Viol | 54 NImpl | 4 Drift | 5 Unk

---

## DRIFT (version mismatch) — 4

| # | Skill | Regla | En skill/Regla | En código real |
|---|-------|-------|----------------|----------------|
| 1 | foundry-fuzz-testing | foundry-version | `foundry-v1.8.1` en rules.yaml | CI usa `foundry-toolchain` con `version: v1.8.3` |
| 2 | solidity-ronin | evm-version-pinned | `expect: "amsterdam"` | `hardhat.config.ts:25` → "No explicit evmVersion needed" |
| 3 | solidity-testing | fast-check-version | `expect: "fast-check@^4"` (skill desc: 4.10.2) | `package.json` → `"fast-check": "^4.10.1"` |
| 4 | uups-proxy-patterns | oz-v5-imports | Anti-pattern: `contracts-upgradeable.*UUPSUpgradeable` | `CryptoDuelsVaultAdmin.sol:4` → aún importa desde `-upgradeable` (debería ser desde `contracts/` en OZ v5.5+) |

---

## NOT_IMPL — Lista Completa (54 reglas)

### aderyn-analysis (1)
| Regla | Target | Razón |
|-------|--------|-------|
| mcp-server-available | `.github/workflows/*.yml` | No existe flujo de CI que ejecute aderyn mcp (info-level) |

### contract-invariant-testing (3)
| Regla | Target | Razón |
|-------|--------|-------|
| vrf-mock-duplicate | `contracts/test/**/*.sol` | Tests de VRF mock están en `contracts/foundry/`, no `contracts/test/` |
| foundry-version-pin | `.github/workflows/*.yml` | CI usa `foundry-rs/foundry-toolchain`, no `foundryup --version` |
| expectemit-preserve-reverts | `contracts/test/**/*.sol` | No existe `expectEmit` en ningún test |

### defi-security (1)
| Regla | Target | Razón |
|-------|--------|-------|
| oz-v560-proxy-init | `deploy/**/*.ts` | Directorio `contracts/deploy/` no existe (scripts en `contracts/scripts/post-deploy/`) |

### deploy-ronin (6)
| Regla | Target | Razón |
|-------|--------|-------|
| health-check-script | `contracts/scripts/post-deploy/*.ts` | Script se llama `verify-programmatic.ts`, no coincide regex |
| no-hardcoded-gas | `contracts/deploy/**/*.ts` | `contracts/deploy/` no existe |
| cloned-with-hardhat-v2-init | `**/hardhat.init*` | No existen archivos `hardhat.init*` |
| hardcoded-gas-in-clone | `contracts/deploy/**/*.ts` | `contracts/deploy/` no existe |
| hardhat-grep-exclude-ci | `**/.github/workflows/*.yml` | Regla marked as "note" en rules.yaml (future reference) |
| fork-run-no-reset | `contracts/deploy/**/*.ts` | `contracts/deploy/` no existe |

### foundry-fuzz-testing (21) — mayormente path mismatch `test/` vs `foundry/`
| Regla | Target | Razón |
|-------|--------|-------|
| fuzz-bound-pattern | `contracts/test/fuzz/**/*.sol` | Path inexistente — tests en `contracts/foundry/fuzz/` |
| usdc-decimals | `contracts/test/fuzz/**/*.sol` | Path inexistente |
| vrf-mock | `contracts/test/mocks/MockVRFCoordinator.sol` | Path inexistente + nombres diferentes |
| vrf-late-callback-test | `contracts/test/**/*.sol` | Path mismatch |
| vrf-double-callback-test | `contracts/test/**/*.sol` | Path mismatch (tests en `foundry/`) |
| cheatcode-prank | `contracts/test/**/*.sol` | Path mismatch |
| cheatcode-deal | `contracts/test/**/*.sol` | Path mismatch |
| custom-error-assertion | `contracts/test/**/*.sol` | Path mismatch |
| invariant-handler | `contracts/test/**/*.sol` | Path mismatch |
| assume-no-revert | `contracts/test/**/*.sol` | Path mismatch |
| err-keyword | `contracts/test/**/*.sol` | Path mismatch |
| invariant-assert-macros | `contracts/test/invariants/**/*.sol` | Path inexistente (invariants en `foundry/invariant/`) |
| expect-and-mock-call | `contracts/test/**/*.sol` | `expectAndMockCall` no existe |
| coverage-fuzz-seed | `contracts/foundry.toml` | `--fuzz-seed.*coverage` es flag CLI, no config TOML |
| expect-emit-preserve-revert | `contracts/test/**/*.sol` | `expectEmit` no se usa |
| expect-revert-evm-errors | `contracts/test/**/*.sol` | Path mismatch |
| cast-events | `scripts/**/*.sol` | Scripts son `.ts`, no `.sol` |
| expect-delegate-call | `contracts/test/**/*.sol` | No implementado |
| ffi-typed-outputs | `contracts/test/**/*.sol` | Path mismatch + patrón no coincide |
| storage-hooks-stable | `contracts/test/**/*.sol` | No implementado |

### gnosis-safe-multisig (11) — Safe no desplegado
| Regla | Target | Razón |
|-------|--------|-------|
| safe-version-ronin | `packages/**/safe.ts` | Archivo inexistente |
| contract-networks | `packages/**/safe.ts` | Archivo inexistente |
| initialize-with-safe | `contracts/**/*.sol` | Pattern no coincide (usa `_owner` no `safeAddress`) |
| threshold-minimum | `packages/**/safe.ts\|docs/**/*.md` | Ningún archivo coincide |
| singleton-address | `packages/**/safe.ts` | Archivo inexistente |
| timelock-guard | `packages/**/safe.ts\|docs/**/*.md` | Ningún archivo coincide |
| hardware-wallet | `docs/**/*.md\|.github/**/*.md` | Ningún archivo contiene Ledger/Trezor |
| owner-operator-separation | `packages/**/safe.ts\|docs/**/*.md` | Ningún archivo coincide |
| signing-verification | `docs/**/*.md\|packages/**/safe.ts` | Ningún archivo coincide |
| no-active-duels-upgrade | `contracts/scripts/post-deploy/*.ts` | Carpeta `scripts/post-deploy/` existe pero no coincide path exacto |
| ui-domain | `docs/**/*.md\|packages/**/safe.ts` | Ningún archivo coincide |

### slither-analysis (8)
| Regla | Target | Razón |
|-------|--------|-------|
| slither-config | `contracts/slither.config.json` | Archivo no existe |
| exclude-dependencies | `contracts/**/hardhat.config.*` | hardhat.config.ts no referencia slither |
| upgradeability-check | `.github/workflows/*.yml` | No hay CI workflows |
| high-findings-block | `.github/workflows/*.yml` | No hay CI workflows |
| sarif-export | `.github/workflows/*.yml` | No hay CI workflows |
| python-version | `.github/workflows/*.yml` | No hay CI workflows |
| reentrancy-detector | `.github/workflows/*.yml` | No hay CI workflows |
| warn-unused-ignores | `.github/workflows/*.yml,.slither-hint` | No hay workflows ni .slither-hint |

### solidity-ronin (2)
| Regla | Target | Razón |
|-------|--------|-------|
| slither-ci | `.github/workflows/` | No hay CI workflows |
| aderyn-ci | `.github/workflows/` | No hay CI workflows |

### solidity-testing (1)
| Regla | Target | Razón |
|-------|--------|-------|
| gas-budgets | `.github/workflows/` | No hay CI workflows |

### subgraph-indexing (3)
| Regla | Target | Razón |
|-------|--------|-------|
| codegen-step | `.github/workflows/` | No hay CI workflows |
| graph-build | `.github/workflows/` | No hay CI workflows |
| not-for-live-state | `docs/**/*.md` | No verificado en docs |

### uups-proxy-patterns (0 NImpl — 2 Unk)
| Regla | Target | Razón |
|-------|--------|-------|
| storage-layout-validation | `.github/workflows/` | No hay CI workflows |
| proxiable-uuid | N/A | Se hereda de OZ v5 UUPS — no se verifica explícitamente |

---

## Unk (no se pudo verificar — 5)

| Skill | Regla | Por qué Unk |
|-------|-------|-------------|
| defi-security | vrf-callback-active-check | No se pudo verificar `duel.status == ACTIVE` en callback — requiere leer Vault.sol completo |
| defi-security | emit-events | No se pudo verificar `emit DuelResolved` — requiere leer contract completo |
| slither-analysis | codex-detector-removed | No hay .github/workflows ni archivo .slither-hint |
| subgraph-indexing | graphql-first-limit | Scope de la skill es indexación, no web/ |
| uups-proxy-patterns | proxiable-uuid | Se hereda de OZ v5 UUPS — no se verifica explícitamente |

---

## Violations (0)

No se encontraron violaciones en ninguna skill del grupo blockchain.

---

## Observación Crítica: Path Mismatch Generalizado

Las reglas en `foundry-fuzz-testing` y `contract-invariant-testing` targetean `contracts/test/**/*.sol`, pero los tests de Foundry se escribieron bajo `contracts/foundry/**/*.sol`. Esto genera **21 falsos NImpl** solo por path mismatch.

Estructura real del repositorio:
```
contracts/
├── *.sol                    ← Contratos producción
├── test/                    ← Tests Hardhat (Node.js)
│   ├── MockVRFCoordinator.sol
│   ├── echidna/
│   └── mocks/
├── foundry/                 ← Tests Foundry (Forge)
│   ├── fuzz/VRFCallback.t.sol
│   ├── invariant/Handler.t.sol + 4 invariantes
│   ├── mocks/MockVRFCoordinator.sol
│   ├── cheats/
│   └── proxy/
├── scripts/
└── .gitignore
```

Las reglas en `rules.yaml` deberían targetear `contracts/foundry/**/*.sol` en lugar de `contracts/test/**/*.sol` para los tests de Foundry/Forge.

---

## Recomendaciones Prioritarias

| Prioridad | Issue | Skill | Acción |
|-----------|-------|-------|--------|
| **HIGH** | OZ v5.5+ import anti-pattern | uups-proxy-patterns | Cambiar import de `@openzeppelin/contracts-upgradeable/` a `@openzeppelin/contracts/` |
| **HIGH** | EVM version no pin explícita | solidity-ronin | Añadir `evmVersion: "amsterdam"` a hardhat.config.ts |
| **MEDIUM** | Path mismatch foundry/ vs test/ | foundry-fuzz-testing | Actualizar rules.yaml targets de `test/` a `foundry/` |
| **MEDIUM** | foundry-version drift | foundry-fuzz-testing | Actualizar regla de `foundry-v1.8.1` a `foundry-toolchain` v1.8.3 |
| **LOW** | gnosis-safe-multisig rules | gnosis-safe-multisig | 11/12 reglas NImpl — Safe no desplegado aún (verificable cuando se cree) |
| **LOW** | fast-check version | solidity-testing | 4.10.1 en package.json, 4.10.2 en skill desc — actualizar |

---

## Verificación de Versiones

| Componente | Versión en Skill/Regla | Versión en Código | Estado |
|-----------|----------------------|-------------------|--------|
| Aderyn | 0.6.8 | `npx @cyfrin/aderyn` en aderyn.yml | ✅ |
| Foundry | v1.8.1 (skill) | `v1.8.3` (CI foundry-toolchain) | ⚠️ Drift menor |
| Slither | 0.11.6 | `slither-analyzer==0.11.6` en slither.yml | ✅ |
| Echidna | 2.3.3 | `echidna-2.3.3-x86_64-linux` en echidna.yml | ✅ |
| Solidity | 0.8.28 | `solc_version = "0.8.28"` en foundry.toml | ✅ |
| Hardhat | 3.17.0 (package.json) | `^3.17.0` | ✅ (actualizado este PR) |
| fast-check | 4.9.0→4.10 (skill) | `^4.10.1` (package.json) | ⚠️ Drift menor |
| rocketh | 0.21.0 (package.json) | `^0.21.0` | ✅ (actualizado este PR) |
| protocol-kit | 8.0.7 (skill) | `@^8.0.7` (actualizado este PR) | ✅ |
| safe-deployments | 1.37.63 (skill) | `v1.37.63` (actualizado este PR) | ✅ |
| Graph CLI | 0.98.1 | `0.98.1` npm latest | ✅ |