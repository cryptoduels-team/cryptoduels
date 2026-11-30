# Test Organization, Naming & CI

> Verificado: 2026-11-17 contra el árbol real y `.github/workflows/contracts-tests.yml`.

## File Structure

```
contracts/
├── contracts/                    — fuentes
│   ├── CryptoDuelsVault.sol      — entrypoint (hereda Admin/Intents/Skill)
│   ├── CryptoDuelsVaultAdmin.sol — storage, roles, setTier, constantes
│   ├── GameResolver.sol
│   └── test/                     — mocks Solidity: MockERC20, MockVRFCoordinator,
│                                    ReentrancyAttacker, CryptoDuelsVaultV2Mock, …
├── test/                         — Hardhat 3 + node:test + viem
│   ├── CryptoDuelsVault.test.ts  — core: deposit, withdraw, createDuel, resolve, cancel
│   ├── GameResolver.test.ts      — lógica de juego con seeds conocidos
│   ├── vrf-fulfillment.test.ts   — callback, fee exacto, reverts
│   ├── fee-dust-rounding.test.ts — redondeo (pot * feeBps) / 10_000
│   ├── duel-*.test.ts            — join, intents, expiration
│   ├── security/ · invariants/ · integration/ · post-deploy/ · scripts/
│   └── helpers/                  — fixtures.ts, constants.ts, assertions.ts, duels.ts,
│                                    assignment.ts, types-shim.ts
├── foundry/                      — forge test (invariant/, fuzz/, vrf/, proxy/, cheats/, mocks/)
├── hardhat.config.ts
├── foundry.toml
└── package.json
```

## Naming Conventions

### Archivos

| Patrón | Ejemplo | Contenido |
|--------|---------|-----------|
| `Contract.test.ts` | `CryptoDuelsVault.test.ts` | Core functionality |
| `dominio.test.ts` | `fee-dust-rounding.test.ts` | Un dominio por archivo |
| `security/*.test.ts` | `reentrancy.test.ts` | Un vector por archivo |
| `invariants/*.property.test.ts` | `vault.property.test.ts` | fast-check |
| `*.t.sol` | `foundry/invariant/AccountingInvariant.t.sol` | Foundry |

### describe/it Blocks

Ids en inglés, aserciones con `node:assert/strict`. El nombre del test dice el comportamiento, no la
implementación (`deposit credits balance`, no `deposit calls _updateBalance`). Cuando el archivo tenga un
checklist numerado, el id va en el nombre (`V.20 — fee = (2 * amount * feeBps) / 10000`).

## Constants File

```typescript
// test/helpers/constants.ts — forma real
import { keccak256, parseUnits, toBytes } from 'viem';

export const DEFAULT_ADMIN_ROLE = '0x0000…0000' as const; // 32 bytes en cero
export const OPERATOR_ROLE = keccak256(toBytes('OPERATOR_ROLE'));

export const TIER_1 = { id: 1 as const, amount: parseUnits('5', 6), feeBps: 400, active: true };
export const TIER_2 = { id: 2 as const, amount: parseUnits('25', 6), feeBps: 300, active: true };
export const TIER_3 = { id: 3 as const, amount: parseUnits('100', 6), feeBps: 200, active: true };

export const DuelStatus = { NONE: 0, ACTIVE: 1, RESOLVED: 2, CANCELLED: 3, EXPIRED: 4 } as const;
export const GameType = { CoinFlip: 0, Dice: 1, HigherLower: 2, RockPaperScissors: 5 } as const;

// Índices del struct Duel — nunca números mágicos en un test
export const DUEL_FIELD = {
  player1: 0, player2: 1, amount: 2, gameType: 3, tier: 4, status: 5, createdBlock: 6, /* … */
};
```

Reglas: importes como **bigint en unidades mínimas** (`parseUnits('5', 6)`), nunca floats; `feeBps` como
entero en base 10 000 con techo **1000** (`MAX_FEE_BPS`); el struct `Duel` se indexa por nombre vía
`DUEL_FIELD` (`duel[6]` está prohibido por `rules.yaml`). `DUEL_FIELD` es espejo del struct on-chain: si
se añade un campo, `test/helpers/duel-field.sentinel.test.ts` falla y hay que actualizar ambos.

## Coverage

El comando real es `pnpm --filter contracts test:coverage`
(`forge coverage --report lcov --ir-minimum`). **No** existe `hardhat test --coverage` en este repo: la
config de Hardhat no instrumenta y la suite TS corre sin coverage.

`--ir-minimum` es obligatorio: sin él la instrumentación no compila el vault. El build de coverage usa
optimización mínima, así que los números se leen como tendencia y no como medida byte a byte de lo que se
despliega.

### Coverage Targets (objetivo, no gate)

| Contrato | Target | Estado |
|----------|--------|--------|
| `CryptoDuelsVault` | líneas ≥ 95 % | objetivo comentado en `foundry.toml`; **sin gate en CI** |
| `GameResolver` | ramas ≥ 90 % | idem |
| Mocks | no medir | fuera de `src` |

Automatizar el umbral es deuda declarada: forge 1.8.3 no tiene `--fail-under` y ningún workflow lee el
LCOV.

## CI Configuration

Un solo workflow de contratos: `.github/workflows/contracts-tests.yml`. Pasos, en orden:

| Step | Comando real |
|---|---|
| Install | `pnpm install --frozen-lockfile` (corepack; versión pinneada en `packageManager`) |
| Gate del canal de exit codes | `node -e "process.exit(7)"` y `pnpm exec node -e "process.exit(7)"` deben propagar 7 |
| Install Foundry | `foundry-rs/foundry-toolchain` con `version: v1.8.3` |
| Contract tests | `pnpm exec turbo run test --filter=./contracts` (turbo construye `packages/shared` antes) |
| ABI parity | `pnpm run check:abi-parity` |
| Storage layout | `pnpm run storage:check` (en `contracts/`) |
| Invariant tests | `forge test` (en `contracts/`) |
| Type-check | `pnpm exec turbo run type-check --filter=./contracts` |

Triggers: `schedule` (cada 4 días) y `workflow_dispatch`. Este workflow **no** corre en `pull_request`;
los gates por PR son otros workflows de la raíz.

Lecciones ya pagadas (no repetirlas):

- **Invocar turbo, no el script del workspace**: sin el build previo de `packages/shared` los tests
  fallan con `ERR_MODULE_NOT_FOUND` en un checkout limpio.
- **Exit code shim de pnpm en Windows**: puede devolver 0 cuando el comando falla; de ahí el step de
  control con código 7 (runbook `docs/runbooks/ci-exit-code-channel.md`).
- **No hay coverage ni gas report en CI**: los scripts existen (`test:coverage`, `test:gas`) pero ningún
  workflow los invoca.

### Separación CI: Tests vs Security

| Workflow | Contenido |
|---|---|
| `contracts-tests.yml` | install, hardhat test, ABI parity, storage:check, forge test, type-check |
| `slither.yml` / `security-audit.yml` | análisis estático (aderyn.yml retirado 2026-11-30 con el tool) |
| `bdd-mutation.yml` | mutación de la suite BDD, no de contratos |

> La mutación de Vault/GameResolver es **Gambit** local (`pnpm --filter contracts mutation:vault`), no un
> workflow. **Security CI**: `defi-security` — no duplicar aquí.

## Test Execution Order

El runner ejecuta los archivos en orden, pero **nunca** depender del orden entre `it()`: cada test se
construye su propio fixture (cada `it` llama a `deployFixture` / `withDepositsFixture`).

```bash
pnpm --filter contracts test                      # hardhat test (node:test + viem)
pnpm --filter contracts exec hardhat test test/GameResolver.test.ts
pnpm --filter contracts exec hardhat test --grep "fee"
cd contracts && forge test                        # suite Foundry completa
cd contracts && forge test --match-contract AccountingInvariant -vvv
```
