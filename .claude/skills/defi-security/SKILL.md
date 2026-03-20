---
name: defi-security
description: >-
  DeFi security patterns, attack vectors, and audit tooling for CryptoDuels smart contracts.
  Use when reviewing security, analyzing vulnerabilities, preparing audits, or hardening contracts.
  Triggers on security, audit, vulnerability, reentrancy, flash loan, upgrade, proxy, SafeERC20,
  approval, Slither, Mythril, Echidna, fuzzing, exploit, attack, threat model, OWASP, sandwich,
  front-running, MEV, griefing, oracle manipulation, storage collision, blacklist.
trigger: "cuando revises seguridad, analices vulnerabilidades, prepares auditorias, o endurezcas contratos"
scope: contracts
auto_invoke:
  - "revisar seguridad de contratos"
  - "analizar vulnerabilidades DeFi"
  - "preparar auditoria"
  - "hardening de smart contracts"
  - "ejecutar Slither/Mythril/Echidna"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "contracts/**/*.sol"
    - "**/test/**security*"
    - "**/audit*"
  bashPattern:
    - "slither"
    - "mythril"
    - "echidna"
    - "hardhat test.*security"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/attack-patterns.md` — load only when analyzing a specific attack vector in detail
> - `references/audit-tooling.md` — load only when setting up or running Slither/Mythril/Echidna
> - `references/upgrade-security.md` — load only when reviewing UUPS upgrade security
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# DeFi Security — CryptoDuels

> **Scope**: Ataques DeFi, upgrade security, token security, threat model, audit tooling.
> **NO duplica**: CEI pattern, invariantes, inDuel guard, late VRF callback, fee calculation (ver `solidity-ronin`).

## OWASP Smart Contract Top 10 (2026)

Basado en 122 incidentes de 2025, $905.4M en perdidas ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/)).

| # | Categoria | Perdidas 2025 | Relevancia CryptoDuels |
|---|-----------|---------------|----------------------|
| SC01 | Access Control Vulnerabilities | $953M historico | **ALTA** — OPERATOR_ROLE, DEFAULT_ADMIN_ROLE, _authorizeUpgrade |
| SC02 | Price/Oracle Manipulation | $528M historico | Baja — sin oracles de precio |
| SC03 | Logic Errors | Variable | **ALTA** — fee math, game resolution, status transitions |
| SC04 | Lack of Input Validation | Variable | **MEDIA** — tier validation, zero-address checks |
| SC05 | Reentrancy | $170M historico | **ALTA** — withdraw(), VRF callback, fee distribution |
| SC06 | Unchecked External Calls | Variable | **MEDIA** — SafeERC20 mitiga, pero VRF call needs care |
| SC07 | Flash Loan Attacks | $365M historico | Baja — sin pools de liquidez ni colateral |
| SC08 | Integer Overflow/Underflow | Variable | Baja — Solidity 0.8.28 checked math por defecto |
| SC09 | Insecure Randomness | Variable | **ALTA** — VRF coordinator hardcoded mitiga, pero verificar |
| SC10 | Denial of Service | Variable | **MEDIA** — griefing via revert en loops |

## Ataques DeFi Clasicos

### 1. Reentrancy (Cross-function, Cross-contract, Read-only)

**Que es**: El atacante re-entra al contrato durante una llamada externa antes de que el estado se actualice.

**Variantes**:
- **Single-function**: Re-entrar la misma funcion (clasico DAO hack)
- **Cross-function**: Re-entrar otra funcion que lee estado inconsistente
- **Cross-contract**: Re-entrar via otro contrato que comparte estado
- **Read-only**: View functions retornan datos stale durante una llamada externa (afecta integraciones)

**Relevancia CryptoDuels**: `withdraw()` transfiere USDC externamente. Si un contrato malicioso es el receptor, podria intentar re-entrar.

**Mitigacion**:
```solidity
// Ya aplicado en CryptoDuelsVault:
// 1. ReentrancyGuardUpgradeable en withdraw() y _fulfillRandomSeed()
// 2. CEI pattern: actualizar balances ANTES de safeTransfer
// 3. Transient storage (Cancun) disponible para ReentrancyGuard optimizado
```

### 2. Flash Loan Amplification

**Que es**: Prestamos sin colateral dentro de un bloque para manipular precios, votar, o explotar logica.

**Relevancia CryptoDuels**: **BAJA**. No hay pools de liquidez, no hay precios on-chain, no hay gobernanza. Los balances son depositos reales. Un flash loan no puede inflar `balances[attacker]` porque `deposit()` requiere `safeTransferFrom` real.

**Mitigacion inherente**: Balance = deposito real verificado por transferencia.

### 3. Oracle Manipulation

**Que es**: Manipular feeds de precio (spot, TWAP) para beneficio en lending, trading, o liquidaciones.

**Relevancia CryptoDuels**: **NULA**. No usamos oracles de precio. El VRF coordinator es el unico "oracle" y es hardcoded + verificado criptograficamente.

### 4. Front-running / MEV / Sandwich

**Que es**: Observar mempool y ejecutar transacciones antes/despues para extraer valor.

**Relevancia CryptoDuels**: **MEDIA**.
- `deposit()` / `withdraw()`: No manipulables (montos fijos del usuario)
- `createDuel()`: Solo el operator puede llamar, pero un front-runner podria ver la TX e intentar cancelar
- `cancelDuel()`: Protegido por timeout (minimo N bloques despues de creacion)
- VRF callback: Solo el coordinator puede llamar, no front-runnable

**Mitigacion**: Operator usa nonce queue con gas competitivo. Private mempool si Ronin lo soporta.

### 5. Griefing (DoS via Revert)

**Que es**: Forzar que funciones fallen para bloquear operaciones de otros usuarios.

**Relevancia CryptoDuels**: **MEDIA**.
- Loop sobre duels activos: Si `cancelDuel` itera, un atacante con muchos duels podria causar out-of-gas
- Pull-over-push: `withdraw()` es pull-pattern (correcto), no push-to-all

**Mitigacion**:
```solidity
// Pull pattern para retiros (ya implementado)
function withdraw(uint256 amount) external nonReentrant {
    // Cada jugador retira individualmente — no loops sobre arrays
    if (balances[msg.sender] < amount) revert InsufficientBalance(...);
    balances[msg.sender] -= amount;
    usdc.safeTransfer(msg.sender, amount);
}

// Batch operations: limitar iteraciones con max count
function batchCancel(uint256[] calldata duelIds) external {
    if (duelIds.length > 50) revert BatchTooLarge();
    // ...
}
```

### 6. Governance Attacks

**Relevancia CryptoDuels**: **NULA**. Sin token de gobernanza ni votacion on-chain. Admin = Gnosis Safe multisig.

> **Deep dive**: [references/attack-patterns.md](references/attack-patterns.md) — Ejemplos de codigo y analisis detallado de cada ataque.

## Seguridad de Upgrades UUPS

CryptoDuelsVault usa UUPS proxy via `hardhat-deploy`. Las 6 vulnerabilidades criticas de upgrades:

### 1. Uninitialized Implementation

**Riesgo**: Si la implementation no tiene `_disableInitializers()` en el constructor, un atacante puede llamar `initialize()` directamente en la implementation (no el proxy) y tomar control.

```solidity
/// @custom:oz-upgrades-unsafe-allow constructor
constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
    _disableInitializers(); // CRITICO: bloquea initialize() en la implementation
}
```

### 2. Storage Layout Collision

**Riesgo**: Reordenar, insertar o eliminar variables de storage entre upgrades rompe el layout.

**Reglas**:
- Append-only: nuevas variables al final
- `__gap` arrays en contratos base para reservar slots
- Usar EIP-7201 (namespaced storage) para contratos complejos
- **NEVER** cambiar tipo o posicion de variables existentes

```solidity
// Reserve slots for future variables
uint256[50] private __gap;
```

### 3. Missing _authorizeUpgrade Guards

**Riesgo**: Sin restriccion, cualquiera puede upgradar el proxy a una implementation maliciosa.

```solidity
// CORRECTO: solo admin puede upgradar
function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
```

### 4. Upgrade Bricking

**Riesgo**: Si la nueva implementation pierde la funcion `upgradeTo`, el proxy queda permanentemente bloqueado.

**Mitigacion**: Siempre heredar `UUPSUpgradeable`. Test automatizado que verifica upgradeability.

### 5. Dangerous delegatecall

**Riesgo**: `delegatecall` a una direccion controlada por el atacante = takeover total.

**Mitigacion**: UUPS `upgradeTo` ya valida via `proxiableUUID`. No hacer `delegatecall` a direcciones arbitrarias.

### 6. Admin Key Compromise

**Riesgo**: Si la wallet admin se compromete, el atacante puede upgradar a una implementation que robe fondos.

**Mitigacion CryptoDuels**: Gnosis Safe multisig (2-of-3 minimo). Timelock en mainnet para upgrades.

> **Deep dive**: [references/upgrade-security.md](references/upgrade-security.md) — Casos reales (Wormhole 2022), patterns EIP-7201, timelock integration.

## Seguridad ERC-20 / Token

### Approval Race Condition

El clasico front-running de `approve()`: si cambias approval de 100 a 50, un atacante puede gastar los 100 originales Y los 50 nuevos.

**Mitigacion**: `forceApprove()` de OZ v5 (reemplaza `safeApprove`):

```solidity
using SafeERC20 for IERC20;

// OZ v5: forceApprove sets to 0 first, then to new value
usdc.forceApprove(spender, newAmount);
```

**CryptoDuels**: Los jugadores hacen `approve(vault, amount)` antes de `deposit()`. Usamos exact approval (no unlimited) para minimizar riesgo.

### SafeERC20 Patterns (OZ v5)

```solidity
using SafeERC20 for IERC20;

// Siempre usar safe wrappers — revierte si la transferencia falla
usdc.safeTransfer(recipient, amount);
usdc.safeTransferFrom(sender, address(this), amount);

// forceApprove para evitar race condition (reemplaza safeApprove deprecated)
usdc.forceApprove(spender, amount);
```

**Porque**: Algunos ERC-20 no retornan `bool` en `transfer()` (USDT). `safeTransfer` maneja ambos casos.

### USDC Blacklist

USDC tiene una funcion `blacklist(address)` que bloquea transferencias a/desde una direccion.

**Impacto CryptoDuels**: Si un jugador es blacklisted:
- `deposit()` falla (transferFrom reverts)
- `withdraw()` falla (transfer reverts)
- Fondos quedan atrapados en el contrato

**Mitigacion**: Mecanismo admin de emergency withdrawal a otra direccion (post-MVP). Monitoreo off-chain de blacklist events.

### Fee-on-Transfer y Rebasing Tokens

**USDC NO tiene** fee-on-transfer ni rebasing. Pero si alguna vez se integra otro token:

```solidity
// Pattern defensivo: verificar balance real recibido
uint256 balBefore = token.balanceOf(address(this));
token.safeTransferFrom(sender, address(this), amount);
uint256 received = token.balanceOf(address(this)) - balBefore;
// Usar 'received', no 'amount'
```

**CryptoDuels**: No necesario para USDC. Documentado como referencia.

## Threat Model — CryptoDuels

```
                    ┌─────────────┐
                    │  Frontend   │
                    │  (Next.js)  │
                    └──────┬──────┘
                           │ SIWE Auth
                    ┌──────▼──────┐
                    │   Worker    │ ← Matchmaking, nonce queue
                    │  (Node.js)  │
                    └──────┬──────┘
                           │ Operator TX
┌──────────┐       ┌──────▼──────┐       ┌──────────────┐
│  Player  │──TX──▶│   Vault     │◀─VRF─▶│ VRF Coord.   │
│  Wallet  │       │  (Proxy)    │       │ (Hardcoded)  │
└──────────┘       └──────┬──────┘       └──────────────┘
                          │
                   ┌──────▼──────┐
                   │   USDC      │
                   │  (ERC-20)   │
                   └─────────────┘
```

### Superficies de Ataque

| Vector | Severidad | Mitigacion |
|--------|-----------|-----------|
| Operator wallet compromise | **CRITICA** | Multisig, rate-limit on-chain, max duel amount per block |
| VRF manipulation | Imposible | Coordinator hardcoded, prueba criptografica, no influence on seed |
| USDC depeg / blacklist | **ALTA** | Pause mechanism, emergency admin withdrawal |
| Storage collision en upgrade | **ALTA** | Append-only, `__gap`, CI test de layout |
| Reentrancy en withdraw | **ALTA** | nonReentrant + CEI (ver `solidity-ronin`) |
| Front-running createDuel | **MEDIA** | Nonce queue, operator-only, timeout en cancel |
| Griefing via many duels | **MEDIA** | `inDuel` guard: 1 duel por jugador maximo |
| Integer overflow en fees | **BAJA** | Solidity 0.8 checked math, unchecked solo donde probado |
| Proxy admin takeover | **CRITICA** | Gnosis Safe multisig, timelock en mainnet |

### Invariantes de Seguridad (complementa `solidity-ronin`)

Ademas de los invariantes basicos en `solidity-ronin`, verificar:

1. **No self-upgrade sin multisig**: `_authorizeUpgrade` requiere DEFAULT_ADMIN_ROLE (= multisig)
2. **No new roles sin admin**: Solo DEFAULT_ADMIN_ROLE puede `grantRole`
3. **Operator acotado**: OPERATOR_ROLE solo puede `createDuel`, no `withdraw`, no `upgrade`, no `pause`
4. **VRF unico**: Solo el coordinator address (immutable) puede triggear `rawFulfillRandomSeed`
5. **Fee caps**: `feeBps <= MAX_FEE_BPS` (e.g., 1000 = 10%) — hardcoded upper bound

## Auditoria y Tooling

### Pipeline de Seguridad

```
1. Threat Model    → Identificar superficies de ataque (este documento)
2. Static Analysis → Slither 0.11.x (automatico, CI) + Aderyn (segunda pasada)
3. Upgradeability  → slither-check-upgradeability (incluye check del Ronin hack vector)
4. Symbolic Exec   → Mythril (deep bugs, mas lento) + Halmos v0.3 (invariant formal)
5. Fuzzing         → Echidna / Foundry (invariant testing)
6. Manual Review   → Checklist de 15 items (abajo)
7. Pre-audit Pkg   → Preparar para auditores externos
```

### Static Analysis — Slither

**Version actual: 0.11.5** (Ene 2026). Requiere **Python 3.10+**.

```bash
# Instalar via uv (recomendado — 10-100x más rápido que pip)
uv tool install slither-analyzer

# Ejecutar sin instalar
uvx --from slither-analyzer slither <target>

# Instalar via pip (alternativa)
pip3 install slither-analyzer

# Ejecutar (desde directorio contracts/)
slither . --config-file slither.config.json

# Filtrar falsos positivos
slither . --exclude naming-convention,solc-version --filter-paths "node_modules"

# Incluir detector específico aunque esté excluido por severidad
slither . --include-detectors unused-import

# Output detallado
slither . --print human-summary
slither . --print contract-summary

# Ver todos los entry points externos (nuevo printer)
slither . --print entry-points

# Verificar upgradeability (incluye check para el bug del Ronin hack)
slither-check-upgradeability . CryptoDuelsVault

# Como pre-commit hook (nuevo en 0.11.x)
# Agregar a .pre-commit-config.yaml
```

**Config minima** (`slither.config.json`):
```json
{
  "filter_paths": ["node_modules", "lib"],
  "exclude_informational": true,
  "exclude_low": false,
  "solc_remaps": [
    "@openzeppelin/=node_modules/@openzeppelin/"
  ]
}
```

**Novedades 0.11.x relevantes**:
- `--include-detectors` — fuerza un detector específico aunque esté excluido por `--exclude-low` etc.
- `--detect unused-import` — nuevo detector de imports sin usar
- `--print entry-points` — lista todos los entry points externos que modifican estado
- `slither-check-upgradeability` ahora incluye check para el vector que causó el **hack de Ronin** — ejecutar siempre en contratos UUPS
- Soporte para custom errors en `require()` (sin falsos positivos)

### Static Analysis — Aderyn (Cyfrin)

Rust-based static analyzer. Complementa Slither con un enfoque diferente y output en Markdown.

```bash
# Instalar
cargo install aderyn

# Ejecutar (desde contracts/)
aderyn .

# Output en JSON para CI
aderyn . --output report.json
```

**Cuándo usar**: Como segunda pasada después de Slither. Detecta issues que Slither puede perder (y viceversa). Compatible con Hardhat y Foundry. Promedio <1s por contrato.

**Limitación**: Solo ~1/5 vulnerabilities fáciles en benchmarks independientes — muchos falsos positivos. Usar como señal adicional, no reemplaza Slither.

### Formal Verification — Halmos (a16z)

Symbolic testing tool. Reutiliza los tests de Foundry como especificaciones formales.

```bash
# Instalar
pip install halmos

# Ejecutar invariant testing simbólico
halmos --contract VaultInvariantTest
```

**v0.3.0 novedades**: stateful invariant testing built-in, generación automática de calldata simbólico, snapshot state tracking (skip paths que no cambian estado).

**Cuándo usar**: Post-Echidna, para verificación formal de invariantes críticos (contabilidad, reentrancy). Pre-audit mainnet.

### Fuzzing — Echidna

```yaml
# echidna.yaml
testMode: assertion
testLimit: 50000
corpusDir: corpus
deployer: "0x1000000000000000000000000000000000000000"
sender: ["0x2000000000000000000000000000000000000000", "0x3000000000000000000000000000000000000000"]
```

**Invariant test para CryptoDuels**:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CryptoDuelsVault} from "../src/CryptoDuelsVault.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract VaultInvariantTest {
    CryptoDuelsVault vault;
    IERC20 usdc;

    // Echidna calls this after every sequence
    function echidna_balance_invariant() public view returns (bool) {
        uint256 contractBalance = usdc.balanceOf(address(vault));
        // sum(balances) + sum(escrows) == contractBalance
        // (simplified — real impl needs to iterate or track totals)
        return contractBalance >= 0; // placeholder: implement actual sum
    }

    function echidna_no_double_duel() public view returns (bool) {
        // No player should be in two duels at once
        // Verified by inDuel mapping
        return true; // placeholder: implement actual check
    }
}
```

### Manual Review Checklist (15 items)

Pre-audit, verificar manualmente:

- [ ] 1. Todos los external/public tienen access control apropiado
- [ ] 2. CEI pattern en todas las funciones con external calls
- [ ] 3. `nonReentrant` en `withdraw()`, `cancelDuel()`, VRF callback
- [ ] 4. `_disableInitializers()` en constructor de implementation
- [ ] 5. `__gap` arrays en todos los contratos base
- [ ] 6. `SafeERC20` para todas las operaciones de token
- [ ] 7. No arithmetic sin checked (o `unchecked` justificado)
- [ ] 8. Custom errors (no require strings)
- [ ] 9. Events emitidos para todos los cambios de estado
- [ ] 10. No hardcoded addresses (excepto USDC y VRF en deploy)
- [ ] 11. `withdraw()` y `cancelDuel()` no pausables
- [ ] 12. Fee wallets inmutables verificadas en `initialize()`
- [ ] 13. Invariante contable: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`
- [ ] 14. VRF callback verifica `duel.status == ACTIVE`
- [ ] 15. Upgrade test: deploy v1, upgrade to v2, verify state preserved

> **Deep dive**: [references/audit-tooling.md](references/audit-tooling.md) — Mythril, Foundry fuzzing, pre-audit package, comparativa herramientas 2026.

## Reference Map

| File | When to read |
|------|-------------|
| [references/attack-patterns.md](references/attack-patterns.md) | Analyzing specific attack vectors, writing exploit tests, reviewing for vulnerabilities |
| [references/upgrade-security.md](references/upgrade-security.md) | Writing upgrade scripts, reviewing proxy security, preparing for upgrade audit |
| [references/audit-tooling.md](references/audit-tooling.md) | Setting up Slither/Mythril/Echidna, preparing pre-audit package, running security CI |

## Gotchas — Errores Comunes en Security Reviews

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Revisar solo el contrato sin verificar el deploy script | Initializer no llamado, proxy sin owner | Siempre revisar `deploy/` junto con `.sol` |
| 2 | Asumir que `msg.sender` en VRF callback es el jugador | Es el VRF coordinator, no el user | Check: callback solo debe llamar lógica interna |
| 3 | No verificar que `USDC.approve` usa monto exacto | Approval infinito = riesgo si contrato comprometido | ALWAYS exact approval, NEVER `type(uint256).max` |
| 4 | Ignorar re-entrancy en funciones view | Views llamadas en mid-transaction ven estado dirty | No depender de views para decisiones críticas en misma tx |
| 5 | No testear `cancelDuel` + `withdraw` durante pausa | Deben funcionar SIEMPRE, incluso pausado | Test explícito: pause → cancel → withdraw |

## Project Docs (source of truth)

| Doc | Content |
|-----|---------|
| `docs/SECURITY.md` | Invariantes, edge cases, audit checklist |
| `docs/SPEC.md` | Full contract spec, functions, structs, events |
| `docs/RONIN.md` | Ronin ecosystem, VRF, addresses |
