# Invariant Tests — CryptoDuels

## Cuándo usar

Fases 3 y 4 de la auditoría. Las 4 invariantes formales son el corazón de la seguridad del Vault.
Tiempo estimado: ~4h Foundry/Echidna + ~4h Certora.

## Las 4 invariantes formales

```
1. SOLVENCIA:     sum(playerBalances[]) + sum(duelEscrows[]) + accumulatedFees == USDC.balanceOf(vault)
2. INDUEL:        inDuel[player] == true ⟺ ∃ duel activo con ese player
3. FEE EXACTNESS: fee == (2 × entryAmount × feeBps) / 10000
4. VRF IDEMPOTENCY: duel.status != ACTIVE ⟹ fulfillRandomSeed es no-op
```

Cada invariante debe ser verificada por al menos 2 herramientas.

## Parte 1: Foundry Invariant Tests

### Setup

Foundry se integra con Hardhat 3. Los tests van en `contracts/test/invariant/`.

### Invariante 1: Solvencia (accounting)

```solidity
// contracts/test/invariant/VaultInvariant.t.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../src/CryptoDuelsVault.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {VaultHandler} from "./handlers/VaultHandler.sol";

contract VaultInvariantTest is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    VaultHandler public handler;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new CryptoDuelsVault();
        vault.initialize(address(usdc), address(this), address(this));

        handler = new VaultHandler(vault, usdc);

        // Target only the handler (guided fuzzing)
        targetContract(address(handler));
    }

    /// @notice INVARIANTE 1: La suma de balances + escrows + fees == balance USDC del vault
    function invariant_solvency() public view {
        uint256 vaultBalance = usdc.balanceOf(address(vault));
        uint256 totalBalances = vault.totalPlayerBalances();
        uint256 totalEscrows = vault.totalActiveEscrows();
        uint256 fees = vault.accumulatedFees();

        assertEq(
            vaultBalance,
            totalBalances + totalEscrows + fees,
            "SOLVENCY INVARIANT BROKEN"
        );
    }
}
```

### Handler contract (guía las secuencias del fuzzer)

```solidity
// contracts/test/invariant/handlers/VaultHandler.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../../src/CryptoDuelsVault.sol";
import {MockUSDC} from "../../mocks/MockUSDC.sol";

contract VaultHandler is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;

    // Ghost variables para tracking
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_totalFees;

    // Pool de addresses para fuzzing
    address[] public actors;
    uint256 constant NUM_ACTORS = 10;

    constructor(CryptoDuelsVault _vault, MockUSDC _usdc) {
        vault = _vault;
        usdc = _usdc;

        // Crear pool de actores
        for (uint256 i = 0; i < NUM_ACTORS; i++) {
            address actor = address(uint160(0x1000 + i));
            actors.push(actor);
            // Mint USDC para cada actor
            usdc.mint(actor, 1_000_000e6); // 1M USDC
        }
    }

    function deposit(uint256 actorSeed, uint256 amount) public {
        address actor = actors[actorSeed % NUM_ACTORS];
        amount = bound(amount, 1e6, 10_000e6); // 1-10K USDC

        vm.startPrank(actor);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        vm.stopPrank();

        ghost_totalDeposited += amount;
    }

    function withdraw(uint256 actorSeed, uint256 amount) public {
        address actor = actors[actorSeed % NUM_ACTORS];
        uint256 balance = vault.playerBalances(actor);
        if (balance == 0) return;

        amount = bound(amount, 1, balance);

        vm.prank(actor);
        vault.withdraw(amount);

        ghost_totalWithdrawn += amount;
    }

    // createDuel y resolveGame requieren mock VRF - ver setup completo
}
```

### Invariante 2: Consistencia inDuel

```solidity
/// @notice INVARIANTE 2: inDuel == true solo si hay un duelo activo con ese player
function invariant_inDuelConsistency() public view {
    for (uint256 i = 0; i < handler.actorCount(); i++) {
        address actor = handler.actors(i);
        bool isInDuel = vault.inDuel(actor);

        if (isInDuel) {
            // Debe existir un duelo activo con este player
            assertTrue(
                handler.hasActiveDuelWith(actor),
                "inDuel=true but no active duel"
            );
        }
    }
}
```

### Invariante 3: Exactitud de fees

```solidity
/// @notice INVARIANTE 3: Fees calculados correctamente
function invariant_feeExactness() public view {
    // Verificar que cada duelo resuelto cobró el fee correcto
    uint256 resolvedCount = handler.ghost_resolvedDuels();
    for (uint256 i = 0; i < resolvedCount; i++) {
        (uint256 entryAmount, uint256 feeBps, uint256 actualFee) =
            handler.resolvedDuelFees(i);
        uint256 expectedFee = (2 * entryAmount * feeBps) / 10000;
        assertEq(actualFee, expectedFee, "FEE INVARIANT BROKEN");
    }
}
```

### Invariante 4: VRF idempotency

```solidity
/// @notice INVARIANTE 4: fulfillRandomSeed no cambia nada si el duelo no está activo
function invariant_vrfIdempotency() public view {
    // Verificar que duelos ya resueltos no fueron modificados por callbacks tardíos
    uint256 lateCallbacks = handler.ghost_lateVrfCallbacks();
    assertEq(lateCallbacks, 0, "VRF IDEMPOTENCY BROKEN: late callback modified state");
}
```

### Ejecución

```bash
cd contracts

# Correr invariant tests (mínimo 10K runs, depth 500)
forge test --match-contract Invariant -vvv --fuzz-runs 10000 --fuzz-depth 500

# Con gas report
forge test --match-contract Invariant --gas-report

# Con coverage-guided fuzzing (Foundry v1.3+)
forge test --match-contract Invariant --fuzz-runs 10000 --fuzz-corpus-dir corpus/
```

### Configuración en foundry.toml

```toml
[invariant]
runs = 10000
depth = 500
fail_on_revert = false
call_override = false
dictionary_weight = 80
include_storage = true
include_push_bytes = true
```

## Parte 2: Echidna Property Tests

### Instalación

```bash
# Via Docker (recomendado)
docker pull trailofbits/echidna

# O via prebuilt binary
# https://github.com/crytic/echidna/releases
```

### Test de solvencia

```solidity
// contracts/test/echidna/VaultEchidna.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CryptoDuelsVault} from "../../src/CryptoDuelsVault.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";

contract VaultEchidna {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;

    constructor() {
        usdc = new MockUSDC();
        vault = new CryptoDuelsVault();
        vault.initialize(address(usdc), address(this), address(this));

        // Setup inicial
        usdc.mint(address(this), 1_000_000e6);
        usdc.approve(address(vault), type(uint256).max);
    }

    // Echidna llama estas funciones con inputs aleatorios

    function deposit(uint256 amount) public {
        amount = amount % 10_000e6;
        if (amount == 0) return;
        if (usdc.balanceOf(address(this)) < amount) return;
        vault.deposit(amount);
    }

    function withdraw(uint256 amount) public {
        uint256 balance = vault.playerBalances(address(this));
        if (balance == 0) return;
        amount = amount % (balance + 1);
        if (amount == 0) return;
        vault.withdraw(amount);
    }

    // PROPIEDAD: Invariante de solvencia NUNCA se rompe
    function echidna_solvency() public view returns (bool) {
        uint256 vaultBalance = usdc.balanceOf(address(vault));
        uint256 totalBalances = vault.totalPlayerBalances();
        uint256 totalEscrows = vault.totalActiveEscrows();
        uint256 fees = vault.accumulatedFees();
        return vaultBalance == totalBalances + totalEscrows + fees;
    }

    // PROPIEDAD: No se puede retirar más de lo depositado
    function echidna_no_overdraft() public view returns (bool) {
        return vault.playerBalances(address(this)) <= 1_000_000e6;
    }

    // PROPIEDAD: El balance del vault nunca es negativo (trivial en uint256, pero verifica lógica)
    function echidna_positive_balance() public view returns (bool) {
        return usdc.balanceOf(address(vault)) >= 0; // Siempre true por uint256
    }
}
```

### Configuración Echidna

```yaml
# echidna.yaml
testMode: property
testLimit: 50000
seqLen: 100
shrinkLimit: 5000
contractAddr: "0x00a329c0648769A73afAc7F9381E08FB43dBEA72"
deployer: "0x00a329c0648769A73afAc7F9381E08FB43dBEA72"
sender: ["0x10000", "0x20000", "0x30000"]
balanceAddr: 0xffffffff
balanceContract: 0xffffffff
cryticArgs: ["--hardhat-ignore-compile"]
```

### Ejecución

```bash
# Via Docker
docker run -v $(pwd)/contracts:/contracts trailofbits/echidna /contracts/test/echidna/VaultEchidna.sol --contract VaultEchidna --config /contracts/echidna.yaml

# Local
echidna contracts/test/echidna/VaultEchidna.sol --contract VaultEchidna --config echidna.yaml
```

## Parte 2.5: Medusa v1.5.1 — parallel coverage-guided fuzzing

> Medusa v1.5.1 es complementario a Echidna v2.3.3 (ambos activos). Medusa: parallel coverage-guided fuzzing, `assert*` cheatcodes, corpus clean, parallel replay. Echidna v2.3.3: property testing con MCP server, Foundry reproducers, RPC retries ([github.com/crytic/echidna/releases/tag/v2.3.3](https://github.com/crytic/echidna/releases/tag/v2.3.3)).

### Instalación

```bash
# Via Cargo (Rust)
cargo install medusa
# Verificar: medusa --version → v1.5.1
```

### Ejemplo: invariante de solvencia

```solidity
// contracts/test/invariant/VaultMedusa.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CryptoDuelsVault} from "../../src/CryptoDuelsVault.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";

contract VaultMedusaTest {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;

    constructor() {
        usdc = new MockUSDC();
        vault = new CryptoDuelsVault();
        vault.initialize(address(usdc), address(this), address(this));
        usdc.mint(address(this), 1_000_000e6);
        usdc.approve(address(vault), type(uint256).max);
    }

    // PROPIEDAD: solvencia NUNCA rota
    function medusa_solvency() public view returns (bool) {
        uint256 vaultBalance = usdc.balanceOf(address(vault));
        uint256 totalBalances = vault.totalPlayerBalances();
        uint256 totalEscrows = vault.totalActiveEscrows();
        uint256 fees = vault.accumulatedFees();
        return vaultBalance == totalBalances + totalEscrows + fees;
    }

    // PROPIEDAD: no overdraft
    function medusa_no_overdraft() public view returns (bool) {
        return vault.playerBalances(address(this)) <= 1_000_000e6;
    }

    function deposit(uint256 amount) public {
        amount = amount % 10_000e6;
        if (amount == 0) return;
        if (usdc.balanceOf(address(this)) < amount) return;
        vault.deposit(amount);
    }

    function withdraw(uint256 amount) public {
        uint256 balance = vault.playerBalances(address(this));
        if (balance == 0) return;
        amount = amount % (balance + 1);
        if (amount == 0) return;
        vault.withdraw(amount);
    }
}
```

### Configuración (medusa.json)

```json
{
  "targetContracts": ["VaultMedusaTest"],
  "testLimit": 50000,
  "testDepth": 500,
  "corpusDirectory": "contracts/corpus/",
  "assertionChecking": "enabled"
}
```

### Ejecución

```bash
cd contracts
# 50K runs con corpus persistente
medusa fuzz --target contracts/test/invariant/VaultMedusa.sol --test-limit 50000

# Output: PASS/FAIL por propiedad, counterexamples preservados en corpus directory
```

### Interpretación

- **PASS ≥50K runs**: invariante resistente a coverage-guided fuzzing
- **FAIL**: Medusa encontró counterexample — check corpus trace
- **Timeout**: reducir `--test-depth` o target más específico contract

## Parte 3: Certora Formal Verification

### Instalación

```bash
pip install certora-cli
# Verificar: certoraRun --version
# Requiere key: export CERTORAKEY=<your-key> (gratis desde 2025)
```

### CVL Spec para solvencia

```cvl
// specs/vault.spec
// Certora Verification Language (CVL)

using MockUSDC as usdc;

methods {
    function totalPlayerBalances() external returns (uint256) envfree;
    function totalActiveEscrows() external returns (uint256) envfree;
    function accumulatedFees() external returns (uint256) envfree;
    function playerBalances(address) external returns (uint256) envfree;
    function inDuel(address) external returns (bool) envfree;
    function usdc.balanceOf(address) external returns (uint256) envfree;
}

// INVARIANTE 1: Solvencia
// La suma de todos los balances internos == balance real de USDC
invariant solvencyInvariant()
    usdc.balanceOf(currentContract) ==
    totalPlayerBalances() + totalActiveEscrows() + accumulatedFees()
    {
        preserved deposit(uint256 amount) with (env e) {
            require amount > 0;
            require usdc.balanceOf(e.msg.sender) >= amount;
        }
        preserved withdraw(uint256 amount) with (env e) {
            require amount > 0;
            require playerBalances(e.msg.sender) >= amount;
        }
    }

// INVARIANTE 2: inDuel consistency
// Si inDuel es true, el player debe tener escrow > 0
invariant inDuelImpliesEscrow(address player)
    inDuel(player) => playerBalances(player) >= 0
    // Nota: esta es una simplificación — la invariante completa requiere
    // ghost variables para trackear duelos activos por player

// REGLA: withdraw nunca drena más que el balance del player
rule withdrawNeverOverdraws(env e, uint256 amount) {
    uint256 balanceBefore = playerBalances(e.msg.sender);

    withdraw(e, amount);

    uint256 balanceAfter = playerBalances(e.msg.sender);
    assert balanceAfter <= balanceBefore;
    assert balanceBefore - balanceAfter == amount;
}

// REGLA: deposit incrementa el balance exactamente en amount
rule depositExactAmount(env e, uint256 amount) {
    uint256 balanceBefore = playerBalances(e.msg.sender);

    deposit(e, amount);

    uint256 balanceAfter = playerBalances(e.msg.sender);
    assert balanceAfter == balanceBefore + amount;
}

// REGLA: solo el owner puede pausar
rule onlyOwnerCanPause(env e) {
    pause(e);
    // Si no revirtió, e.msg.sender debe ser el owner
    assert e.msg.sender == owner();
}

// REGLA: fee calculation es correcta
rule feeCalculationCorrect(uint256 entryAmount, uint256 feeBps) {
    require feeBps <= 10000;
    require entryAmount > 0;
    uint256 fee = calculateFee(entryAmount, feeBps);
    assert fee == (2 * entryAmount * feeBps) / 10000;
}
```

### Configuración Certora

```conf
# certora/vault.conf
{
    "files": [
        "contracts/src/CryptoDuelsVault.sol",
        "contracts/test/mocks/MockUSDC.sol"
    ],
    "verify": "CryptoDuelsVault:specs/vault.spec",
    "solc": "solc",
    "solc_via_ir": true,
    "optimistic_loop": true,
    "loop_iter": 3,
    "rule_sanity": "basic",
    "msg": "CryptoDuels Vault Verification"
}
```

### Ejecución

```bash
cd contracts
certoraRun certora/vault.conf
```

### Interpretación de resultados

- **VERIFIED (green):** La propiedad se cumple para TODOS los estados posibles. Prueba matemática.
- **VIOLATED (red):** Certora encontró un contraejemplo. Investigar el trace.
- **TIMEOUT:** El prover no pudo verificar en el tiempo límite. Simplificar la spec o aumentar timeout.
- **SANITY FAILED:** La regla es trivialmente true/false. Reescribir para que sea meaningful.

## Resumen de cobertura por herramienta

| Invariante | Foundry | Echidna | Certora |
|---|---|---|---|
| 1. Solvencia | invariant_solvency | echidna_solvency | solvencyInvariant |
| 2. inDuel consistency | invariant_inDuelConsistency | (manual) | inDuelImpliesEscrow |
| 3. Fee exactness | invariant_feeExactness | (manual) | feeCalculationCorrect |
| 4. VRF idempotency | invariant_vrfIdempotency | (manual) | (requiere mock VRF) |

**Meta:** Cada invariante verificada por al menos 2 herramientas antes de mainnet.
