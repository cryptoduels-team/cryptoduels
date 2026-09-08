---
name: foundry-fuzz-testing
description: >-
  Fuzz and invariant testing for CryptoDuels contracts using Foundry forge.
  Covers: fuzz test patterns, invariant definitions, cheatcodes (vm.prank,
  vm.deal, vm.expectRevert, vm.assumeNoRevert, EIP-7702 sign/attachDelegation),
  Hardhat 3 native Solidity tests interop, VRF mock for testing, forge-std v1.16+
  new utilities, cast events subcommand, expectDelegateCall cheatcode, typed FFI outputs.
trigger: "fuzz, invariant test, forge test, foundry test, property testing, fuzzing solidity, forge-std, expectAndMockCall, fuzz-seed, cast events, expectDelegateCall"
verified: 2026-09-08
foundry_version: "1.8.1"
foundryup_version: "v1.8.1"
forge_std_version: "1.16.2"
hardhat_version: "3.14.0"
scope: contracts
auto_invoke:
  - "Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge"
---

# Foundry Fuzz & Invariant Testing

> **Verificado: 2026-09-08** — Foundry 1.8.1 (stable, patch release 2026-08-28): fixes dynamic test linking regression (one-shot pranks), npm remapping auto-detection (scoped deps), lint import resolution, Polygon PoS fork post-Cancun fix, anvil fork endpoint discovery. No breaking changes vs 1.8.0. forge-std v1.16.2: Vm interface cheatcodes actualizados, stdJson key syntax clarification, NatSpec additions. Hardhat 3.14.0: `--tolerance` para `--snapshot-check` (v3.13.0), gas snapshot con BigInt (v3.14.0), fuzz counterexamples hex (v3.14.0). Storage hooks estabilizados (PR #16286), `expectDelegateCall` (PR #16192), `forge generate` removed (PR #16242).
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
| **Breaking** | **Compilation fails on unresolved imports** | `foundryup --version v1.8.1` en CI. `copyStorage` y `setArbitraryStorage` marcados como unsafe |
| **Feature** | **Osaka hardfork default** | Gas model actualizado. VRF mocks pueden necesitar ajuste de gas estimation. |
| **Feature** | **Time-based invariant fuzzing** | `max_time_delay` y `max_block_delay` config para invariants basados en tiempo |
| **Feature** | **Stateless parallel fuzzing** | Múltiples fuzzer processes corriendo en parallel — speedup de coverage |

## Foundry v1.8.1 Patch (update 2026-09-08)

> **Fuente**: https://github.com/foundry-rs/foundry/releases/tag/v1.8.1 (2026-08-28). Patch release — no breaking changes vs 1.8.0.

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Fix** | **Dynamic test linking: one-shot pranks consumed correctly** (PR #16431) | `vm.prank` + `vm.etch` in one-shot mode now preserves `tx.origin` correctly. Fix for fuzz tests that prank then deploy — regression introduced in 1.8.0. |
| **Fix** | **npm remapping auto-detection** (PR #16334, #16434) | Scoped npm dependencies that mix nested/hoisted packages no longer shadow siblings. Monorepo with pnpm + npm deps resolves correctly. |
| **Fix** | **`forge lint` import resolution** (PR #16423) | Lint import resolution works when `--root` points outside process cwd. CI linting in nested contract dirs now works. |
| **Fix** | **Polygon PoS fork post-Cancun** (PR #16432) | Bor headers without blob gas fields no longer crash Anvil fork. Relevant if forking non-Ethereum L2 testnets. |
| **Fix** | **Anvil fork endpoint discovery** (PR #16425) | Non-Anvil fork endpoints with vendor-specific rejection codes fall back to standard RPC discovery. Improved Ronin fork compatibility. |
| **Fix** | **Remove project trust warnings** (PR #16426) | Warnings before loading dotenv or running local Solc/Vyper removed. Cleaner CI output. |

**Action required**: Update `foundryup --version v1.8.1` in CI configs. No code changes needed — all fixes are behind the scenes.

## Breaking changes post-1.8.0 (update 2026-08-18)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** | **`forge generate` removed** (PR #16242) | `forge generate` fue deprecated en v1.x y eliminado en nightly 2026-08. Migrar a forge script para generación automática de artefactos. **Nada en CryptoDuels usa esto** — los deploy se hacen via hardhat-deploy. |
| **Breaking** | **Compilation fails on unresolved imports** (Foundry 1.8.0+) | `foundryup --version foundry-v1.8.1` en CI es obligatorio. Los imports rotos ya no dan warning — son error de compilación. Corre `forge build` frecuentemente para detectar temprano. Ya documentado en anti-patterns row 644. |
| **Breaking** | **Immutable releases** (PR #14496) | Releases de Foundry ya no se sobreescriben. Pin `foundryup --version foundry-v1.8.1` en CI para determinismo total. Ya documentado en best practice row 100 y anti-pattern row 643. |
| **Feature** | **Osaka hardfork default** (Foundry 1.8.0) | Gas model actualizado. VRF mocks pueden necesitar ajuste de gas estimation. CryptoDuels usa `evm_version = "prague"` ya documentado row 118. |

## Nightly post-1.8.0 — Delta verificado 2026-08-18

| Área | Novedad (PR) | Impacto en CryptoDuels |
|------|-------------|------------------------|
| **Cheatcode** | **`expectDelegateCall`** — permite testear delegatecall patterns (PR #16192) | **Útil para UUPS proxy tests**: verificar que `_authorizeUpgrade` delegatecall es seguro. Usa `vm.expectDelegateCall(target, data)` antes de la call. |
| **CLI** | **`cast events`** — nuevo subcomando de cast (PR #16238) | Consulta eventos on-chain desde CLI — útil para verificar DuelResolved events en Saigon testnet post-deploy. |
| **Embedded** | **Solar LSP integrado** (PR #16254) | Language Server Protocol embebido para editores. Mejora DX para contratos Solidity. |
| **FFI** | **Typed FFI outputs** (PR #16287) | `ffi` cheatcode ahora retorna tipos tipados (uint256, bytes32, etc.) en vez de strings. Más seguro para tests que llaman a scripts externos (ej. obtener address de deploy). |
| **Storage** | **Storage hooks stabilized** (PR #16286) | Cheatcodes de hooks de storage son ahora stable. No afecta CryptoDuels actualmente (no usa storage hooks), pero stable para futuros tests avanzados. |
| **Fuzz** | **Fuzz includes splice endpoints** (PR #16320) | El fuzzer ahora incluye splice en los endpoints — mejora corpus coverage para tests de arrays/bytes. Mejora fuzz tests existentes sin cambios de código. |
| **Fuzz** | **Fuzz includes final repeat** (PR #16336) | `--fuzz-repeats` ahora incluye el endpoint final. Mejora reproducibilidad de fuzz runs. |
| **Fuzz** | **Preserves string fixtures** (PR #16319) | String fixtures no se pierden en fuzzing. Si tenias `string[]` fixtures en tests, se preservan correctamente. |
| **Fuzz** | **Seed bytes32 from literals** (PR #16249) | Permite seed bytes32 desde literales hex. Útil para determinismo en tests VRF con bytes32 requestIds. |
| **Invariant** | **Revalidation cached** (PR #16077) | Fix para cache invalidación en invariant tests. Invariant tests más estables y rápidos post-fix. |
| **Forge** | **Classify skips minted cheatcode payload** (PR #16204) | forge test/classify ignora payloads de minted cheatcode. Mejora precisión de test classification. |
| **Forge** | **Show fork block on failures** (PR #16179) | `forge test` muestra block de fork en failures. Mejora debugging de fork-based tests (Ronin Saigon fork). |
| **ExpectRevert** | **Match EVM errors in expectRevert** (PR #16294) | `expectRevert` ahora match EVM errors (no solo custom errors). Complementa custom error assertions — útil para revert genéricos de EVM. |
| **Coverage** | **Report file-level free functions** (PR #16098) | Coverage reporta funciones free a nivel de archivo. Mejora coverage accuracy en tests con librerías inline. |

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** forge-std v1.16.2 | **"error" → "err"** — Solidity 0.8.35 reserva "error" como keyword futura. forge-std v1.16.x renombra cheatcode `error()` a `err()` (PR #854) | Si tenias tests usando `error(msg)`, cambia a `err(msg)`. Esto es compatibilidad futura con Solidity 0.8.35+ |
| forge-std v1.16.2 | **SOLC_LATEST bumped a 0.8.35** (PR #854) | Tu `solc_version = "0.8.28"` sigue siendo correcto para CryptoDuels (pinned a 0.8.28). Pero nuevos proyectos pueden usar 0.8.35 |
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
| Best practice | **Pin foundryup releases via immutable** | Usar `foundryup --version foundry-v1.8.1` fijo para determinismo en CI — releases son inmutables (PR #14496, v1.8.0) |
| Foundry nightly | **Storage hooks estabilizados** (PR #16286, merged 2026-08-20) | `registerSloadHook`, `registerSstoreHook`, `registerMappingSstoreHook` pasaron de experimental a stable. Crucial para invariant tests que necesitan leer/monitorear storage slots arbitrarios. Ejemplo: verificar accounting invariant leyendo storage del Vault via hook, no via ghost variables. **CryptoDuels**: si tenias invariant tests con storage hooks experimentales, ya no necesitan `unsafe` flag. |
| Foundry nightly | **`expectDelegateCall(address,bytes)`** (PR #16192, merged 2026-08-14) | Cheatcode para testar calldata ejecutada via `DELEGATECALL`. El tracker de expectations ahora keyea calldata por scheme de llamada (CALL vs DELEGATECALL). **CryptoDuels**: util para tests de UUPS proxy — verificar que `upgradeToAndCall` se ejecuta via delegatecall al implementation. |
| Foundry nightly | **`forge generate` removed** (PR #16242, merged 2026-08-19) | Breaking: command removed despues de deprecation period. **CryptoDuels**: no aplica (no usamos forge generate), pero si tenias scripts que lo usaban, migrar a templates manuales. |
| Foundry nightly | **Preserve fuzz replay runs** (PR #15996, merged 2026-08-03) | Las runs de replay de fallos persistidos NO consumen runs fuzz generados — mayor cobertura en replay de bugs |
| Foundry nightly | **Multi-profile library linking** (PR #16000, merged 2026-08-03) | Librerías compiladas bajo multiples profiles de compilador ya se enlazan correctamente sin colisionar — util si usa profiles named/optimized en foundry.toml |

## Foundry v1.7.1 Stable — Delta post-nightly (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Stable** | **v1.7.1 releases son inmutables** (PR #14496) | Releases ya no se sobreescriben — pin semver para determinismo total. `foundryup --version foundry-v1.8.1` en CI. |
| **Cheatcode** | **`preserve reverts under expectEmit`** (PR #14619) | Tests de eventos + revert ya no pierden revert data. **Crítico para VRF mock**: si un test usa `expectEmit` + luego revierte, el revert data se preserva. |
| **Cheatcode** | **`--fuzz-seed` efectivo en `forge coverage`** (PR #14610) | Ahora puedes pin seed en `forge coverage --fuzz-seed` para coverage reproducible. |
| **Solc** | **Keyword warning fix para 0.8.35** (PR #14615) | La warning de `error` como keyword futura ya no aparece falsamente. Confirmado compatible. |
| **EVM** | **Reverter-address enforcement for CREATE frames** (PR #14619) | CREATE frames respetan `reverterAddress`. Más preciso en pruebas de clone/factory patterns. |

## Foundry — Delta post-2026-07-21 (update 2026-08-18)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|

| Phase | Command | Fuzz Runs | Purpose |
|-------|---------|-----------|---------|
| During development | `forge test` | 256 (default) | Fast feedback on every save |
| Before PR | `forge test --fuzz-runs 10000` | 10,000 | Deep fuzz to catch edge cases |
| Before deploy | `forge test --fuzz-runs 100000` | 100,000 | Exhaustive pre-production sweep |
| CI daily | `forge test --fuzz-seed $DAILY_SEED --fuzz-runs 50000` | 50,000 | Reproducible daily regression |

Configure in `foundry.toml` (Foundry 1.8.1 — todos los params relevantes):

```toml
[profile.default]
solc_version = "0.8.28"          # CryptoDuels pinned solc (forge-std v1.16.2 bump SOLC_LATEST a 0.8.35, pero CryptoDuels usa 0.8.28)
evm_version = "prague"           # Necesario si usas EIP-7702 cheatcodes. Para Amsterdam (experimental): `solidity.settings.evmVersion = "amsterdam"` en HH3.11+
dynamic_test_linking = true      # Foundry v1.7+ — recompila menos en cada test

[fuzz]
runs = 10000
seed = "0x1"                     # ⚠️ OBLIGATORIO desde Foundry 1.7+ — random seed por defecto sin esto
max_test_rejects = 65536         # Cuántos vm.assume reject antes de abortar test
show_metrics = true              # Print coverage metrics por fuzz run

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

### Storage Hooks para Invariants (Foundry nightly, estabilizado 2026-08-20)

> **PR #16286** — `registerSloadHook`, `registerSstoreHook`, `registerMappingSstoreHook` pasaron de experimental a stable.
> Los hooks permiton leer storage slots arbitrarios en tiempo de execution durante invariant fuzzing.

```solidity
function setUp() public {
    // ... deploy vault, handler ...
    targetContract(address(handler));

    // Hook para leer balance de un player especifico via storage slot del Vault
    registerSloadHook(
        address(vault),
        function(bytes32 slot, bytes32 value) {
            // Este callback se ejecuta cada vez que se lee `slot`
            // value contiene el valor del storage slot
            // Usar para verificar accounting invariants via storage real, no ghost vars
        }
    );
}
```

**CryptoDuels use case**: En vez de tracking `ghost_totalDeposited` en el handler, usar storage hooks para leer storage slots del Vault directamente. Esto elimina la posibilidad de que el handler mienta y hace el invariant mas confiable. **Nota**: Los hooks siguen clasificados como `unsafe` para scripts (sus callbacks pueden mutar state de simulacion o causar revert).

### UUPS Proxy Testing con `expectDelegateCall` (nightly 2026-08-14)

> **PR #16192** — `vm.expectDelegateCall(address, bytes)` para testar calldata ejecutada via `DELEGATECALL`.

```solidity
function testUUPS_upgradeViaDelegateCall() public {
    // El upgrade de UUPS se ejecuta via delegatecall al implementation
    // expectDelegateCall keyea calldata por scheme de llamada (CALL vs DELEGATECALL)
    expectDelegateCall(
        address(implementation),
        abi.encodeWithSelector(IUUPS.upgradeToAndCall.selector, address(newImpl))
    );

    // La call se ejecuta via delegatecall — se verifica que la calldata match
    vm.prank(owner);
    proxy.upgradeToAndCall(address(newImpl));
}
```

**CryptoDuels use case**: Verificar que `_authorizeUpgrade` y `upgradeToAndCall` se ejecutan correctamente via delegatecall al implementation en el proxy Transparent.

Forge-std v1.16.2 actualizó la interfaz `Vm` de cheatcodes para coincidir con Foundry nightly (PRs [#872](https://github.com/foundry-rs/forge-std/pull/872), [#883](https://github.com/foundry-rs/forge-std/pull/883)). **No breaking**: es una actualizacion de mantenimientomismo API. Si tus tests usan cheatcodes directamente importando `Vm.sol`, verifica que coincidan.

### stdJson key syntax clarification (forge-std v1.16.2)

PR [#832](https://github.com/foundry-rs/forge-std/pull/832) clarifica que las keys en `stdJson` deben ser strings validos (escape de comillas dobles). No afecta CryptoDuels a menos que uses `stdJson.readXXX` directamente.

## Essential Cheatcodes

| Cheatcode | Use in CryptoDuels | Example |
|-----------|-------------------|---------|
| `vm.prank(addr)` | Impersonate player for single call | `vm.prank(player); vault.deposit(100e6);` |
| `vm.startPrank(addr)` / `vm.stopPrank()` | Multi-call impersonation (operator flow) | Approve + deposit sequence |
| `deal(token, addr, amount)` | Give USDC to test players | `deal(address(usdc), player, 1000e6);` |
| `hoax(addr, value)` | Prank + deal ETH in one call | `hoax(operator, 0.01 ether);` |
| `vm.expectRevert(selector)` | Verify reverts on unauthorized ops | `vm.expectRevert(Vault.InsufficientBalance.selector);` | Foundry 1.8.0+: also matches raw EVM errors, not just custom errors (PR #16294) |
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
| `expectDelegateCall(addr, data)` (nightly 2026-08-14) | Assert calldata ejecutada via DELEGATECALL | UUPS proxy tests — verificar upgradeToAndCall |
| `registerSloadHook(fn)` (nightly 2026-08-20) | Registrar callback para SLOAD stabilizado | Storage hooks pasaron de experimental a stable. Invariant tests leen storage arbitrario |
| `vm.signP256(pk, digest)` (forge-std v1.10+) | Firma secp256r1 (passkeys/WebAuthn) | Útil si CryptoDuels integra WebAuthn / social recovery |
| `vm.getSelectors(addr)` (nightly 2026-07-17) | Retorna bytes4[] con todos selectors de un contrato | Debug de handlers y coverage verification |
| `console.table(...)` (forge-std v1.16.0+) | Tabla formateada en logs de test | Debug de arrays de addresses/amounts en handlers |
| `currentFilePath()` (forge-std v1.16.0+) | Retorna ruta del archivo de test actual | Logs contextuales y reporting de tests |
| `expectAndMockCall(...)` (forge-std v1.16.0+) | Expect revert + mock return en una call | Ideal para VRF mock: verificar llamada y mockear retorno simultaneamente |
| `err(msg)` (forge-std v1.16.2+) | Renamed from `error()` — Solidity 0.8.35 reserva "error" | Si tenias `error(msg)`, cambia a `err(msg)` para compatibilidad futura |
| `vm.expectDelegateCall(target, data)` (PR #16192) | Expect delegatecall a target con data específica | **Útil para UUPS proxy tests**: verificar que `_authorizeUpgrade` hace delegatecall seguro. |
| `cast events` (PR #16238) | Consulta eventos on-chain desde CLI | Útil para verificar DuelResolved events en Saigon post-deploy. |
| `ffi` typed outputs (PR #16287) | Retorna tipos tipados (uint256, bytes32) en vez de strings | Más seguro para tests que llaman scripts externos (ej. obtener address de deploy). |
| Storage hooks (PR #16286) | Cheatcodes de storage hooks stable | No afecta CryptoDuels actualmente, pero stable para futuros tests avanzados. |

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

> **forge-std v1.16.2 Breaking**: `error()` cheatcode renamed to `err()`.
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
| Snapshot check | N/A | **READ-ONLY by default** (v3.9.1+) — `--snapshot-check=force` para actualizar |
| Memory/timeout | `[fuzz] timeout` | `memoryLimit` + `fuzz.timeout` / `invariant.timeout` (v3.10+) |

### Hardhat 3 Breaking Changes (2026)

| Breaking | Version | Impact |
|----------|---------|--------|
| `--snapshot-check` READ-ONLY | v3.9.1 (PR #8391) | Cambiar snapshot sin bandera = error. Usa `--snapshot-check=force` explícito |
| EIP-712 name resolution stricter | v3.10 (PR #8417) | Names deben resolver exactamente; breaks con aliases |
| `hardhat node` CLI options broken | v3.9.1 → fixed v3.10 | `--chain-id`, `--fork`, `--fork-block-number` ahora funcionan correctamente (PR #8438) |
| Amsterdam hardfork experimental | v3.11 (PR #8447) | EIP-7778, EIP-7928 disponibles con `hardfork: "amsterdam"` — NO default |
| `--grep-exclude` para tests | v3.12 (PR #8442, merged 2026-07-30) | Excluir tests por nombre: `npx hardhat test --grep-exclude "integration"` — soportado en solidity-test y mocha runners |
| `--tolerance` para `--snapshot-check` | v3.13 (PR #8487, merged 2026-08-12) | Permitir drift porcentual entre gas snapshots: `npx hardhat test --snapshot-check --tolerance 5` (±5%) |
| Gas snapshot con BigInt | v3.14 (PR #8488, merged 2026-08-20) | Cheatcode values almacenados como raw strings, diffs calculados con BigInt. Más preciso para gas reports grandes |
| Fuzz counterexamples hex | v3.14 (PR #8500, merged 2026-08-20) | Byte arrays (`calldata`, `sender`, `address`) impresos como hex (`0x3e2033b3...`) en vez de comma-separated lists. Mucho mas legible |
| EDR platform-specific deps | v3.14 (PR #8540, merged 2026-08-20) | Reduce install size de Hardhat: EDR usa `optionalDependencies` por plataforma |

### Recommended Workflow for CryptoDuels

```bash
# Fast iteration during development (Foundry)
forge test --match-contract FuzzDeposit -vvv

# Full suite including TS integration tests (Hardhat)
npx hardhat test

# Exclude integration tests in CI (Hardhat 3.12+)
npx hardhat test --grep-exclude "integration"

# Gas snapshot con tolerancia (Hardhat 3.13+)
npx hardhat test --snapshot-check --tolerance 5

# Pre-deploy exhaustive fuzz (Foundry)
forge test --fuzz-runs 100000 --match-path "test/invariants/*"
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
| Bool return in invariant function | forge-std v1.16.2+ warns on bool returns — use `assert*` macros | Replace `InvariantTest.check() returns (bool)` with `invariant_check()` + `assert*` |
| Not pinning foundryup version | Releases are immutable now — should pin for CI determinismo | `foundryup --version v1.8.1` en CI config |
| Compilation con imports no resueltos | Foundry 1.7+ falla al compilar con imports rotos | Corre `forge build` frecuentemente para detectar imports rotos temprano |
| Coverage runs without fuzz seed | `forge coverage` sin `--fuzz-seed` = coverage no reproducible en CI | `forge coverage --fuzz-seed $SEED` (Foundry v1.8.0+) |
| Using `forge generate` | Removed in nightly 2026-08 (PR #16242) — use forge scripts instead | Migrate any `forge generate` usage to forge script for deterministic artifact generation |
| Testing UUPS without `expectDelegateCall` | Foundry 1.8.0+ provides `expectDelegateCall` for delegatecall verification (PR #16192) | Use `vm.expectDelegateCall(target, data)` before `_authorizeUpgrade` calls for robust UUPS tests |
| Parsing FFI string outputs | Foundry 1.8.0+ returns typed outputs from `ffi` (PR #16287) | Use typed return values directly instead of parsing strings |
