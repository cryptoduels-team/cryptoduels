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
pnpm --filter contracts test:coverage   # forge coverage --report lcov --ir-minimum
```

Es **forge**, no Hardhat: la config de Hardhat de este repo no instrumenta, y la suite TS no se mide.
`--ir-minimum` no es opcional (sin él la instrumentación no compila el vault) y el build de coverage usa
optimización mínima, así que los números son tendencia. **Target**: líneas ≥ 95 % Vault, ramas ≥ 90 %
Resolver, comentados en `foundry.toml`. **No hay gate**: ni workflow ni `--fail-under` en forge 1.8.3.

### Gas Reporting

```bash
pnpm --filter contracts test:gas                # forge test --gas-report
cd contracts && forge test --gas-report --match-test test_Deposit
```

HH3 tiene además `--gas-stats` / `--snapshot` (BigInt desde HH 3.14, `--snapshot-check` READ-ONLY desde
3.9.1, tolerancia con `--tolerance` en 3.13+). Este repo **no commitea baseline de gas** ni lo verifica
en CI: es una métrica de revisión, no un gate. Cuidado con el fix de HH 3.22.0: `--snapshot-check` fallaba
con HHE803 si el `.gas-snapshot` tenía line endings CRLF (checkouts Windows).

> **HH2 legacy** (`hardhat-gas-reporter` v2.3+): no instalar en HH3.

### Gas Budgets

| Operación | Budget orientativo | Notas |
|-----------|--------------------|-------|
| `deposit` | < 80 000 | transfer + storage write |
| `withdraw` | < 100 000 | transfer + storage update |
| `createDuel` | < 200 000 | escrow + request VRF |
| callback VRF | < 300 000 | resolve + fee split + transfers |
| `cancelDuel` | < 150 000 | refund a dos jugadores |

Son presupuestos de revisión, no assertions de test: un cambio de gas no rompe el build.

## CI Integration para Tests

Un workflow, `contracts-tests.yml`: install → `hardhat test` (vía turbo) → ABI parity → `storage:check` →
`forge test` → type-check. **No hay** step de coverage ni de gas report. Detalle y lecciones:
[references/test-organization.md](references/test-organization.md). Seguridad (Slither, Aderyn): `defi-security`.

## Hardhat 3: Solidity Tests & Fuzz Nativo

HH3 soporta `.t.sol` con fuzz nativo (prefijo `testFuzz_`). En este repo los `.t.sol` se ejecutan con
**`forge test`** (Foundry 1.8.3), no con `hardhat test`: hay una sola suite Solidity y vive en
`contracts/foundry/`. Los `.t.sol` que HH3 ejecuta se configuran bajo `test.solidity` en
`hardhat.config.ts`, bloque que aquí no existe.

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
| **Mutation testing** (v1.8.0) | `forge test --mutate` | Feedback rápido antes de la corrida completa con Gambit | [PR #13091](https://github.com/foundry-rs/foundry/pull/13091) |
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

> Verificado: 2026-11-17 — OZ **5.7.0** es la última estable (2026-07-29,
> [release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)) y es la que instala
> `contracts/package.json` (`^5.7.0`).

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

## Echidna 2.4.0 — Testing Invariant

> Verificado: 2026-11-17 — Echidna **2.4.0** es la última (2026-11-04,
> [release](https://github.com/crytic/echidna/releases/tag/v2.4.0)). **No hay config de Echidna en
> `contracts/`**: la campaña de invariantes del repo es `forge invariant`
> (`contracts/foundry/invariant/`, `[invariant]` en `foundry.toml`). Si se adopta Echidna, usar Medusa
> como alternativa moderna — ver `contract-invariant-testing`.

Cambios de 2.4.0 que afectan a una config existente: `seed` y `timeout` **ya no se pueden combinar**,
`--server` pasa de SSE a **MCP** (experimental), aritmética simbólica y `symExecSolverMemory` (16 GiB).

| Feature | Descripción | Relevancia CryptoDuels |
|---------|-------------|------------|
| Etheno/gas/symExec removidos (2.3.0) | Fuzzing clásico solamente | Suficiente para las invariantes del vault |
| Foundry reproducers | Genera Foundry test para reproducir failures | Debug de invariantes → test reproducible |
| RPC retries | Exponential backoff en errores transitorios | Fuzzing contra Saigon |
| console.log support | `console` decodificado | Debugging con logs |
| Dynamic args | Bytes/string/arrays no skipped | Inputs dinámicos incluidos |

```yaml
# echidna.yaml — si algún día se adopta (hoy no existe en el repo)
contract: CryptoDuelsVaultEchidnaTest
test_limit: 100000
timeout: 3600          # no combinar con seed en 2.4.0+
rpc: { retry: 3, backoff: 2 }
```

> [PR #1550](https://github.com/crytic/echidna/pull/1550) / [PR #1575](https://github.com/crytic/echidna/pull/1575)

## Foundry 1.9.0 (instalado: 1.8.3) — Features para CryptoDuels

> Verificado: 2026-11-17 — **instalado y pinneado en CI: 1.8.3** (`forge --version`;
> `contracts-tests.yml` → `version: v1.8.3`). Última estable: **1.10.0** (2026-11-19; 1.9.0 también stable, 2026-11-02).
> v1.8.3: Glamsterdam, nested broadcast nonce fix, dynamic test linking, `forge reinit`; v1.8.2 no se
> publicó (RUSTSEC-2026-0285). v1.9.0: SolDB, `gasTotalUsed` isolate, `getRecordedLogs` sin logs revertidos,
> fork reuse 26×, invariant shrinking 35×. Delta completo y cheatcodes: skill `foundry-fuzz-testing`.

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

> Anti-patrones, mapa de referencias y gotchas comunes → [`anti-patterns-and-gotchas.md`](anti-patterns-and-gotchas.md)
