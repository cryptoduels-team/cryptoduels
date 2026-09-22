# solidity-testing — material de referencia

## Security Checklist → Test Cases

Mapeo de `docs/product/SECURITY.md` a test patterns:

| Security Item | Test Pattern | Archivo |
|---------------|-------------|---------|
| Reentrancy en withdraw | Mock attacker contract + verify revert | `security.test.ts` |
| Access control por función | Cada admin fn: llamar sin rol → revert | `security.test.ts` |
| VRF callback auth | Llamar `rawFulfillRandomSeed` desde non-coordinator → revert | `security.test.ts` |
| Late VRF callback | Cancel duel → simulate callback → verify no-op | `security.test.ts` |
| Doble cancelación | Cancel 2x → segunda reverts | `security.test.ts` |
| Pause scope | Pausar → verify `withdraw`/`cancelDuel` funcionan | `security.test.ts` |
| Fee precision | Calcular fee con BigInt → comparar con on-chain | `fees.test.ts` |
| Invariante contable | `checkInvariant()` tras cada operación | `helpers/assertions.ts` |
| Double deposit race | Deposit + withdraw concurrent → balances correctos | `security.test.ts` |
| `inDuel` guard | Player en duel activo → segundo `createDuel` reverts | `security.test.ts` |
| Zero amount | `deposit(0)`, `withdraw(0)` → revert | `security.test.ts` |
| Max uint overflow | Fee calc con `type(uint256).max` → no overflow | `fees.test.ts` |
| `_disableInitializers` | Re-llamar `initialize()` → revert | `upgrade.test.ts` |

> **Checklist completo**: `docs/product/SECURITY.md` (17 items). **Echidna invariants**: ver `defi-security`.

### Invariant Helper (viem + node:assert)

```typescript
// helpers/assertions.ts — patrón HH3 real
import assert from 'node:assert/strict';
import type { Address } from 'viem';

export async function checkInvariant(
  vault: any,   // viem contract instance
  usdc: any,
  players: Address[],
  activeDuelIds: bigint[]
) {
  const contractBalance = await usdc.read.balanceOf([vault.address]);
  let sumBalances = 0n;
  for (const p of players) sumBalances += await vault.read.balances([p]);
  let sumEscrows = 0n;
  for (const id of activeDuelIds) {
    const duel = await vault.read.duels([id]);
    if (duel.status === 1n) sumEscrows += duel.amount * 2n;
  }
  assert.equal(contractBalance, sumBalances + sumEscrows,
    'INVARIANT: sum(balances) + sum(escrows) != USDC balance');
}
```

## Coverage & Gas Reporting

### Coverage

```bash
npx hardhat test --coverage          # HH3 built-in (Solidity + TS tests)
npx hardhat coverage                  # HH2 plugin solidity-coverage (DEPRECATED HH3)
```

**HH3**: `coverage/html/index.html` + `coverage/lcov.info`. Fija `allowUnlimitedContractSize: true` auto. **Target**: > 95% Vault, > 90% Resolver. Caveat: instrumentación cambia gas — ejecutar suite normal por separado. HH2→HH3: eliminar `require("solidity-coverage")` y usar `--coverage` (plugin standalone v0.8.x no soporta HH3).

### Gas Reporting

**HH3 built-in** (reemplaza `hardhat-gas-reporter` para proyectos HH3):

```bash
npx hardhat test --gas-stats                    # tabla min/avg/median/max por función
npx hardhat test --gas-stats-json gas.json      # JSON para CI budgets
npx hardhat test --snapshot                     # escribe snapshots por función
npx hardhat test --snapshot-check               # ⚠️ READ-ONLY en HH ≥3.9.1 — no actualiza snapshots
```

> **HH 3.9.1 Breaking** (`--snapshot-check` → READ-ONLY): `--snapshot-check` ahora NUNCA actualiza snapshots; solo detecta drift. CI debe correr `--snapshot --write` en push a main, y `--snapshot-check --write` NO existe. Para CI blocking: `--snapshot-check` solo (read-only → falla en drift). [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
> **HH2 legacy** (`hardhat-gas-reporter` v2.3+): usa `etherscan` key (reemplaza `L1Etherscan`/`L2Etherscan` deprecated). **NO instalar en proyectos HH3** — usar built-in.

### Gas Budgets

| Operación | Budget | Notas |
|-----------|--------|-------|
| `deposit` | < 80,000 | Simple transfer + storage write |
| `withdraw` | < 100,000 | Transfer + storage update |
| `createDuel` | < 200,000 | Escrow + VRF request |
| VRF callback | < 300,000 | Resolve + fee split + transfers |
| `cancelDuel` | < 150,000 | Refund 2 players |

Monitorear en CI con `--snapshot-check` — regression de gas = fallo de pipeline.

## CI Integration para Tests

GitHub Actions: compile → test → coverage → gas report. Workflow: [references/test-organization.md](references/test-organization.md). Seguridad (Slither, Echidna): `defi-security/SKILL.md`.

## Hardhat 3: Solidity Tests & Fuzz Nativo

HH3 soporta `.t.sol` tests (Foundry-compatible) y fuzz nativo con `testFuzz_` prefix. Ejecución: `npx hardhat test solidity`. Config: `fuzz.runs`, `fuzz.seed`, `fuzz.dictionaryWeight` en `hardhat.config.ts` bajo `test.solidity`.

### HH 3.10.0+: New Fuzz/Test Config

- **`memoryLimit`**: gas limit per Solidity file compilation. Config: por compiler instance. Previne OOM con mocks extensas.
- **`fuzz.timeout`**: timeout para fuzz/invariant tests (ms). Config: `solidity.fuzz.defaultRunSettings.timeout`. Para invariant tests críticos en CI, overrider para evitar timeouts aleatorios.

  ```ts
  // hardhat.config.ts — HH3.10.0+
  solidity: { compilers: [{ version: '0.8.28' }], fuzz: { defaultRunSettings: { timeout: 3_600_000 } } }
  ```

  > [Source](https://github.com/NomicFoundation/hardhat/pull/8411)

> Deep dive: [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) — Solidity test structure, fuzz test examples (CoinFlip, Dice, HigherLower), fuzzer config.
> **Property-based testing avanzado** (Echidna invariants, Foundry `vm.assume`/`bound`): ver `defi-security/SKILL.md`.

### Foundry v1.7.x — Nuevas Features para Testing CryptoDuels

| Feature | Config/Flag | Relevancia | Source |
|---------|-------------|------------|--------|
| **Isolate default** (v1.8.0) | `--no-isolate` para desactivar | Cada call aislado — más correcto pero gas snapshots diferentes | [PR #15226](https://github.com/foundry-rs/foundry/pull/15226) |
| **Symbolic testing** (v1.8.0) | `forge test --symbolic` | Validación exhaustiva de `GameResolver.resolve()` sin fuzz | [PR #14796](https://github.com/foundry-rs/foundry/pull/14796) |
| **Mutation testing** (v1.8.0) | `forge test --mutate` | Quick feedback antes de full Stryker run | [PR #13091](https://github.com/foundry-rs/foundry/pull/13091) |
| **Brutalize** (v1.8.0) | `forge test --brutalize` | Detecta code que depende de estado EVM no garantizado | [PR #13342](https://github.com/foundry-rs/foundry/pull/13342) |
| **Forge fuzz CLI** (v1.8.0) | `forge fuzz run/replay/inspect/minimize` | Persist y minimización de fuzz cases para debug | [PR #14522](https://github.com/foundry-rs/foundry/pull/14522) |
| **Improved fuzzer** (v1.8.0) | automático | ~18-19% más rápido, corpus seeding, constant folding | [PR #15220](https://github.com/foundry-rs/foundry/pull/15220) |
| **Stateless parallel fuzz** | `workers = "auto"` (fuzz/invariant) | Stateless tests en worker threads — 3.6x más rápido invariant tests | [PR #12713](https://github.com/foundry-rs/foundry/pull/12713) |
| **check_interval** | `[invariant] check_interval = N` | Check cada N llamadas en vez de cada una — 3.6x menos runs | [PR #13133](https://github.com/foundry-rs/foundry/pull/13133) |
| **Optimization mode** | `invariant_*` retorna `int256` | Worst-case values auto-found para priorizar por severidad | [PR #13196](https://github.com/foundry-rs/foundry/pull/13196) |
| **Time-based fuzz** | `[invariant] max_time_delay` / `max_block_delay` | Descubre vulnerabilidades temporales (timeout VRF, cancel delay) | [PR #12616](https://github.com/foundry-rs/foundry/pull/12616) |
| **Reentrancy detection** | call_override invariants | ETH reentrancy detectado mejorado con call_override | [PR #13127](https://github.com/foundry-rs/foundry/pull/13127) |
| **Forge-lint rules** | `forge lint` / `forge lint --fix` | v1.8.0: incluye todas las severidades por defecto; restaurar con `[lint] severity` | [PR #14428](https://github.com/foundry-rs/foundry/pull/14428), [#15331](https://github.com/foundry-rs/foundry/pull/15331) |

CryptoDuels: `check_interval = 50` y `workers = "auto"` reducen tiempo de CI en 3.6x sin perder cobertura.
Time-based fuzz: `max_time_delay = 86400`, `max_block_delay = 7200` — útil para timeouts de duelos, cooldowns, cancel delays.

## OpenZeppelin Contracts 5.7.0 — Breaking Changes para Testing

> Verificado: 2026-08-11 — OZ 5.7.0 es latest (released 2026-07+). CryptoDuels usa OZ 5.6.1 → verificar compatibilidad.

### Breaking: Proxy initialization during construction

`ERC1967Proxy` / `TransparentUpgradeableProxy` ahora **mandan** initialization durante construcción. Antes permitía construct sin initialize → contracts sin init pasaban compile silently.

```typescript
// OZ 5.7.0: proxy constructor calls _disableInitializers if no initialize
await expect(
  upgrades.deployProxy(V2, [], { kind: "uups" })
).to.be.revertedWith("Initializable: contract is not initializing");
```

> [PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906) — Proxy mandan initialization during construction.

### Breaking: EIP712storage fallback name/version removed

Antes se usaba fallback name/version si cabían en ShortString (≤31 bytes). Ahora **ambos deben caber** o el deploy falla.

```typescript
// Verificar que EIP712 name ≤31 chars
const name = await vault.read.name();
assert.ok(name.length <= 31, `EIP712 name too long: ${name.length} chars`);
```

> [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631) — EIP712storage fallback name/version both must fit in ShortString.

### New Utilities relevantes para Testing

| Utility | Propósito | Uso en CryptoDuels |
|---------|-----------|-------------------|
| `RateLimiter` | Token bucket con refill period | Test fee rate limits, deposit cooldowns |
| `SimulateCall` | Simular llamadas on-chain sin revert | Pre-validate calls before gas estimation |
| `Create3` | Deterministic deployment | Test create2/c3 addresses en fixtures |
| `ERC1967Clones` | Clones con initialization | Test upgradeable patterns without proxy |
| `BlockHeader` | Access block header fields | Test block hash/time functions |
| `SafeERC20.tryGetDecimals` | Safe decimals check | Verificar USDC decimals en tests |

## Echidna v2.3.x — Testing Invariant

> Verificado: 2026-08-11 — Echidna v2.3.3. Breaking: etheno/gas estimation/symExec removidos (v2.3.0).

| Feature (v2.3.x) | Descripción | Relevancia CryptoDuels |
|---------|-------------|------------|
| Etheno/gas/symExec removidos | Fuzzing clásico solamente | Suficiente para CryptoDuels invariants |
| Foundry reproducers | Genera Foundry test para reproducir failures | Debug vault invariants → test reprodicible |
| RPC retries | Exponential backoff errores transient | On-chain fuzzing estable con SAigon |
| console.log support | Calls al `console` decodificados | Debugging con logs |
| Dynamic args | Bytes/string/arrays no skipped | Inputs dinámicos incluidos |

```yaml
# echidna.yaml — CryptoDuels Vault invariants
contract: CryptoDuelsVaultEchidnaTest
test_limit: 100000
timeout: 3600
rpc: { retry: 3, backoff: 2 }
```

> [PR #1550](https://github.com/crytic/echidna/pull/1550) / [PR #1575](https://github.com/crytic/echidna/pull/1575)

## Foundry v1.8.x — Features Nuevas para CryptoDuels

> Verificado: 2026-09-22 — Foundry v1.8.3 (latest estable). v1.8.3: Glamsterdam support, nested broadcast nonce fix, dynamic test linking fix, `forge reinit`. v1.8.0: isolate default, symbolic testing, mutation testing, brutalize, forge fuzz CLI, improved fuzzer. ⚠️ v1.8.2 was skipped (RUSTSEC-2026-0285 rustls).

### Breaking Changes Foundry v1.0.0 (referencia)

- **`testFail*` REMOVIDO**: Migrar a `vm.expectRevert`. **Solc optimizer disabled by default**. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)

### Migration Cheat Sheet: testFail* → vm.expectRevert

```solidity
// ANTES (Foundry < 1.0 — YA NO FUNCIONA):
function testFailRevert() public { vault.withdraw(0); }

// DESPUÉS (Foundry ≥ 1.0):
function test_revert_on_zero_withdraw() public {
    vm.expectRevert(vault.ZeroAmount.selector);
    vault.withdraw(0);
}
```
| Feature | PR | Relevancia |
|---------|----|------------|
| `preserve revert data when tracing` | [#15838](https://github.com/foundry-rs/foundry/pull/15838) | Debugging de reverts con revert data preservada en trace output |
| `minimize broken invariant corpus` | [#15854](https://github.com/foundry-rs/foundry/pull/15854) | Reduce corpus de invariant tests rotos — más rápido en CI |

## fast-check 4.x: Highlights para CryptoDuels

Proyecto usa **4.10.2** (latest). Changelog: [4.10.x](https://github.com/dubzzz/fast-check/blob/main/docs/CHANGELOG.md). 4.9 features still valid (see below).

| Versión | Feature | Relevancia |
|---------|---------|------------|
| 4.9 (ene 2026) | `integers()`, `oneof` con probabilidades ponderadas, `array` con `maxLength`/`uniqueValues` | Fuzzing de ranges y combos de inputs para boundary value analysis |
| 4.7 (abril 2026) | `stringMatching` con Unicode property escapes (`\p{Emoji}`, `\p{ASCII}`) | Tests de input validation en GameResolver |
| 4.7 | `fc.json()` reversible/shrinkable — acepta JSON externo y lo shrinkea | Replay de payloads de producción en tests |
| 4.0 (mar 2025) | Breaking: APIs streamlinizadas, polyfills eliminados, mejor TypeScript | [Guía migración 3.x→4.x](https://fast-check.dev/docs/migration-guide/from-3.x-to-4.x/) |

**Patrón node:test + fast-check usado en el proyecto:**

```typescript
// Para contratos pure: deploy ONCE en before(), correr N runs
describe('GameResolver properties', () => {
  let resolver: /* viem contract */;
  before(async () => { resolver = await viem.deployContract('GameResolver', []); });

  it('INV-Domain: winner ∈ {1, 2}', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.bigInt({ min: 0n, max: 2n ** 256n - 1n }),
        fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 6 }),
        async (seed, score1, score2) => {
          const result = await resolver.read.resolve([seed, score1, score2, 0]);
          return result === 1n || result === 2n;
        }
      ),
      { numRuns: 1000 } // alto: pure function, ~5-15ms por call
    );
  });
});
```

## Slither 0.11.x — Notas de Version

- **0.11.6**: Soporte Solc 0.8.35 `ERC7201` comptime builtin. [Source](https://github.com/crytic/slither/pull/3015)
- **0.11.x**: UUPS proxy + OZ v5 genera false positives — verificar con `--exclude-contract-name` si aplica.

## Anti-Patterns

| Anti-Pattern | Correcto |
|-------------|----------|
| `beforeEach` con deploy | `loadFixture(deployFixture)` |
| `loadFixture(async () => {...})` | `loadFixture(namedFunction)` |
| Tests que dependen del orden | Cada test auto-contenido via fixture |
| Hardcodear addresses | Usar `signers[N]` de ethers |
| `.to.be.reverted` genérico | `.to.be.revertedWithCustomError(c, "ErrorName")` |
| Test sin assertions | Siempre `expect(...)` explícito |
| Ignorar gas | `REPORT_GAS=true` + gas budgets |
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
| [references/hardhat-helpers.md](references/hardhat-helpers.md) | API network helpers: time, mine, snapshots, impersonate |
| [references/upgrade-testing.md](references/upgrade-testing.md) | UUPS test patterns, storage validation |
| [references/test-organization.md](references/test-organization.md) | File structure, CI config, coverage |
| [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) | HH3 Solidity tests, fuzz config |
| [references/runner-stack.md](references/runner-stack.md) | node:test vs Mocha, init, ESM config |
| [references/hardhat-changelog.md](references/hardhat-changelog.md) | Changelog HH 3.9→3.16 |
| `solidity-ronin/references/testing-patterns.md` | Fixture completo, MockVRF |
| `defi-security/SKILL.md` | Echidna, Foundry fuzz, CI seguridad |

## Gotchas — Errores Comunes en Testing

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | `hardhat_mine` sin ajustar timestamp | Block sube pero timestamp no | Usar `time.increase()` + `mine()` juntos |
| 2 | `beforeEach` con deploy en vez de `loadFixture` | Tests lentos, estado compartido | ALWAYS `loadFixture` |
| 3 | Solo happy path de VRF callback | Late/doble callback no cubiertos | Test callback con duel cancelado/resuelto |
| 4 | Hardcodear gas prices | Ronin EIP-1559 cambia basefee | Assertions sobre lógica, no gas exacto |
| 5 | No testear overflow en fee calc con tiers altos | `feeBps × amount` puede overflow | Fuzz con tier amounts cercanos a `uint256` max |
| 6 | `--snapshot-check` en HH ≥3.9.1 | READ-ONLY: no actualiza snapshots | CI: `--snapshot --write` en push main + `--snapshot-check` en PR |
| 7 | OZ hardhat-upgrades 4.0.x con HH3 + viem | ethers aún requerido para upgrade tests | Mantener ethers solo para OZ upgrades |
| 9 | HH 3.10.0+ EIP-712 stricter name | Nombres ambiguos fallan | Verificar name match exacto |
| 10 | `--grep-exclude` desde HH 3.12.0 | HH < 3.12 no reconoce el flag | Actualizar a HH 3.12+ |
| 11 | Stack traces vacíos en `-vvv` (HH < 3.12) | Debug sin info útil | Actualizar a HH 3.12+ ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)) |
| 17 | Foundry v1.7.x+: fuzz seed random | CI no reproducible | `seed` en `foundry.toml` ([PR #13309](https://github.com/foundry-rs/foundry/pull/13309)) |
| 18 | Foundry v1.7.x+: `evm_version = "cancun"` | Features de Osaka fallan | Usar `evm_version = "osaka"` ([PR #13112](https://github.com/foundry-rs/foundry/pull/13112)) |
| 19 | Foundry v1.7.x: `copyStorage` warnings | Warnings en compile | Reemplazar con `store`/`sstore` por slot ([PR #13882](https://github.com/foundry-rs/foundry/pull/13882)) |
| 20 | OZ 5.7.0: proxy sin `initialize()` | State no inicializado | Agregar `initialize()` en fixture ([PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906), [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)) |
| 21 | Foundry v1.8.0: `--isolate` DEFAULT | Gas snapshots más altos | Actualizar baselines o `--no-isolate` ([PR #15226](https://github.com/foundry-rs/foundry/pull/15226)) |
| 22 | Foundry v1.8.0: `forge lint` todas severidades | Output ruidoso | `[lint] severity = ["high", "medium", "low"]` ([PR #15331](https://github.com/foundry-rs/foundry/pull/15331)) |
| 23 | Foundry v1.8.0: `forge generate` REMOVIDO | Scripts CI fallan | Migrar a `forge fuzz` ([PR #16242](https://github.com/foundry-rs/foundry/pull/16242)) |
