---
name: foundry-fuzz-testing
description: >-
  Fuzz and invariant testing for CryptoDuels contracts using Foundry forge.
  Covers: fuzz test patterns, invariant definitions, cheatcodes (vm.prank,
  vm.deal, vm.expectRevert, vm.assumeNoRevert, EIP-7702 sign/attachDelegation),
  Hardhat 3 native Solidity tests interop, VRF mock for testing, forge-std v1.16+
  new utilities.
triggers:
  - fuzz
  - invariant test
  - forge test
  - foundry test
  - property testing
  - fuzzing solidity
  - forge-std
  - expectAndMockCall
  - expectDelegateCall
  - gas multiplier
  - snapshot-tolerance
  - config-variable
  - mining-interval
  - op-support
  - ameerstam-evm
  - ssa-cfg
  - eof-deprecation
  - coverage-free-functions
- fuzz-seed
verified: 2026-08-18
foundry_version: "nightly"
foundryup_version: "nightly-latest"
forge_std_version: "1.16.2"
hardhat_version: "3.13.0"
scope: contracts
auto_invoke:
  - "Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge"
---

# Foundry Fuzz & Invariant Testing

> **Verificado: 2026-08-18** — Foundry nightly: `expectDelegateCall`, skip preservation after caught revert, gas multiplier, coverage includes file-level free functions, OP support restored, Monad Foundry support. forge-std v1.16.2: toolchain actualizada a 1.8.0 (PR #857), SOLC_LATEST 0.8.36. Hardhat 3.13.0: `--tolerance` para `--snapshot-check`, `configVariable` default values, EDR `mining.interval: 0` fix. Solidity 0.8.36: `PostTypeContractLevelChecker` fix (BREAKING para `linearizedBaseContracts`), Amsterdam EVM support, SSA CFG codegen experimental, EOF backend experimental deprecated (BREAKING para experimental).
> **Skill paralela**: `contract-invariant-testing` cubre invariants formales en profundidad
> (Medusa — sucesor de Echidna en maintenance mode desde 2026, fuzzer property-based para Solidity),
> `solidity-testing` cubre Hardhat 3 + node:test estándar (no fuzz).

## ⚠️ CRITICAL: Random Fuzz Seed por Defecto (BREAKING — Foundry 1.7.1+)

**Este es el cambio más importante de Foundry 1.7.x.** Antes de la v1.7, `forge test` usaba un seed determinista (seed=0) por defecto. Desde v1.7:

> **Si NO configuras `seed` en `[fuzz]` del foundry.toml, forge genera un seed aleatorio para cada ejecución.** Esto significa:
> - Tests que pasaban antes pueden fallar ahora (o viceversa)
> - `forge test` ya NO es determinista por defecto
> - Para reproducir un fallo, forge imprime el seed: `Fuzz seed: 0x1234abcd...`

**Solución**: Configura seed explícitamente en `foundry.toml`:

```toml
[fuzz]
runs = 10000
seed = "0x1"                     # ⚠️ OBLIGATORIO desde Foundry 1.7+ para reproducibilidad
max_test_rejects = 65536
```

Sin esto, **todos tus tests existentes que confían en determinismo de corpus FALLARÁN** de forma intermitente.

> **Reproducir un fallo**: Cuando un test falla, forge imprime `Fuzz seed: 0x...`.
> Reproduce con: `forge test --fuzz-seed 0x1234abcd... --match-test testFuzz_foo`
>
> **CI**: Siempre usa `seed` fijo en foundry.toml o pasa `--fuzz-seed $CI_SEED` por variable de entorno.

## Foundry v1.8.0 — Breaking changes (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** | **`--fuzz-seed` aleatorio** (BREAKING) | Tests deterministas fallan si no configuran seed. Ver nota CRITICAL arriba. |
| **Breaking** | **Compilation fails on unresolved imports** | `foundryup --version v1.8.0` en CI. `copyStorage` y `setArbitraryStorage` marcados como unsafe |
| **Feature** | **Osaka hardfork default** | Gas model actualizado. VRF mocks pueden necesitar ajuste de gas estimation. |
| **Feature** | **Time-based invariant fuzzing** | `max_time_delay` y `max_block_delay` config para invariants basados en tiempo |
| **Feature** | **Stateless parallel fuzzing** | Múltiples fuzzer processes corriendo en parallel — speedup de coverage |

## Foundry v1.7.1 Stable — Delta post-nightly (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Stable** | **v1.7.1 releases son inmutables** (PR #14496) | Update `foundryup --version foundry-v1.8.0` en CI. Releases ya no se sobreescriben — pin semver para determinismo total. **Nota v1.8.0**: los releases son inmutables pero `foundryup --version v1.8.0` es la version recomendada para nuevo dev. |
| **Cheatcode** | **`preserve reverts under expectEmit`** (PR #14619) | Tests de eventos + revert ya no pierden revert data. **Crítico para VRF mock**: si un test usa `expectEmit` + luego revierte, el revert data se preserva. Actualiza VRF mock tests que usen expectEmit para verificar events y luego validar revert. |
| **Cheatcode** | **`--fuzz-seed` efectivo en `forge coverage`** (PR #14610) | Ahora puedes pin seed en `forge coverage --fuzz-seed` para coverage reproducible. Usa lo mismo que CI fuzz: `--fuzz-seed $SEED`. **Nota v1.8.0**: el behavior es default random — necesitas pin seed explícitamente. |
| **Solc** | **Keyword warning fix para 0.8.35** (PR #14615) | La warning de `error` como keyword futura ya no aparece falsamente. Confirmado compatible. |
| **EVM** | **Reverter-address enforcement for CREATE frames** (PR #14619) | CREATE frames ahora respetan `reverterAddress`. Más preciso en pruebas de clone/factory patterns. Si usas factory patterns en tests, comportamiento de revert mas preciso. |

## Solidity 0.8.36 (2026-07-09) — Breaking Changes

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **BREAKING** | **EOF backend experimental removed** | Si usabas `viaIR = true` + `evmVersion = "eof"` experimental, compilará error. CryptoDuels usa `viaIR = false` (default) — sin impacto. |
| **BUGFIX** | **PostTypeContractLevelChecker fix** (`linearizedBaseContracts` annotation reversal) | Corrección de bug donde los tipos post-assembly se anotaban en orden inverso en `linearizedBaseContracts`. Afecta tests que inspectan tipos de contratos hereditarios via `type(MyContract).creationCode` en hierarquías complejas. |
| **Feature** | **Amsterdam EVM version** | Soporte para EIP-7778, EIP-7928. Usa `evmVersion = "amsterdam"` en foundry.toml. |
| **Feature** | **SSA CFG codegen experimental** | Nueva generación de código basada en SSA CFG. Mejora generación de bytecode para tests deterministas. |

## Hardhat 3.13.0 (2026-08-12) — Delta post-3.12

| Área | Novedad | Impacto en CryptoDuels | URL |
|------|---------|------------------------|-----|
| **Feature** | **`--tolerance` para `--snapshot-check`** | Tolerance percentage para diffs entre snapshots: `--snapshot-check=force --tolerance 0.5` permite 0.5% de diferencia. Útil cuando cambios menores generan diffs de gas. | [PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487) |
| **Feature** | **`configVariable` default values** | Hardhat config vars now: `task("test").addOptionalEnumOption(...) |  |
| **BUGFIX** | **EDR `mining.interval: 0` accepted** | EDR now accepts `mining.interval: 0` for auto-mining. Fix para [issue] |

## Foundry nightly — Delta post-2026-08-11 (update 2026-08-18)

| Área | Novedad | Impacto en CryptoDuels | URL |
|------|---------|------------------------|-----|
| **Cheatcode** | **`expectDelegateCall`** (PR #16192) | Nuevo cheatcode para testar EIP-7702 delegatecall scenarios. Expect que un contrato hace delegatecall a otro. | [PR #16192](https://github.com/foundry-rs/foundry/pull/16192) |
| **Cheatcode** | **Skip preservation after caught revert** (PR #16200) | `vm.expectRevert` combinado con skip ahora preserva correctamente el skip. Tests combinados más robustos. | [PR #16200](https://github.com/foundry-rs/foundry/pull/16200) |
| **Feature** | **Gas multiplier** (PR #16173) | `--gas-multiper` option para escalado de gas en fuzz/invariant tests. Útil para compatibilidad entre EVM versions. | [PR #16173](https://github.com/foundry-rs/foundry/pull/16173) |
| **Feature** | **Coverage incluye file-level free functions** (PR #16098) | `forge coverage` ahora reporta coverage para free functions file-level. Más completo, menos false negatives. | [PR #16098](https://github.com/foundry-rs/foundry/pull/16098) |
| **Feature** | **OP support restored** (PR #16186) | Optimism L2 support restored in foundry/rust. Si testes OP fork patterns, vuelve a funcionar. | [PR #16186](https://github.com/foundry-rs/foundry/pull/16186) |
| **Feature** | **Monad Foundry support** (PR #15343) | Monad chain support para foundry testing. Chain custom con EVM compat. | [PR #15343](https://github.com/foundry-rs/foundry/pull/15343) |
| **forge-std** | **v1.16.2 — toolchain 1.8.0 → 1.8.0** (PR #857) | forge-std actualiza toolchain a 1.8.0, SOLC_LATEST a 0.8.36. Compatible con CryptoDuels. | [PR #857](https://github.com/foundry-rs/forge-std/pull/857) |
| **Breaking** | **SOLIDITY 0.8.36 — EOF experimental deprecated** | Si usabas experimental EOF en tests (raro), compilará error. CryptoDuELS no usa EOF experimental — sin impacto directo. | [Solidity v0.8.36 release notes](https://github.com/argotorg/solidity/releases/tag/v0.8.36) |

## Foundry — Delta post-2026-07-21 (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** forge-std v1.16.1 | **"error" → "err"** — Solidity 0.8.35 reserva "error" como keyword futura. forge-std v1.16.1 renombra cheatcode `error()` a `err()` (PR #854) | Si tenias tests usando `error(msg)`, cambia a `err(msg)`. Esto es compatibilidad futura con Solidity 0.8.35+ |
| forge-std v1.16.1 | **SOLC_LATEST bumped a 0.8.35** (PR #854) | Tu `solc_version = "0.8.28"` sigue siendo correcto para CryptoDuels (pinned a 0.8.28). Pero nuevos proyectos pueden usar 0.8.35 |
| forge-std v1.16.0 | **`expectAndMockCall`** — expect revert + mock return en una call (PR #844) | Ideal para tests de VRF mock: verificar que se llama al coordinador y mockear el retorno simultaneamente |
| forge-std v1.16.0 | **`console.table(...)`** — tabla formateada en logs (PR #844) | Debug de arrays de addresses o amounts en tests de handlers |
| forge-std v1.16.0 | **`currentFilePath()`** — retorna ruta del archivo de test actual (PR #844) | Useful para logs contextuales y reporting de tests |
| Foundry nightly | **`minimize broken invariant corpus`** (PR #15854, #15867) | El corpus de invariant tests se minimiza automáticamente cuando un invariant falla — shrinkeo mas rapido |
| Foundry nightly | **`warn on bool invariant returns`** (PR #15853) | Invariant functions que retornan `bool` (en vez de `assert*`) ahora generan warning. Forzar `assert*` |
| Foundry nightly | **`verify external factory deployments`** (PR #15863) | Verificar bytecode de contratos deployados via factory — util para verificar Vault implementacion |
| Foundry nightly | **`preserve revert data when tracing`** (PR #15838) | Revert data se preserva en trace — mejor debugging de test failures |
| Foundry nightly | **`support libraries in verify-bytecode`** (PR #15856) | Biblioteca-linked bytecode ahora soportado en verify |
| Foundry nightly | **`clone proxy implementations`** (PR #15833) | Clone proxy detection — util si CryptoDuels migra a clone factories |
| Foundry nightly | **`Arbitrum transactions replay`** (PR #15877) | Replay de txs de Arbitrum en anvil — util si Ronin tiene compatibilidad futura |
| Foundry nightly | **`speed up bytecode verification`** (PR #15791) | Bytecode verification mas rapida — no impacta tests directamente |
| Best practice | **`workers = "auto"`** (PR #15726) — default desde nightly 2026-07-17 | Ya documentado en foundry.toml config. Comportamiento: usa CPU cores automaticamente |
| Best practice | **`assert_all = true`** default (PR #12587) | Ya documentado. Todas las `invariant_*` evaluadas por run |
| Best practice | **Pin foundryup releases via immutable** | Usar `foundryup --version foundry-v1.8.0` fijo para determinismo en CI — releases son inmutables (PR #14496, v1.8.0) |
| Foundry nightly | **Preserve fuzz replay runs** (PR #15996, merged 2026-08-03) | Las runs de replay de fallos persistidos NO consumen runs fuzz generados — mayor cobertura en replay de bugs |
| Foundry nightly | **Multi-profile library linking** (PR #16000, merged 2026-08-03) | Librerías compiladas bajo multiples profiles de compilador ya se enlazan correctamente sin colisionar — util si usa profiles named/optimized en foundry.toml |

## When to Run

| Phase | Command | Fuzz Runs | Purpose |
|-------|---------|-----------|---------|
| During development | `forge test` | 256 (default) | Fast feedback on every save |
| Before PR | `forge test --fuzz-runs 10000` | 10,000 | Deep fuzz to catch edge cases |
| Before deploy | `forge test --fuzz-runs 100000` | 100,000 | Exhaustive pre-production sweep |
| CI daily | `forge test --fuzz-seed $DAILY_SEED --fuzz-runs 50000` | 50,000 | Reproducible daily regression |

Configure in `foundry.toml` (Foundry 1.8.0 — todos los params relevantes):

```toml
[profile.default]
solc_version = "0.8.28"          # CryptoDuels pinned solc (forge-std v1.16.2 bump SOLC_LATEST a 0.8.36, pero CryptoDuels usa 0.8.28)
evm_version = "prague"           # Necesario si usas EIP-7702 cheatcodes. Para Amsterdam (experimental): `solidity.settings.evmVersion = "amsterdam"` en HH3.11+
dynamic_test_linking = true      # Foundry v1.7+ — recompila menos en cada test

[fuzz]
runs = 10000
seed = "0x1"                     # ⚠️ OBLIGATORIO desde Foundry 1.7+ — random seed por defecto sin esto
max_test_rejects = 65536         # Cuántos vm.assume reject antes de abortar test
show_metrics = true              # Print coverage metrics por fuzz run
gas_metering_mode = "default"    # default, full, o none (Foundry nightly — gas multiplier via --gas-multiplier)

[invariant]
runs = 256                       # Number of call sequences
depth = 50                       # Calls per sequence (default 15 is too shallow)
fail_on_revert = false           # true catches unexpected reverts
shrink_run_limit = 5000          # Intentos para shrinkear secuencia que falla
show_metrics = true              # Coverage por handler/selector — debug gold
corpus_dir = "test/corpus"       # Persiste secuencias interesantes (Foundry v1.3+)
workers = "auto"                 # Default desde nightly 2026-07-17 (PR #15726) — usa CPU cores
# check_interval = 10            # Opcional: runs entre checks (Foundry 1.7+ — más frecuente = más rápido)
# max_time_delay = 1 weeks       # Opcional: delay máximo en tiempo para invariants (Foundry 1.7+)
# max_block_delay = 10000        # Opcional: delay máximo en bloques para invariants (Foundry 1.7+)
# gas_multiplier = 100           # Opcional: gas scaling % (Foundry nightly — PR #16173)
```

> **Por qué `evm_version = "prague"`**: Ronin todavía corre Shanghai/Cancun, pero
> los cheatcodes `vm.signDelegation` requieren Prague. Si no usas EIP-7702 en tests,
> deja `cancun` para coincidir con Ronin mainnet.
> Amsterdam (experimental, HH3.11+/Foundry nightly) soporta EIP-7778 y EIP-7928 —
> usa `evm_version = "amsterdam"` solo si necesitas testar esos EIPs.

## Fuzz Testing Basics

Fuzz tests receive random inputs from the fuzzer. Forge calls the function many times with different values, trying to find inputs that break assertions.

### Writing a Fuzz Test

Prefix with `testFuzz_`. Each parameter gets randomized by the fuzzer.

```solidity
import {Test} from "forge-std/Test.sol";

contract FuzzDepositTest is Test {
    Vault vault;
    MockUSDC usdc;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new Vault(address(usdc));
    }

    function testFuzz_deposit(uint256 amount) public {
        // bound() constrains the range without discarding inputs
        // USDC has 6 decimals — test realistic amounts
        amount = bound(amount, 1, 100_000 * 1e6); // 1 wei to 100k USDC

        address player = makeAddr("player");
        deal(address(usdc), player, amount);

        vm.startPrank(player);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        vm.stopPrank();

        assertEq(vault.balances(player), amount, "Balance must match deposit");
        assertEq(usdc.balanceOf(address(vault)), amount, "Vault USDC must match");
    }
}
```

### bound() vs vm.assume() vs vm.assumeNoRevert()

| Technique | Behavior | Use When |
|-----------|----------|----------|
| `bound(x, min, max)` | Wraps x into [min, max] range | Constraining numeric ranges (preferred) |
| `vm.assume(condition)` | Discards input if false, retries | Filtering non-numeric conditions |
| `vm.assumeNoRevert()` (forge-std v1.10+) | Discards el run actual si la siguiente call revierte | Cuando NO te importa qué inputs hacen revert (function pre-conditions) |

**Anti-pattern**: `vm.assume()` that filters >90% of inputs wastes fuzzer budget. Always prefer `bound()` for numeric ranges.

`vm.assumeNoRevert()` es el patrón moderno (Foundry 2026) para tests donde no quieres
hardcodear las pre-conditions de la función bajo test:

```solidity
function testFuzz_depositValid(uint256 amount) public {
    vm.assumeNoRevert();           // Si vault.deposit reverts, descarta este input
    vault.deposit(amount);          // Solo runs válidos asertan invariants
    assertGt(vault.balances(msg.sender), 0);
}
```

> **Cuidado**: si demasiados runs reviertan, llegarás al límite `max_test_rejects`
> (default 65536) y el test fallará. Sube el límite o estrecha con `bound()`.

```solidity
// BAD: filters most inputs
function testFuzz_bad(uint256 amount) public {
    vm.assume(amount > 1e6 && amount < 100e6); // discards ~99.99% of uint256 space
}

// GOOD: wraps into range
function testFuzz_good(uint256 amount) public {
    amount = bound(amount, 1e6, 100e6); // every input produces a valid test
}
```

### Edge Case Fixtures

Define specific values the fuzzer must include:

```solidity
uint256[] public amountFixtures = [0, 1, 1e6, type(uint96).max];

function testFuzz_withdrawEdgeCases(uint256 idx) public {
    uint256 amount = amountFixtures[bound(idx, 0, amountFixtures.length - 1)];
    // Test with known edge case values
}
```

## Invariant Testing (The Crown Jewel)

Invariant tests define properties that MUST hold regardless of how functions are called. Forge generates random sequences of calls trying to break them. This is **stateful** fuzzing: state from one call carries to the next.

Two dimensions control thoroughness:
- **runs**: Number of random call sequences generated (default 256)
- **depth**: Number of calls per sequence (default 15 — increase to 50+ for production)

### CryptoDuels Critical Invariants

| # | Invariant | Expression |
|---|-----------|------------|
| 1 | **Accounting** | `sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault)` |
| 2 | **InDuel consistency** | `inDuel[player] == true` iff player has an ACTIVE duel |
| 3 | **Fee exactness** | `fee == (2 * entryAmount * feeBps) / 10000` for every resolved duel |
| 4 | **VRF idempotency** | Each duel resolved exactly once by VRF callback |
| 5 | **No double escrow** | Player cannot enter two duels simultaneously |
| 6 | **withdraw/cancel never paused** | `withdraw()` and `cancelDuel()` succeed even when paused |

### The Handler Pattern

Direct invariant tests call random contract functions — but real users follow logical sequences (deposit before duel, etc.). A Handler wraps your contract to enforce realistic call ordering, track ghost state, and bound inputs to realistic ranges.

> **Plantilla completa + ghost variable catalog + targetSelector/excludeSender en
> `references/handler-pattern.md`** — cargar bajo demanda al escribir un Handler nuevo.

Esqueleto mínimo:

```solidity
contract VaultHandler is Test {
    Vault public vault;
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor); _; vm.stopPrank();
    }

    function deposit(uint256 amount, uint256 seed) external useActor(seed) {
        amount = bound(amount, 1e6, 10_000e6);
        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }
    // ... withdraw, createDuel, resolveDuel ...
}

contract AccountingInvariantTest is Test {
    function setUp() public {
        // ... deploy ...
        targetContract(address(handler));   // CRITICAL: handler, not vault
    }

    function invariant_accountingBalances() public view {
        assertEq(
            usdc.balanceOf(address(vault)),
            handler.ghost_totalDeposited() - handler.ghost_totalWithdrawn()
        );
    }

    function invariant_callSummary() public view {}  // Forge prints call seq on fail
}
```

### Coverage-Guided Fuzzing (Foundry v1.3+)

Enable corpus persistence to let the fuzzer learn from previous runs:

```toml
[invariant]
corpus_dir = "test/corpus"    # Persist and mutate call sequences
```

The fuzzer stores interesting call sequences and mutates them to find new coverage paths. This significantly improves invariant discovery over pure random generation.

### Reproducible Coverage (Foundry v1.7.1+)

`--fuzz-seed` ahora es efectivo en `forge coverage` (PR #14610). Para coverage reproducible en CI:

```bash
# Mismo seed que fuzz — coverage deterministica
forge coverage --fuzz-seed $DAILY_SEED --report lcov
```

Usa el mismo seed que tu fuzz CI setup para que siempre cubra las mismas ramas.

### Time-Based Invariant Fuzzing (Foundry 1.7+)

Para invariants que dependen de tiempo (ej. timeouts de duelos), Foundry 1.7+ soporta:

```toml
[invariant]
max_time_delay = 1 weeks     # Máximo delay en tiempo entre calls (para testar timeouts)
max_block_delay = 10000      # Máximo delay en bloques entre calls
```

Esto permite al fuzzer generar secuencias donde el tiempo/bloques avanzan significativamente entre calls, probando que invariants se mantienen incluso con grandes saltos temporales.

## Essential Cheatcodes

| Cheatcode | Use in CryptoDuels | Example |
|-----------|-------------------|---------|
| `vm.prank(addr)` | Impersonate player for single call | `vm.prank(player); vault.deposit(100e6);` |
| `vm.startPrank(addr)` / `vm.stopPrank()` | Multi-call impersonation (operator flow) | Approve + deposit sequence |
| `deal(token, addr, amount)` | Give USDC to test players | `deal(address(usdc), player, 1000e6);` |
| `hoax(addr, value)` | Prank + deal ETH in one call | `hoax(operator, 0.01 ether);` |
| `vm.expectRevert(selector)` | Verify reverts on unauthorized ops | `vm.expectRevert(Vault.InsufficientBalance.selector);` |
| `vm.expectEmit(t, t, f, t)` | Assert event emission | Check `DuelResolved` event fields |
| `vm.warp(timestamp)` | Advance time for timeout testing | `vm.warp(block.timestamp + 1 hours);` |
| `vm.roll(blockNumber)` | Advance blocks for VRF confirmation | `vm.roll(block.number + 10);` |
| `vm.mockCall(addr, data, ret)` | Mock VRF coordinator response | Mock `requestRandomSeed` return |
| `makeAddr(name)` | Create labeled address | `address player = makeAddr("alice");` |
| `vm.snapshotState()` | Snapshot EVM state for comparison | Verify no-op after double callback |
| `vm.assumeNoRevert()` (v1.10+) | Discards fuzz run if next call reverts | Skip pre-condition violations sin hardcodear bound |
| `vm.setSeed(uint256)` (v1.10+) | Pin RNG seed mid-test for determinismo | Reproducir bugs encontrados por fuzz |
| `vm.randomBytes(uint256)` (v1.10+) | Generate random bytes deterministically | Mock VRF seeds reproducibles |
| `vm.randomBool()` / `vm.randomInt()` (v1.10+) | Reemplazo limpio de `keccak256(abi.encode(..))` | Choices random en handlers |
| `vm.expectPartialRevert(bytes4, address)` (v1.10+) | Expect revert con error en address específica | Verificar que error vino del Vault, no de ERC20 |
| `vm.skip(bool, string)` (v1.10+) | Skip test con razón al log | Skip tests Ronin-only en CI Mainnet |
| `vm.signDelegation(addr, pk)` (EIP-7702) | Firma delegación EOA → contract | Tests si CryptoDuels añade smart accounts |
| `vm.attachDelegation(signed)` (EIP-7702) | Designa next call como tx EIP-7702 | Combina con signDelegation |
| `vm.signAndAttachDelegation(addr, pk)` (EIP-7702) | Firma + attach en un solo paso | Atajo común |
| `vm.signP256(pk, digest)` (forge-std v1.10+) | Firma secp256r1 (passkeys/WebAuthn) | Útil si CryptoDuels integra WebAuthn / social recovery |
| `vm.getSelectors(addr)` (nightly 2026-07-17) | Retorna bytes4[] con todos selectors de un contrato | Debug de handlers y coverage verification |
| `console.table(...)` (forge-std v1.16.0+) | Tabla formateada en logs de test | Debug de arrays de addresses/amounts en handlers |
| `currentFilePath()` (forge-std v1.16.0+) | Retorna ruta del archivo de test actual | Logs contextuales y reporting de tests |
| `expectAndMockCall(...)` (forge-std v1.16.0+) | Expect revert + mock return en una call | Ideal para VRF mock: verificar llamada y mockear retorno simultaneamente |
| `err(msg)` (forge-std v1.16.1+) | Renamed from `error()` — Solidity 0.8.35 reserva "error" | Si tenias `error(msg)`, cambia a `err(msg)` para compatibilidad futura |
| `expectDelegateCall(addr, data)` (nightly PR #16192) | Expect delegatecall a la dirección especificada | EIP-7702 + smart account test scenarios |

> **EIP-7702 + Ronin**: Ronin mainnet **NO soporta Prague** todavía (mayo 2026).
> Estos cheatcodes son útiles solo si CryptoDuels migra a una L2 con EIP-7702 o
> simulas escenarios futuros. Para tests actuales mantén `evm_version = "cancun"`.
>
> **Amsterdam (2026-07-21)**: Hardhat 3.11+ soporta experimentalmente Amsterdam (EIP-7778, EIP-7928).
> Foundry nightly también soporta Amsterdam (PR #15682). Si necesitas testar EIP-7702 en un entorno
> compatible, usa `evm_version = "amsterdam"` en foundry.toml o `hardfork: "amsterdam"` en HH3.11+.
>
> **Foundry v1.7.1 — `preserve reverts under expectEmit`** (PR #14619): Tests que combinan
> `expectEmit` con reverts (común en tests VRF donde verificas eventos y luego confirmas state)
> ahora preservan el revert data correctamente. No necesitas workarounds extra.

### Custom Error Assertions

CryptoDuels uses custom errors (no `require` strings). Assert them by selector:

```solidity
// Contract defines: error InsufficientBalance(uint256 requested, uint256 available);
vm.expectRevert(
    abi.encodeWithSelector(Vault.InsufficientBalance.selector, 200e6, 100e6)
);
vault.withdraw(200e6);
```

> **forge-std v1.16.1 Breaking**: `error()` cheatcode renamed to `err()`.
> Solidity 0.8.35 reserves "error" as a future keyword. If you use
> `error("message")` in tests, update to `err("message")`. The `expectRevert`
> pattern above (custom error selectors) is NOT affected — only the bare
> `error()` cheatcode for simple string assertions.

## VRF Mock for Testing

Ronin VRF uses `msg.value` payment (no subscriptions). For testing, create a mock that immediately fulfills.

```solidity
contract MockVRFCoordinator {
    uint256 private _nextRequestId;
    mapping(uint256 => address) public requestToConsumer;

    function requestRandomSeed(uint256 /* callbackGasLimit */)
        external
        payable
        returns (bytes32 requestId)
    {
        _nextRequestId++;
        requestId = bytes32(_nextRequestId);
        requestToConsumer[uint256(requestId)] = msg.sender;
    }

    /// Test helper: fulfill with deterministic seed
    function fulfillDeterministic(bytes32 requestId, uint256 duelId) external {
        uint256 seed = uint256(keccak256(abi.encodePacked(duelId, requestId)));
        address consumer = requestToConsumer[uint256(requestId)];
        IVRFConsumer(consumer).rawFulfillRandomSeed(requestId, seed);
    }

    /// Test helper: fulfill with specific seed for reproducible results
    function fulfillWithSeed(bytes32 requestId, uint256 seed) external {
        address consumer = requestToConsumer[uint256(requestId)];
        IVRFConsumer(consumer).rawFulfillRandomSeed(requestId, seed);
    }
}
```

### VRF Edge Case Tests

> **Foundry v1.7.1 — `preserve reverts under expectEmit`** (PR #14619): Si tu test usa
> `expectEmit` (espera eventos VRF) y luego realiza assertion que podría revertir, el revert
> data se preserva correctamente en v1.7.1+. No necesitas workarounds — las tests existentes
> de VRF mock con expectEmit + revert ya funcionan.

```solidity
function test_lateCallback_afterCancel() public {
    // Setup: create duel, cancel it, then fulfill VRF
    bytes32 requestId = _createAndCancelDuel();

    // Late callback should be silently ignored (check duel.status != ACTIVE)
    mockVRF.fulfillDeterministic(requestId, duelId);

    // Duel status must remain CANCELLED
    assertEq(uint256(vault.getDuelStatus(duelId)), uint256(Status.CANCELLED));
}

function test_doubleCallback_isNoop() public {
    bytes32 requestId = _createDuel();

    // First fulfill resolves the duel
    mockVRF.fulfillDeterministic(requestId, duelId);
    assertEq(uint256(vault.getDuelStatus(duelId)), uint256(Status.RESOLVED));

    // Second fulfill is a no-op (no revert, no state change)
    uint256 snapshotId = vm.snapshotState();
    mockVRF.fulfillDeterministic(requestId, duelId);
    // State unchanged — balances identical
}

function test_vrfPayment_exactAmount() public {
    uint256 vrfCost = 0.001 ether;
    // Operator must send exact msg.value for VRF
    vm.deal(operator, vrfCost);
    vm.prank(operator);
    vault.createDuel{value: vrfCost}(player1, player2, tier);
}
```

### VRF Mock con `expectAndMockCall` (forge-std v1.16.0+)

Forge-std v1.16.0 añadió `expectAndMockCall` que combina expect revert + mock return
en una sola call. Ideal para VRF mock:

```solidity
function testVRF_mockWithExpectAndMockCall() public {
    // Espera que se llame a requestRandomSeed Y mockea el retorno
    bytes32 expectedRequestId = bytes32(uint256(42));
    expectAndMockCall(
        address(mockVRF),
        abi.encodeWithSelector(
            IVRFCoordinator.requestRandomSeed.selector, 500000
        ),
        abi.encode(expectedRequestId)
    );

    // La call returna el mockeado requestId
    bytes32 requestId = mockVRF.requestRandomSeed{value: 0.001 ether}(500000);
    assertEq(requestId, expectedRequestId);
}
```

## `expectDelegateCall` — EIP-7702 Delegation Tests (Foundry nightly PR #16192)

Foundry nightly añadió `expectDelegateCall` para testar EIP-7702 delegatecall:

```solidity
function test_eip7702_delegatecall() public {
    // Espera que se haga delegatecall al contract account
    expectDelegateCall(
        address(contractAccount),
        abi.encodeWithSelector(vault.deposit.selector, 100e6)
    );

    // El caller realiza delegatecall al contract account EIP-7702
    assembly {
        calldatacopy(0, 0, calldatasize())
        let success := delegatecall(gas(), contractAccount, 0, calldatasize(), 0, 0)
    }
}
```

## Hardhat 3 Integration (GA en 2026)

Hardhat 3 ya está GA. Soporta **Solidity tests nativos** Foundry-compatible: mismo formato `.t.sol`,
mismos cheatcodes via `forge-std`, sin plugin. Permite mantener un único repo de tests que corre
en ambos runners (forge para velocidad, hardhat para integración con TS/scripts deploy).

### Setup

HH3 detecta `.t.sol` automáticamente. Usa `forge-std` instalado vía npm o forge.

```bash
# Instalar forge-std en proyecto Hardhat 3
npm install --save-dev github:foundry-rs/forge-std

# Run all Solidity tests
npx hardhat test

# Run con coverage (built-in en HH3, NO necesita plugin)
npx hardhat test --coverage

# Run contra chain específica (Ronin = chain-type custom)
npx hardhat test --chain-type optimism   # built-in: l1, optimism
```

### Configuración HH3 declarativa

> **Hardhat 3.10+**: `memoryLimit` (max MB) y `timeout` (ms por call) disponibles en `test.solidity`.
> Previenen OOM kills y hangs en CI con fuzz/invariant tests pesados.

```ts
// hardhat.config.ts (HH3 — declarativo, sin side-effects)
import type { HardhatUserConfig } from "hardhat/config";

const config: HardhatUserConfig = {
  solidity: { version: "0.8.28", settings: { evmVersion: "cancun" } },
  test: {
    solidity: {
      timeout: 60_000,       // ms max por call (fuzz/invariant)
      memoryLimit: 4096,     // MB — previene OOM en invariant tests pesados
      // configVariable('DEFAULT_HARDCODED') — Hardhat 3.13+ default values via configVariable
      // Hardhat 3 lee mismos params que foundry.toml [fuzz]/[invariant]
    },
  },
};
export default config;
```

### Import Compatibility

```solidity
// Works in both Foundry and Hardhat 3
import {Test} from "forge-std/Test.sol";

contract MyTest is Test {
    function testFuzz_example(uint256 x) public {
        x = bound(x, 1, 1000);
        // Cheatcodes work identically: vm.prank, vm.deal, vm.warp, etc.
    }
}
```

### Key Differences from Foundry

| Feature | Foundry (`forge`) | Hardhat 3 (`npx hardhat test`) |
|---------|-------------------|-------------------------------|
| Speed | Faster (Rust-native) | Slower but integrates with HH ecosystem |
| FFI cheatcode | Enabled by default | Disabled by default (security) |
| Config | `foundry.toml` | `hardhat.config.ts` -> `test.solidity` |
| Deploy scripts | Solidity scripts | `hardhat-deploy` (JS/TS) |
| Cheatcode import | `forge-std/Test.sol` | Same — uses `forge-std` |
| Invariant testing | Full support | Supported (same `.t.sol` format) |
| Snapshot check | N/A | **READ-ONLY by default** (v3.9.1+) — `--snapshot-check=force` para actualizar. `--tolerance <%>` para diff tolerancia (v3.13+) |
| Memory/timeout | `[fuzz] timeout` | `memoryLimit` + `fuzz.timeout` / `invariant.timeout` (v3.10+) |

### Hardhat 3 Breaking Changes (2026)

| Breaking | Version | Impact |
|----------|---------|--------|
| `--snapshot-check` READ-ONLY | v3.9.1 (PR #8391) | Cambiar snapshot sin bandera = error. Usa `--snapshot-check=force` explícito |
| EIP-712 name resolution stricter | v3.10 (PR #8417) | Names deben resolver exactamente; breaks con aliases |
| `hardhat node` CLI options broken | v3.9.1 → fixed v3.10 | `--chain-id`, `--fork`, `--fork-block-number` ahora funcionan correctamente (PR #8438) |
| Amsterdam hardfork experimental | v3.11 (PR #8447) | EIP-7778, EIP-7928 disponibles con `hardfork: "amsterdam"` — NO default |
| `--grep-exclude` para tests | v3.12 (PR #8442, merged 2026-07-30) | Excluir tests por nombre: `npx hardhat test --grep-exclude "integration"` — soportado en solidity-test y mocha runners |
| `--tolerance` para `--snapshot-check` | v3.13 (PR #8487) | Tolerance percentage para diffs entre snapshots: `--snapshot-check=force --tolerance 0.5` |

### Recommended Workflow for CryptoDuels

```bash
# Fast iteration during development (Foundry)
forge test --match-contract FuzzDeposit -vvv

# Full suite including TS integration tests (Hardhat)
npx hardhat test

# Exclude integration tests in CI (Hardhat 3.12+)
npx hardhat test --grep-exclude "integration"

# Pre-deploy exhaustive fuzz (Foundry)
forge test --fuzz-runs 100000 --match-path "test/invariants/*"
```

## Gas Multiplier (Foundry nightly PR #16173)

`--gas-multiplier` permite escalar el gas en fuzz/invariant tests para compatibilidad entre EVM versions:

```bash
# Escala gas 120% — más conservador para EVM upgrades
forge test --fuzz-runs 10000 --gas-multiplier 120
```

Configurable en `foundry.toml`:
```toml
[fuzz]
gas_metering_mode = "full"  # "default", "full", o "none"
# gas_multiplier = 120      # Opcional: % de multiplicación (nightly)
```

## Test File Structure

```
contracts/test/
  invariants/
    AccountingInvariant.t.sol    # sum(balances) + sum(escrows) == USDC.balanceOf(vault)
    InDuelConsistency.t.sol      # inDuel[player] iff active duel exists
    FeeExactness.t.sol           # fee formula correctness
    Handler.t.sol                # Shared handler with ghost variables
  security/
    Reentrancy.t.sol             # Reentrancy on withdraw/cancel
    VRFCallbackSafety.t.sol      # Late/double/failed VRF callbacks
    SelfMatch.t.sol              # Player cannot duel themselves
    PauseSafety.t.sol            # withdraw/cancel work when paused
  fuzz/
    FuzzDeposit.t.sol            # Random deposit amounts, 6-decimal USDC
    FuzzWithdraw.t.sol           # Withdraw up to balance, never more
    FuzzFeeCalculation.t.sol     # Fee formula across all tiers
    FuzzDuelLifecycle.t.sol      # Create -> resolve -> payout sequence
  mocks/
    MockUSDC.sol                 # 6-decimal ERC20 for testing
    MockVRFCoordinator.sol       # Instant deterministic VRF fulfillment
```

## Anti-Patterns

| Anti-Pattern | Why It Is Bad | Fix |
|-------------|---------------|-----|
| `vm.assume()` filtering >90% of inputs | Wastes fuzzer budget, most runs discarded | Use `bound()` for numeric ranges |
| Invariant tests without a Handler | Direct calls bypass realistic sequences | Always use a Handler with `targetContract()` |
| Only 256 fuzz iterations | Default is too low for production security | 10,000+ for PRs, 100,000+ pre-deploy |
| Testing with 18-decimal amounts | USDC has 6 decimals — masks overflow bugs | Always use `1e6` scale in USDC tests |
| Mocking VRF happy path only | Misses late/double/failed callback bugs | Test cancel-then-fulfill, double-fulfill, gas-limit fail |
| No ghost variables in Handler | Cannot verify cumulative invariants | Track deposits, withdrawals, escrows in ghost vars |
| `fail_on_revert = true` too early | Blocks exploration of valid revert paths | Start `false`, enable `true` once handlers are stable |
| Skipping `invariant_callSummary` | Hard to debug which call sequence broke invariant | Always include — Forge prints it on failure |
| Not pinning `seed` in foundry.toml | ⚠️ Foundry 1.7+ random seed por defecto — tests no deterministas | **OBLIGATORIO**: `seed = "0x1"` en `[fuzz]` section |
| Not testing operator permissions | Operator key compromise is a critical risk | Fuzz unauthorized callers on `onlyOperator` functions |
| Invariant depth = 15 (default) | Too shallow for complex state transitions | Set depth to 50+ in `foundry.toml` |
| Conditional logic in invariants | Creates false positives — invariants should be unconditional | Split into separate invariant functions per condition |
| Bool return in invariant function | forge-std v1.16.1+ warns on bool returns — use `assert*` macros | Replace `InvariantTest.check() returns (bool)` with `invariant_check()` + `assert*` |
| Not pinning foundryup version | Releases are immutable now — should pin for CI determinismo | `foundryup --version v1.8.0` en CI config |
| Compilation con imports no resueltos | Foundry 1.7+ falla al compilar con imports rotos | Corre `forge build` frecuentemente para detectar imports rotos temprano |
| Coverage runs without fuzz seed | `forge coverage` sin `--fuzz-seed` = coverage no reproducible en CI | `forge coverage --fuzz-seed $SEED` (Foundry v1.8.0+) |
| Ignorar EOF deprecation en Solidity 0.8.36 | EOF experimental deprecated — compilará error si usabas | CryptoDuels no usa EOF experimental — sin impacto, pero actualizar si usabas |
| No usar gas multiplier para compatibilidad EVM | Diferencias de gas entre EVM versions pueden hacer tests frágiles | Usa `--gas-multiplier 120` para tests entre Prague/Amsterdam |
