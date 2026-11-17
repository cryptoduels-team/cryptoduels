# Verify-skills — Grupo blockchain (2026-11-17)

Run: `update-skills --deep --group blockchain`. PR: #1717.
Skills verificadas: `gnosis-safe-multisig`, `solidity-ronin`, `subgraph-indexing`, `uups-proxy-patterns`.

## Gates ejecutados (salida real)

- [x] `pnpm validate:skills` → `skills: 128 | rules.yaml files: 115 | rules: 1646 | dead targets (typos): 0 | empty targets (not implemented): 0` · `OK — skills layer is consistent.` (exit 0)
- [x] `pnpm test:skills` → `tests 93 | pass 93 | fail 0` (exit 0)
- [x] `pnpm lint` → `Checked 1803 files in 2s. No fixes applied.` (exit 0)
- [x] `pnpm check:rules` → `OK — every retargeted rule matches its target.` (exit 0)
- [x] `pnpm check:rules:gate` → `evaluated 903 | changed 0 | stale-changed 0 | stale-total 152 | unresolved 0` (exit 0)
- [x] `pnpm --filter contracts run type-check` → clean (exit 0)
- [x] `node scripts/check-alert-contract.mjs` → `OK — 5 monitors, every queried action is emitted (772 known actions)` (exit 0)
- [x] `node scripts/check-trajectory.mjs --diff <range> --enforce` → exit 0
- [x] Pre-push `Affected-tests gate` → `PASS (77.6s)` en el push que creó la rama del PR

## Estado por skill

Cobertura y estado derivados de los gates mecánicos (`validate:skills`, `check:rules`, `check:rules:gate`) más la revisión de reglas del run.

| Skill | Estado | Reglas | Observaciones |
|-------|--------|--------|---------------|
| gnosis-safe-multisig | OK | 12/12 sin hallazgos mecánicos | Sin VIOLATION ni regla stale. `RONIN_CONTRACT_NETWORKS` confirmado en `packages/shared/src/constants/safe.ts`; `safeVersion: '1.3.0'` es el contrato de uso en Ronin. |
| solidity-ronin | OK (1 STALE preexistente) | 17 evaluables | `solidity-ronin/nonce-mgmt` (`expect: getFeeData` sobre `contracts/**/*.sol`) reporta `no-match`: **preexistente y por diseño** (la gestión de fee vive en el worker/operator, no en contratos). No introducida en este run. |
| subgraph-indexing | OK | 14 evaluables | `subgraph/subgraph.yaml` coincide con `subgraph/abis/CryptoDuelsVault.json` y con la declaración de `DuelResolved` en `contracts/contracts/CryptoDuelsVaultSkill.sol:47`. Ver "Falso positivo descartado". |
| uups-proxy-patterns | OK | 12/12 sin hallazgos mecánicos | Sin cambios en este run (`Al día`, 100/100). |

Ninguna VIOLATION con `severity: error` en el grupo. `check:rules:gate` reporta `stale-changed 0`: ninguna regla retargeteada en este run quedó sin match.

## NOT_IMPL (preexistentes, por diseño)

- [x] `solidity-ronin/nonce-mgmt` — marcada N/A: la gestión de fee/nonce vive en `apps/worker`, no en `contracts/`.
- [x] `subgraph-indexing/graphql-first-limit` — pre-implementación: todavía no hay consumidor GraphQL en producción (`apps/web` no consulta el subgraph).

## Falso positivo descartado

- [x] **`subgraph-indexing/abi-match` (reportado como VIOLATION `severity: error`, descartado).** La afirmación era que `subgraph/subgraph.yaml:26` declaraba `seed` como `indexed`. Comprobado contra el ABI real:
  - `subgraph/subgraph.yaml:26` → `DuelResolved(indexed uint256,indexed address,uint256,uint8,uint256,uint256)`
  - `subgraph/abis/CryptoDuelsVault.json` → `duelId` indexed, `winner` indexed, `seed`/`gameType`/`prize`/`fee` **no** indexed
  - `contracts/contracts/CryptoDuelsVaultSkill.sol:47` → `event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)`

  Las tres fuentes coinciden: no hay mismatch. El verificador leyó la posición del `indexed` de forma incorrecta. Sin acción.

## Defectos de infraestructura observados (no causados por este run)

- [ ] **Pre-push en worktrees vinculados: `GIT_DIR` se filtra a los procesos hijos.** Git exporta `GIT_DIR` absoluto al hook; dentro de él, `git grep` muere con `fatal: this operation must be run in a work tree`, así que `scripts/check-alert-contract.mjs` reporta 10 falsos problemas (no encuentra las 772 acciones del worker), y el test `expectedAbsent: a gitignored artifact is not an offence, it cannot be committed` de `scripts/skills/validate-skills.test.mjs` falla porque su `git init` en un directorio temporal hereda ese `GIT_DIR`. Ambos pasan en ejecución directa desde la raíz del worktree. Arreglo sugerido: que `pre-push.sh` haga `unset GIT_DIR GIT_WORK_TREE` antes de invocar gates que usen git en subprocesos, o que esos gates resuelvan su raíz con `git rev-parse --show-toplevel` en lugar de `process.cwd()`.
- [ ] **`scripts/hooks/gate-ledger-lib.sh:28`** escribe en `${GIT_DIR:-.git}/gate-ledger.tsv`; en un worktree vinculado `.git` es un archivo, así que el ledger no se escribe (`Not a directory`). El gate no falla por eso, pero el registro se pierde.
- [ ] **`apps/web/src/wallet/deposit/DepositPage.test.tsx`** falló una vez con `Hook timed out in 30000ms` en `beforeAll` (import dinámico, 48 workers) y pasó en el reintento. Flakiness por entorno de carga, no regresión.

## Cómo se leyó este reporte

Los estados vienen de gates mecánicos con exit code observado, no de juicio del modelo. Los dos ejes que el gate mecánico no cubre —concepto/método vigente y evidencia primaria— se revisaron en el run de research y quedan documentados en las propias skills con sus URLs.
