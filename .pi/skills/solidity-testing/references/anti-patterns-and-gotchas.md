# Anti-patrones y gotchas de testing Solidity

> Extraído de [`security-checklist-test-cases.md`](security-checklist-test-cases.md) — mismo alcance, documento propio para no superar el presupuesto de tokens por archivo.

## Anti-Patterns

| Anti-Pattern | Correcto |
|-------------|----------|
| `beforeEach` con deploy | fixture `async` por test (`deployFixture()`) |
| `loadFixture` (no existe en este repo) | `withDepositsFixture()` / `withActiveDuelFixture()` |
| Tests que dependen del orden | Cada test auto-contenido via fixture |
| Hardcodear addresses | `viem.getWalletClients()` (o `owner`/`operator` del fixture) |
| `.to.be.reverted` genérico | `assert.rejects(tx, e => e.message.includes('ErrorName'))` |
| Test sin assertions | Aserción explícita de estado o evento |
| Ignorar gas | `forge test --gas-report` en local; sin baseline en CI |
| Deploy en mainnet sin test Saigon | Test → Saigon deploy → mainnet |
| Require strings en contratos | Custom errors (ahorra gas) |
| Test solo happy path | Incluir edge cases, reverts, boundary values |
| Magic indices a structs (`duel[6]`, `duel[7]`) | Constante exportada en `helpers/constants.ts` |
| Helpers de assertion duplicados | Si se repite en 2+ files, extraer a `helpers/assertions.ts` |
| `message.includes(errorName)` para custom errors | Usar `err.cause.data.errorName` (viem) o regex `\bErrorName\b` — ver `matchesCustomError` en `resolver.property.test.ts` |
| `fc.integer` con `numRuns` < dominio | Para dominios <100 valores, usar `for` literal — fast-check NO garantiza unicidad. Ver `runExhaustiveTiebreakerTest` |
| Property tests fixture-per-run en contratos `pure` | Deploy ONCE en `before()`, subir `numRuns` 100-1000×. Heurística: ¿tiene state mutable? Sí → fixture-per-run. No → deploy-once |

## Reference Map

| Referencia | Contenido |
|------------|-----------|
| [references/hardhat-helpers.md](references/hardhat-helpers.md) | `testClient` de viem: mine, evm_increaseTime, setBalance, impersonate |
| [references/upgrade-testing.md](references/upgrade-testing.md) | UUPS con `upgradeToAndCall`, `storage:check`, `reinitializer(N)` |
| [references/test-organization.md](references/test-organization.md) | File structure, CI config, coverage |
| [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) | HH3 Solidity tests, fuzz config |
| [references/runner-stack.md](references/runner-stack.md) | node:test vs Mocha, init, ESM config |
| [references/hardhat-changelog.md](references/hardhat-changelog.md) | Changelog HH 3.9→3.22 |
| `solidity-ronin/references/testing-patterns.md` | Fixture completo, MockVRF |
| `contract-invariant-testing` / `foundry-fuzz-testing` | Invariantes, Medusa/Echidna, cheatcodes |
| `defi-security/SKILL.md` | Slither, análisis estático, CI de seguridad |

## Gotchas — Errores Comunes en Testing

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | `hardhat_mine` sin ajustar timestamp | Block sube pero timestamp no | `testClient.mine({ blocks })` + `evm_increaseTime` + `mine()` |
| 2 | `beforeEach` con deploy | Estado compartido entre tests | Cada `it` llama a su fixture |
| 3 | Solo happy path de VRF callback | Late/doble callback no cubiertos | Test callback con duel cancelado/resuelto |
| 4 | Hardcodear gas prices | Ronin EIP-1559 cambia basefee | Assertions sobre lógica, no gas exacto |
| 5 | No testear overflow en fee calc con tiers altos | `feeBps × amount` puede overflow | Fuzz con tier amounts cercanos a `uint256` max |
| 6 | `--snapshot-check` en HH ≥3.9.1 | READ-ONLY: no actualiza snapshots | CI: `--snapshot --write` en push main + `--snapshot-check` en PR |
| 7 | `@openzeppelin/hardhat-upgrades` 4.0.x arrastra ethers | Este repo **no lo instala** | Upgrade tests con viem `upgradeToAndCall` + `storage:check` |
| 9 | HH 3.10.0+ EIP-712 stricter name | Nombres ambiguos fallan | Verificar name match exacto |
| 10 | `--grep-exclude` desde HH 3.12.0 | HH < 3.12 no reconoce el flag | Actualizar a HH 3.12+ |
| 11 | Stack traces vacíos en `-vvv` (HH < 3.12) | Debug sin info útil | Actualizar a HH 3.12+ ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)) |
| 17 | Foundry v1.7.x+: fuzz seed random | CI no reproducible | `seed` en `foundry.toml` ([PR #13309](https://github.com/foundry-rs/foundry/pull/13309)) |
| 18 | Fijar `evm_version` por encima de la cadena (p. ej. `osaka`) | Bytecode que puede fallar en runtime; solc lo rechaza | Usar `evm_version = "prague"` — ADR-0028 y `foundry.toml` real |
| 19 | Foundry v1.7.x: `copyStorage` warnings | Warnings en compile | Reemplazar con `store`/`sstore` por slot ([PR #13882](https://github.com/foundry-rs/foundry/pull/13882)) |
| 20 | OZ 5.7.0: proxy sin `initialize()` | State no inicializado | Agregar `initialize()` en fixture ([PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906), [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)) |
| 21 | Foundry v1.8.0: `--isolate` DEFAULT | Gas snapshots más altos | Actualizar baselines o `--no-isolate` ([PR #15226](https://github.com/foundry-rs/foundry/pull/15226)) |
| 22 | Foundry v1.8.0: `forge lint` todas severidades | Output ruidoso | `[lint] severity = ["high", "medium", "low"]` ([PR #15331](https://github.com/foundry-rs/foundry/pull/15331)) |
| 23 | Foundry v1.8.0: `forge generate` REMOVIDO | Scripts CI fallan | Migrar a `forge fuzz` ([PR #16242](https://github.com/foundry-rs/foundry/pull/16242)) |

