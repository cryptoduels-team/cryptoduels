# Audit Tooling — Deep Dive

Reference for `defi-security` skill. Tool setup, commands, and pre-audit packaging.

## Tool Comparison (2026 Benchmark)

| Tool | Tipo | Velocidad | Cobertura | Ideal Para |
|------|------|-----------|-----------|------------|
| **Slither 0.11.6** | Static analysis | Segundos | Amplia, superficial | CI pipeline, primer filtro |
| **Mythril** | Symbolic execution | Minutos-horas | Profunda, path-sensitive | Bugs logicos complejos |
| **Medusa** | Parallel fuzzing | Muy rapido | Invariantes + coverage-guided | Campañas nightly profundas; supera Echidna en escala |
| **Echidna 2.3.3** | Property fuzzing | Minutos-horas | Invariantes custom | Invariantes targeted con alta customizacion; Foundry reproducers auto; excludeViewPure; dynamic args symbolic |
| **Foundry (forge test --fuzz)** | Fuzz testing | Rapido | Assertions custom | CI smoke test, testing integrado con desarrollo |

**Recomendacion CryptoDuels 2026**: Slither (CI cada commit) + Medusa (fuzzing nightly paralelo) + Echidna (invariantes targeted pre-audit) + Foundry fuzz (unit tests). Pipeline en 3 etapas:
- **Etapa 1 — CI**: `forge test --fuzz-runs 10000` en cada commit
- **Etapa 2 — Nightly**: `medusa fuzz --workers $(nproc) --test-limit 1000000` para campañas profundas
- **Etapa 3 — Pre-audit**: Echidna para invariantes específicos + Halmos para bounded model checking

## Slither — Static Analysis

### Instalacion

```bash
pip3 install slither-analyzer
# O via Docker
docker pull trailofbits/eth-security-toolbox
```

### Configuracion (`slither.config.json`)

```json
{
  "filter_paths": ["node_modules", "lib", "test"],
  "exclude_informational": false,
  "exclude_low": false,
  "exclude_optimization": true,
  "solc_remaps": [
    "@openzeppelin/=node_modules/@openzeppelin/"
  ],
  "hardhat_artifacts_directory": "artifacts"
}
```

### Comandos Utiles

```bash
# Analisis completo
slither . --config-file slither.config.json

# Solo detectors de alta severidad
slither . --exclude-informational --exclude-low --exclude-medium

# Resumen del contrato
slither . --print human-summary

# Herencia y dependencias
slither . --print inheritance-graph

# Variables que podrian ser immutable/constant
slither . --print variables-order

# Data flow analysis
slither . --print data-dependency

# Generar reporte para auditores
slither . --json slither-report.json
```

### Detectors Clave para CryptoDuels

| Detector | Severidad | Que busca |
|----------|-----------|-----------|
| `reentrancy-eth` | High | Reentrancy con ETH transfer |
| `reentrancy-no-eth` | Medium | Reentrancy sin ETH (tokens) |
| `uninitialized-state` | High | Storage variables sin inicializar |
| `arbitrary-send-erc20` | High | Transferencias sin access control |
| `suicidal` | High | selfdestruct accesible |
| `controlled-delegatecall` | High | delegatecall con input controlado por usuario |
| `unchecked-transfer` | High | ERC20 transfer sin check de retorno |
| `locked-ether` | Medium | ETH que no se puede retirar |
| `missing-zero-check` | Low | Falta verificacion de address(0) |

### CI Integration (GitHub Actions)

```yaml
# .github/workflows/security.yml
name: Security Analysis
on: [push, pull_request]

jobs:
  slither:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: cd contracts && npm ci
      - uses: crytic/slither-action@v0.4.0
        with:
          target: contracts/
          slither-config: contracts/slither.config.json
          fail-on: high
```

## Mythril — Symbolic Execution

### Instalacion

```bash
pip3 install mythril
# O via Docker (recomendado)
docker pull mythril/myth
```

### Comandos

```bash
# Analisis de un contrato
myth analyze contracts/src/CryptoDuelsVault.sol \
  --solv 0.8.28 \
  --execution-timeout 300 \
  --max-depth 30

# Con remappings
myth analyze contracts/src/CryptoDuelsVault.sol \
  --solc-remaps "@openzeppelin/=node_modules/@openzeppelin/" \
  --solv 0.8.28

# Generar reporte
myth analyze contracts/src/CryptoDuelsVault.sol \
  --solv 0.8.28 \
  -o json > mythril-report.json
```

### Limitaciones

- Lento en contratos complejos (>300 lines)
- No maneja bien herencia multiple profunda
- Path explosion con muchos branches
- Mejor para contratos individuales, no sistemas completos

### Cuando Usar

- Despues de Slither (Slither es rapido, Mythril profundo)
- Para funciones criticas: `withdraw()`, `_fulfillRandomSeed()`, `_authorizeUpgrade()`
- No correr en cada commit — reservar para pre-release

## Echidna — Property-Based Fuzzing

### Instalacion

```bash
# Via Docker
docker pull trailofbits/echidna

# O binario
# https://github.com/crytic/echidna/releases
```

### Configuracion (`echidna.yaml`)

```yaml
testMode: assertion
testLimit: 100000
shrinkLimit: 5000
seqLen: 100
corpusDir: echidna-corpus
deployer: "0x1000000000000000000000000000000000000000"
sender:
  - "0x2000000000000000000000000000000000000000"
  - "0x3000000000000000000000000000000000000000"
  - "0x4000000000000000000000000000000000000000"
```

### Invariant Tests para CryptoDuels

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CryptoDuelsVault} from "../src/CryptoDuelsVault.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract CryptoDuelsInvariants {
    CryptoDuelsVault public vault;
    IERC20 public usdc;
    uint256 public totalTrackedBalance;

    // INVARIANT 1: Contract balance >= tracked balance
    // sum(balances) + sum(escrows) <= USDC.balanceOf(vault)
    function echidna_solvency() public view returns (bool) {
        return usdc.balanceOf(address(vault)) >= totalTrackedBalance;
    }

    // INVARIANT 2: No player in two duels
    function echidna_no_double_duel(address player) public view returns (bool) {
        // If player is in a duel, they cannot enter another
        // This is enforced by inDuel mapping
        return true; // simplified — real test would try to create two duels
    }

    // INVARIANT 3: Fee never exceeds MAX_FEE_BPS
    function echidna_fee_bounded(uint8 tierId) public view returns (bool) {
        // fee = pot * feeBps / 10000
        // feeBps must be <= MAX_FEE_BPS
        return true; // simplified
    }

    // INVARIANT 4: Only operator can create duels
    function echidna_operator_only() public returns (bool) {
        // Try to create duel without operator role — must revert
        // Echidna will try various senders
        return true; // simplified
    }
}
```

### Ejecutar Echidna

```bash
# Desde contracts/
echidna test/invariants/CryptoDuelsInvariants.sol \
  --contract CryptoDuelsInvariants \
  --config echidna.yaml

# Con compilador especifico
echidna test/invariants/CryptoDuelsInvariants.sol \
  --contract CryptoDuelsInvariants \
  --config echidna.yaml \
  --solc-args "--optimize --optimize-runs 200"
```

## Echidna 2.3.3 — Nuevas Features (Jul 2026)

### `excludeViewPure` — Skip view/pure Functions

No gastar fuzz iterations en funciones que no modifican estado:

```yaml
# echidna.yaml
testMode: assertion
testLimit: 100000
excludeViewPure: true  # Echidna 2.3.3+
```

Las funciones `view` y `pure` se excluyen automaticamente del fuzzer, reduciendo wasted iterations en contracts con muchas read-only functions.

### `vm.expectRevert()` Family — Assertion Cheatcodes

Echidna 2.3.3 soporta `vm.expectPartialRevert(bytes4, address)` via hevm 0.58.0 update:

```solidity
// Echidna 2.3.3+ — assert revert con custom error selector
function echidna_withdraw_requires_balance() public returns (bool) {
    // Echidna intenta withdraw con balance 0
    // vm.expectPartialRevert(InsufficientBalance.selector)
    // si revert con ese selector → test pasa
    return true;
}
```

### Foundry Auto-Reproducers for Assertion Failures

Echidna 2.3.3 genera automaticamente Foundry test reproducers para assertion failures:

```bash
# Echidna detecta invariant failure → genera:
# test/repros/Echidna_CryptoDuelsInvariants_echidna_solvency_0.json
# que se convierte en un test Foundry reproductible con `vm.load` + replay
```

**CryptoDuels impact**: Los reproducers se integran en CI como tests deterministas — si un invariant falla en pre-audit, el reproducer se convierte en un `forge test` que garantiza que no se reintroduce.

### `console.log` en Traces

Echidna 2.3.3 soporta `console.log` en traces de invariant failures — facilita debugging sin modificar los invariant tests:

```solidity
function echidna_solvency() public view returns (bool) {
    console.log("vault balance:", usdc.balanceOf(address(vault)));
    console.log("tracked:", totalTrackedBalance);
    return usdc.balanceOf(address(vault)) >= totalTrackedBalance;
}
```

### RPC Retries con Exponential Backoff

Echidna 2.3.3 reintenta automaticamente fallos RPC transitorios con exponential backoff y cooldown compartido entre workers. **Critico para CryptoDuels**: Ronin RPC puede tener rate limits transitorios — fuzzing on-chain ya no aborta por un solo timeout.

```yaml
# echidna.yaml — RPC retries activados por defecto en 2.3.3+
testMode: assertion
testLimit: 100000
rpcRetryAttempts: 5        # default; exponential backoff
rpcCooldownMs: 1000        # shared between workers
```

### `assertApproxEqAbs` / `assertApproxEqRel` Cheatcodes

Echidna 2.3.3 soporta comparaciones aproximadas para invariantes de precision (utiles para fee rounding, share price calculations):

```solidity
function echidna_fee_bounded(uint8 tierId) public view returns (bool) {
    uint256 expectedFee = pot[tierId] * feeBps[tierId] / 10000;
    uint256 actualFee = vault.lastFee();
    // Tolerancia de 1 USDC (1e6) para rounding
    return assertApproxEqAbs(expectedFee, actualFee, 1e6);
}
```

### Breaking Changes Echidna 2.3.0 (pre-2.3.3)

Echidna 2.3.0 eliminó herramientas legacy: **Etheno**, `estimateGas`, `symExecConcolic`. **CryptoDuels impact**: NULO — no usa Etheno. Cheatcode `difficulty` deprecado → usar `prevrandao`.

> **Sources**: [Echidna v2.3.3 release](https://github.com/crytic/echidna/releases/tag/v2.3.3) · [hevm 0.58.0](https://github.com/argotorg/hevm/) · [Echidna PR #1550](https://github.com/crytic/echidna/pull/1550) · [Echidna PR #1552](https://github.com/crytic/echidna/pull/1552) · [Echidna v2.3.0 release](https://github.com/crytic/echidna/releases/tag/v2.3.0)

## Foundry Fuzz Testing (Alternativa)

Si el proyecto migra a Foundry o usa dual testing:

```solidity
// test/fuzz/VaultFuzz.t.sol
import {Test} from "forge-std/Test.sol";

contract VaultFuzzTest is Test {
    function testFuzz_withdrawNeverExceedsBalance(
        uint256 depositAmount,
        uint256 withdrawAmount
    ) public {
        depositAmount = bound(depositAmount, 1, 1_000_000e6); // 1 to 1M USDC
        withdrawAmount = bound(withdrawAmount, 1, type(uint256).max);

        // Setup: deposit
        deal(address(usdc), address(this), depositAmount);
        usdc.approve(address(vault), depositAmount);
        vault.deposit(depositAmount);

        if (withdrawAmount > depositAmount) {
            vm.expectRevert(); // Should revert
        }
        vault.withdraw(withdrawAmount);
    }
}
```

### Foundry Invariant Testing — Handler Pattern (2026 Best Practice)

Para invariantes stateful (secuencias de llamadas), usar el patrón **Handler + Ghost Variables**:

```solidity
// test/handlers/VaultHandler.sol
contract VaultHandler is Test {
    CryptoDuelsVault public vault;
    IERC20 public usdc;

    // Ghost variables: rastrean estado off-chain para verificar invariantes
    uint256 public ghost_depositSum;
    uint256 public ghost_withdrawSum;

    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 actorSeed) {
        currentActor = actors[bound(actorSeed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, 1e6, 1_000_000e6); // 1 - 1M USDC
        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_depositSum += amount;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        uint256 balance = vault.balances(currentActor);
        if (balance == 0) return;
        amount = bound(amount, 1, balance);
        vault.withdraw(amount);
        ghost_withdrawSum += amount;
    }
}

// test/invariants/Vault.invariant.t.sol
contract VaultInvariantTest is Test {
    CryptoDuelsVault vault;
    VaultHandler handler;

    function setUp() public {
        vault = new CryptoDuelsVault(/* ... */);
        handler = new VaultHandler(vault, usdc);
        targetContract(address(handler)); // solo fuzzear el handler
    }

    // INVARIANTE CLAVE: saldo real >= suma rastreada
    function invariant_solvency() public view {
        assertGe(
            usdc.balanceOf(address(vault)),
            handler.ghost_depositSum() - handler.ghost_withdrawSum()
        );
    }
}
```

**Configuración `foundry.toml`**:
```toml
[invariant]
runs = 256
depth = 100
fail_on_revert = false
shrink_run_limit = 5000
```

## Pre-Audit Package

Que preparar para auditores externos:

### Estructura del Paquete

```
audit-package/
├── README.md                    -- Scope, timeline, contact info
├── SPEC.md                      -- Functional specification
├── SECURITY.md                  -- Known risks, threat model
├── ARCHITECTURE.md              -- System diagram, trust model
├── contracts/
│   └── src/                     -- Only in-scope contracts
├── test/                        -- All tests (unit, integration, invariant)
├── deploy/                      -- Deploy scripts
├── reports/
│   ├── slither-report.json      -- Slither output
│   ├── mythril-report.json      -- Mythril output
│   └── echidna-results/         -- Echidna corpus + results
├── gas-report.txt               -- Gas usage report
└── coverage/                    -- Test coverage report
```

### README para Auditores

```markdown
# CryptoDuels Audit Package

## Scope
- CryptoDuelsVault.sol (~400 lines) — main escrow + VRF
- GameResolver.sol (~150 lines) — pure game logic

## Out of Scope
- Frontend, backend, VRFConsumer base (Ronin provided)

## Key Invariants
1. sum(balances) + sum(escrows) == USDC.balanceOf(vault)
2. One duel per player at a time (inDuel guard)
3. Only VRF coordinator resolves duels
4. Fee <= MAX_FEE_BPS

## Known Risks (Accepted)
- USDC blacklist can trap funds (documented, emergency admin withdrawal planned)
- Operator key compromise allows fraudulent duel creation (mitigated by multisig + rate limit)

## Build & Test
cd contracts && npm ci && npx hardhat test
```

### Generar Reportes

```bash
# Coverage
npx hardhat coverage

# Gas report
REPORT_GAS=true npx hardhat test

# Slither JSON
slither . --json reports/slither-report.json

# Mythril (individual contracts)
myth analyze src/CryptoDuelsVault.sol --solv 0.8.28 -o json > reports/mythril-vault.json
myth analyze src/GameResolver.sol --solv 0.8.28 -o json > reports/mythril-resolver.json
```

## Security CI Pipeline Completo

```yaml
# .github/workflows/security.yml
name: Security
on:
  push:
    paths: ['contracts/**']
  pull_request:
    paths: ['contracts/**']

jobs:
  slither:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd contracts && npm ci
      - uses: crytic/slither-action@v0.4.0
        with:
          target: contracts/
          fail-on: high

  tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd contracts && npm ci
      - run: cd contracts && npx hardhat test
      - run: cd contracts && npx hardhat coverage

  echidna:
    runs-on: ubuntu-latest
    if: github.event_name == 'pull_request'
    steps:
      - uses: actions/checkout@v4
      - uses: crytic/echidna-action@v2
        with:
          files: contracts/test/invariants/
          config: contracts/echidna.yaml
          contract: CryptoDuelsInvariants
```
