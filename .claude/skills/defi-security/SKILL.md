---
name: contract-security
description: >-
  DeFi security patterns, attack vectors, audit tooling, and audit preparation
  for CryptoDuels smart contracts. Use when reviewing security, analyzing
  vulnerabilities, preparing external audits, or hardening contracts.
  Triggers on security, audit, vulnerability, reentrancy, flash loan, upgrade,
  proxy, SafeERC20, approval, Slither, Mythril, Echidna, fuzzing, exploit,
  attack, threat model, OWASP, sandwich, front-running, MEV, griefing, oracle
  manipulation, storage collision, blacklist, NatSpec, audit firm, audit prep,
  pre-audit, remediation, audit scope.
trigger: "cuando revises seguridad, analices vulnerabilidades, prepares auditorias, endurezcas contratos, o prepares el proyecto para auditoria externa"
scope: contracts
auto_invoke:
  - "revisar seguridad de contratos"
  - "analizar vulnerabilidades DeFi"
  - "preparar auditoria"
  - "hardening de smart contracts"
  - "ejecutar Slither/Mythril/Echidna"
  - "Preparing contracts for external security audit"
  - "Writing NatSpec documentation for audit"
  - "Running pre-audit automated security checks"
  - "Selecting audit firm and defining scope"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "contracts/**/*.sol"
    - "**/test/**security*"
    - "**/audit*"
    - "**/docs/SECURITY.md"
    - "**/.slither*"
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
> - `references/audit-tooling.md` — load only when setting up or running Slither/Mythril/Echidna/Medusa
> - `references/upgrade-security.md` — load only when reviewing UUPS upgrade security
> - `references/audit-prep.md` — load only when preparing the documentation package for external audit engagement
> - `references/2025-2026-incidents.md` — load only when discussing recent hacks, EIP-7702, or Ronin OP Stack security
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Contract Security — CryptoDuels

> **Verificado**: 2026-05-29 — Refresh Q2 2026 patch 1 (OZ `ReentrancyGuardTransient` desde `@openzeppelin/contracts` directamente — la variante upgradeable NO existe ni existirá; Ronin OP Stack post-migración: puente canónico vacío, sin proof system permisionless, DA risk EigenDA; AI-assisted exploit acceleration: $1.22 por scan, >50% exploits de 2025 replicables con AI; Verus bridge $11M may-2026).
> **Scope**: DeFi attack vectors, upgrade security, token security, threat model, audit tooling, and audit preparation.
> **NO duplica**: CEI pattern, invariantes, inDuel guard, late VRF callback, fee calculation (ver `solidity-ronin`); VRF native pricing ≥21 gwei (ver `deploy-ronin`); Ronin L2 hardfork 12-may-2026 (ver `deploy-ronin`); EIP-7702 cheatcodes Foundry (ver `foundry-fuzz-testing`); Slither/Aderyn/Echidna→Medusa/Halmos toolchain (ver skills hermanas).

## 2026 Threat Landscape Summary

- **Q1 2026**: ~$165M / 35 incidentes DeFi-only (DefiLlama). Abril fue el mes más hackeado de la historia: $606M en 30 eventos — superó todo Q1 por 3.7x. **Drift Protocol $285M (1-abr)** vía social engineering + Solana durable nonces (TX pre-firmadas, atribuido DPRK). **Kelp DAO $292M (19-abr)** vía bridge LayerZero — mayor exploit del año. **Acumulado enero-mayo: $840M+**.
- **Bybit $1.4B (feb 2025)**: Safe{Wallet} UI compromised; signers blind-signed `delegatecall`. Lesson: verify raw TX data offline, monitorizar `delegatecall`.
- **EIP-7702 (Pectra, may 2025)**: 2-3M delegations/día en EVM chains. Rompe `tx.origin`/`isContract()`. **CryptoDuels impact**: LOW directo, ALTO indirecto vía frontend wallet phishing (usuario delega, atacante drena tras `withdraw()` legítimo).
- **Intent-based / cross-chain (2026)**: liquidity exhaustion contra ERC-7683 bridges (Across, deBridge, UniswapX). **CryptoDuels impact**: NULA single-chain Ronin. Re-evaluar post-MVP.
- **Ronin OP Stack completado 12-may-2026**: EIP-1153 (TSTORE/TLOAD) activo. Tres riesgos residuales post-migración (L2Beat): (1) puente canónico OP Stack desplegado pero **vacío** — fondos siguen en Chainlink CCIP TokenPools + legacy MainchainGateway; (2) sin proof system permisionless (un único proposer puede finalizar estado inválido); (3) EigenDA data roots no verificados on-chain. Impacto en CryptoDuels: finality/availability assumptions de `deposit()`/`withdraw()` — no afecta código del vault. Ver `references/2025-2026-incidents.md`.
- **AI-assisted exploit acceleration (2026)**: a16z demostró que agentes AI detectan vulnerabilidades en el 100% de 20 exploits reales analizados. Coste de scan exhaustivo: ~$1.22 en tokens. >50% de exploits de 2025 replicables autónomamente. Implicación CryptoDuels: auditoría puntual ya no es suficiente — añadir AI-assisted scanning continuo en CI/CD. Proyectos pequeños ahora objetivo prioritario porque son blancos más fáciles que blue-chips. Fuente: [a16z](https://cryptobriefing.com/a16z-ai-agents-defi-security/) · [OZ founder warning](https://www.cryptotimes.io/2026/05/27/all-of-defi-is-unsafe-openzeppelin-founder-sounds-alarm-on-ai-exploits/) (may 2026).
- **Off-chain dominan**: 80.5% fondos robados 2024-2025 = compromised accounts, supply chain, UI/social. Smart contract bugs ya NO son #1 vector.
- **Audit landscape**: Cyfrin/OZ/ToB/ChainSecurity ofrecen formal verification (Certora, Halmos) pre-audit. Dual-audit (private + contest) estándar 2026 para high-TVL.

> **Deep dive**: [references/2025-2026-incidents.md](references/2025-2026-incidents.md)

## OWASP Smart Contract Top 10 (2026)

**Edición 2026** publicada en febrero 2026 (CredShields + OWASP SCS). Basada en 122 incidentes con $905.4M en pérdidas 2025. **Cambio clave: Reentrancy cae de #2 a #8; Proxy Safety entra como nueva categoría #10.** ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/))

| # | Categoria (2026) | Cambio vs 2025 | Relevancia CryptoDuels |
|---|-----------|---------------|----------------------|
| SC01 | Access Control Vulnerabilities | = Sin cambio | **ALTA** — OPERATOR_ROLE, DEFAULT_ADMIN_ROLE, _authorizeUpgrade |
| SC02 | Business Logic Vulnerabilities | ↑ Sube (era Logic Errors #3) | **ALTA** — fee math, game resolution, status transitions |
| SC03 | Oracle Integration | ↓ Baja (era Price #2) | Baja — sin oracles de precio |
| SC04 | Flash Loan Resilience | ↑ Sube (era #7) | Baja — VRF async bloquea flash loans en mismo bloque |
| SC05 | Input Validation | = Similar | **MEDIA** — tier validation, zero-address checks |
| SC06 | External Call Safety | = Similar | **MEDIA** — SafeERC20 mitiga, pero VRF call needs care |
| SC07 | Arithmetic (Precision/Rounding) | Reordenado | Baja — Solidity 0.8.28 checked math; cuidado en fee rounding |
| SC08 | Reentrancy | ↓ Baja (#2→#8) | **ALTA** — withdraw(), VRF callback; CEI + nonReentrant aplicado |
| SC09 | Overflow/Underflow | = Similar | Baja — Solidity 0.8.28 checked math por defecto |
| SC10 | Proxy & Upgradeability Safety | ✨ NUEVA categoría | **ALTA** — UUPS vault; storage layout, _authorizeUpgrade, _disableInitializers |

## Ataques DeFi Clasicos

### 1. Reentrancy (Cross-function, Cross-contract, Read-only)

**Relevancia CryptoDuels**: `withdraw()` transfiere USDC externamente.

**Mitigacion**:
```solidity
// Ya aplicado en CryptoDuelsVault:
// 1. ReentrancyGuardUpgradeable en withdraw() y _fulfillRandomSeed()
// 2. CEI pattern: actualizar balances ANTES de safeTransfer
// 3. OZ v5.1+: ReentrancyGuardTransient (EIP-1153) — ~97% menos gas (~200 gas vs 7100).
//    Ronin OP Stack (completado 12-may-2026) incluye Ecotone → EIP-1153 activo.
//    CORRECCIÓN: OZ NO publica ReentrancyGuardTransientUpgradeable — el guard es sin estado
//    (usa TLOAD/TSTORE, no persiste en storage), por lo que la variante base es safe en upgradeable.
//    Migrar usando: import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
```

### 2. Flash Loan Amplification

**Relevancia CryptoDuels**: **BAJA**. No hay pools de liquidez, no hay precios on-chain. Un flash loan no puede inflar `balances[attacker]` porque `deposit()` requiere `safeTransferFrom` real.

### 3. Oracle Manipulation

**Relevancia CryptoDuels**: **NULA**. No usamos oracles de precio. El VRF coordinator es el unico "oracle" y es hardcoded + verificado criptograficamente.

### 4. Front-running / MEV / Sandwich

**Relevancia CryptoDuels**: **MEDIA**.
- `deposit()` / `withdraw()`: No manipulables
- `createDuel()`: Solo el operator puede llamar
- VRF callback: Solo el coordinator puede llamar, no front-runnable

**Mitigacion**: Operator usa nonce queue con gas competitivo.

### 5. Griefing (DoS via Revert)

**Relevancia CryptoDuels**: **MEDIA**.

**Mitigacion**:
```solidity
// Pull pattern para retiros (ya implementado)
function withdraw(uint256 amount) external nonReentrant {
    if (balances[msg.sender] < amount) revert InsufficientBalance(...);
    balances[msg.sender] -= amount;
    usdc.safeTransfer(msg.sender, amount);
}

// Batch operations: limitar iteraciones
function batchCancel(uint256[] calldata duelIds) external {
    if (duelIds.length > 50) revert BatchTooLarge();
}
```

> **Deep dive**: [references/attack-patterns.md](references/attack-patterns.md)

## Seguridad de Upgrades UUPS

CryptoDuelsVault usa UUPS proxy via `hardhat-deploy`. Las 6 vulnerabilidades criticas:

### 1. Uninitialized Implementation

```solidity
/// @custom:oz-upgrades-unsafe-allow constructor
constructor(address vrfCoordinator) VRFConsumer(vrfCoordinator) {
    _disableInitializers(); // CRITICO: bloquea initialize() en la implementation
}
```

### 2. Storage Layout Collision

- Append-only: nuevas variables al final
- `__gap` arrays en contratos base para reservar slots
- Usar EIP-7201 (namespaced storage) para contratos complejos

```solidity
uint256[50] private __gap;
```

### 3. Missing _authorizeUpgrade Guards

```solidity
function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
```

### 4–6. Upgrade Bricking, Dangerous delegatecall, Admin Key Compromise

- Siempre heredar `UUPSUpgradeable` — test automatizado verifica upgradeability
- No hacer `delegatecall` a direcciones arbitrarias
- Gnosis Safe multisig (2-of-3 minimo) + Timelock en mainnet para upgrades

> **Deep dive**: [references/upgrade-security.md](references/upgrade-security.md)

## Seguridad ERC-20 / Token

### Approval Race Condition

```solidity
// OZ v5: forceApprove sets to 0 first, then to new value
using SafeERC20 for IERC20;
usdc.forceApprove(spender, newAmount);
```

### SafeERC20 Patterns (OZ v5)

```solidity
using SafeERC20 for IERC20;
usdc.safeTransfer(recipient, amount);
usdc.safeTransferFrom(sender, address(this), amount);
usdc.forceApprove(spender, amount);
```

### USDC Blacklist Impact Analysis

**Scenario**: Player deposits USDC, gets blacklisted by Circle, cannot withdraw.

**Impact**: That player's funds are stuck in the Vault contract forever. Other players unaffected (pull pattern).

**Decision: ACCEPTED RISK.** Rationale:
1. CryptoDuels cannot control Circle's blacklist decisions
2. Pull pattern ensures one blacklisted player doesn't block others
3. "Withdraw to alternate address" feature is complex and introduces its own attack surface
4. Circle blacklists are rare (~200 addresses globally) and target sanctioned entities, not gamers

**Document in audit package as "known limitation".**

**Monitor**: Subscribe to USDC `Blacklisted(address)` event on Ronin to detect if any deposited player is affected.

## Threat Model — CryptoDuels

| Vector | Severidad | Mitigacion |
|--------|-----------|-----------|
| Operator wallet compromise | **CRITICA** | Multisig, rate-limit on-chain, max duel amount per block |
| Safe{Wallet} UI/infra compromise | **CRITICA** | Verify raw TX data on signing device, monitor `delegatecall` events (Bybit lesson) |
| VRF manipulation | Imposible | Coordinator hardcoded, prueba criptografica |
| USDC depeg / blacklist | **ALTA** | Pause mechanism, emergency admin withdrawal |
| Storage collision en upgrade | **ALTA** | Append-only, `__gap`, CI test de layout |
| Reentrancy en withdraw | **ALTA** | nonReentrant + CEI |
| Front-running createDuel | **MEDIA** | Nonce queue, operator-only, timeout en cancel |
| Griefing via many duels | **MEDIA** | `inDuel` guard: 1 duel por jugador maximo |
| Off-chain supply chain attack | **MEDIA** | Pin dependencies, SBOM, audit CI/CD pipeline |
| Integer overflow en fees | **BAJA** | Solidity 0.8 checked math |
| Proxy admin takeover | **CRITICA** | Gnosis Safe multisig, timelock en mainnet |
| Ronin OP Stack post-migración | **MEDIA** | Puente canónico vacío, EigenDA DA sin verificar on-chain, sin proof system permisionless — afecta finality assumptions. Re-verificar VRF, gas model, endpoints. |
| AI-assisted exploit scanning | **MEDIA** | Proyectos pequeños ahora objetivo prioritario. Añadir AI-scanning en CI + Semgrep + Slither. Auditoría puntual no suficiente. |
| Pre-signed admin TX (Drift-style) | **ALTA** | Safe proposals con expiración corta (<24h), decode obligatorio antes de firmar, alerta en Sentry si TX pendiente >12h |
| EIP-7702 frontend phishing | **MEDIA** | Frontend NUNCA solicita autorización 7702; warning prominente si wallet de usuario muestra 7702 delegation activa |

### Invariantes de Seguridad

1. **No self-upgrade sin multisig**: `_authorizeUpgrade` requiere DEFAULT_ADMIN_ROLE
2. **No new roles sin admin**: Solo DEFAULT_ADMIN_ROLE puede `grantRole`
3. **Operator acotado**: OPERATOR_ROLE solo puede `createDuel`, no `withdraw`, no `upgrade`, no `pause`
4. **VRF unico**: Solo el coordinator address (immutable) puede triggear `rawFulfillRandomSeed`
5. **Fee caps**: `feeBps <= MAX_FEE_BPS` — hardcoded upper bound

## Auditoria y Tooling

### Pipeline de Seguridad (2026)

```
1. Threat Model    → Identificar superficies de ataque (este documento)
2. Static Analysis → Slither (CI, 94 detectors) + Aderyn (segunda pasada)
3. Upgradeability  → slither-check-upgradeability
4. Symbolic Exec   → Mythril + Halmos (bounded model checking)
5. Fuzzing         → Echidna + Medusa (parallel) / Foundry (invariant testing)
6. Formal Verif    → Certora Prover (pre-mainnet, critical paths)
7. Manual Review   → Checklist de 17 items (abajo)
8. Pre-audit Pkg   → Documentacion para auditores externos
```

**Multi-tool detection**: Single tool = 40-60% vuln detection. 3+ tools = 75-90% detection rate. **2026: Medusa supera a Echidna en campañas paralelas** — usar Medusa para fuzzing nightly profundo; Echidna para invariantes targeted; Foundry fuzz en CI.

### Static Analysis — Slither

**Version actual: 0.11.5** (enero 2026) — 94+ built-in detectors (requiere Python 3.10+). v0.11.3 añadió 7 detectores nuevos, soporte para transient storage y custom errors en `require`. v0.11.5 corrige soporte Unicode y añade call stack info en salida de detectores.

```bash
# Instalar via uv (recomendado)
uv tool install slither-analyzer

# Ejecutar (desde directorio contracts/)
slither . --config-file slither.config.json

# Verificar upgradeability (incluye check para el bug del Ronin hack)
slither-check-upgradeability . CryptoDuelsVault

# Output detallado
slither . --print human-summary
slither . --print entry-points
```

**Config minima** (`slither.config.json`):
```json
{
  "filter_paths": ["node_modules", "lib"],
  "exclude_informational": true,
  "exclude_low": false,
  "solc_remaps": ["@openzeppelin/=node_modules/@openzeppelin/"]
}
```

### Static Analysis — Aderyn (Cyfrin)

```bash
cargo install aderyn
aderyn .  # desde contracts/
aderyn . --output report.json
```

Complementa Slither con enfoque Rust-based, menor tasa de falsos positivos. Usar como señal adicional.

### Formal Verification — Halmos (a16z) + Certora

```bash
pip install halmos
halmos --contract VaultInvariantTest
```

**Halmos**: Symbolic testing via bounded model checking. Bridges gap between unit tests and formal specs. Usar post-fuzzing para verificar invariantes criticos.

**Certora Prover**: Industry-standard formal verification. Mathematically proves properties hold for ALL possible inputs. Consider for pre-mainnet verification of accounting invariant and fee bounds. Higher cost but strongest guarantee.

### Fuzzing — Echidna + Medusa

```yaml
# echidna.yaml
testMode: assertion
testLimit: 50000
corpusDir: corpus
```

**Medusa** (Trail of Bits): Go-based parallel fuzzer, alternative to Echidna. Faster on multi-core machines. Install: `go install github.com/crytic/medusa@latest`.

```solidity
contract VaultInvariantTest {
    function echidna_balance_invariant() public view returns (bool) {
        uint256 contractBalance = usdc.balanceOf(address(vault));
        return contractBalance >= 0; // placeholder: implement actual sum
    }
}
```

> **Deep dive checklist (17 items)**: [references/audit-prep.md — Manual Review Checklist](references/audit-prep.md)

> **Deep dive tooling**: [references/audit-tooling.md](references/audit-tooling.md)

## Audit Preparation

### Why Audit

CryptoDuels holds user USDC in escrow on-chain. The $625M Ronin Bridge hack (2022) and $3.35B stolen across Web3 in 2025 illustrate what one unreviewed bug costs. This is non-negotiable before mainnet deployment.

### Audit Timeline

```
Pre-audit prep (2–4 weeks) → Engagement (1–2 weeks) → Audit (2–6 weeks) → Post-audit (1–2 weeks) → Deploy
```

Total: **8–14 weeks minimum**. Top-tier firms have 2–3 month waiting lists — start engagement **before code is 100% complete**.

### Documentation Package

| Document | Location | Status needed |
|---|---|---|
| NatSpec on all public/external functions | `contracts/src/*.sol` | All functions annotated |
| Architecture overview | `docs/ARCHITECTURE.md` | Keep updated |
| Security invariants | `docs/SECURITY.md` | All invariants listed |
| Threat model | `docs/THREAT-MODEL.md` | Create before engagement |
| Known issues / accepted risks | `docs/SECURITY.md` | Documented with rationale |
| Test suite + coverage report | `contracts/test/` | >90% line coverage |

### NatSpec Standards

```solidity
/// @notice Deposit USDC into the vault. Caller's balance is credited.
/// @dev Uses exact approval pattern — caller must approve for exactly `amount`.
/// @param amount Amount of USDC (6 decimals) to deposit.
/// @custom:security No reentrancy risk — state updated before transfer.
function deposit(uint256 amount) external nonReentrant whenNotPaused {
```

### Scope Definition

| Contract | Purpose | Est. nSLOC |
|---|---|---|
| `Vault.sol` | Deposits, escrows, fees, withdrawals | ~300 |
| `GameResolver.sol` | VRF callback, seed→result mapping | ~150 |
| `interfaces/IVault.sol` | Public interface | ~40 |
| `interfaces/IGameResolver.sol` | Public interface | ~30 |

**Out-of-scope**: OpenZeppelin contracts, Ronin VRF oracle, Frontend/Backend/WebSocket

### Audit Firm Selection

| Firm | Model | Est. price (our scope) | Timeline |
|---|---|---|---|
| **Cyfrin** | Private audit | $15K–$35K | 2–4 weeks |
| **Sherlock** | Competitive contest | $20K–$50K prize pool | 2–3 weeks |
| **Code4rena** | Competitive contest | $15K–$40K prize pool | 1–2 weeks |
| **Hacken** | Private audit | $10K–$30K | 2–4 weeks |
| OpenZeppelin | Private audit | $60K–$150K | 4–8 weeks |

**Recommendation**: Cyfrin or Sherlock/Code4rena contest. ~520 nSLOC of standard EVM patterns — contest breadth finds more issues per dollar.

### Post-Audit Remediation

| Severity | Required response |
|---|---|
| **Critical** | Fix before re-review. No exceptions. |
| **High** | Fix before re-review. |
| **Medium** | Fix or formally acknowledge with documented rationale. |
| **Low** | Fix or acknowledge. |
| **Informational** | Address at discretion. |

**Per-finding workflow**: Reproduce PoC → Fix in dedicated branch → Add test → Link PR to finding → Submit for re-review

> **Deep dive**: [references/audit-prep.md](references/audit-prep.md) — Full engagement process, NatSpec templates, audit-ready repo structure

## Real-World Hack Lessons

| Hack | Loss | Root Cause | CryptoDuels Lesson |
|------|------|------------|-------------------|
| **Drift (Apr 2026)** | $285M | Pre-signed TXs via durable nonces + social engineering | Safe proposals con expiración <24h, decode obligatorio offline, two-eyes verbal antes de firmar |
| **Kelp DAO (Apr 2026)** | $292M | LayerZero bridge drained; single-DVN config | Si añadimos cross-chain post-MVP: NO usar bridges custodiados, mínimo multi-DVN |
| **Verus-ETH bridge (may 2026)** | ~$11M | Validation flaw — bridge liberó ETH sin confirmar respaldo en Verus | Single-chain Ronin elimina este vector. Confirma: cross-chain = riesgo estructural |
| **Bybit (Feb 2025)** | $1.4B | Safe{Wallet} UI compromised; blind-signed `delegatecall` | NEVER trust UI alone. Verify raw TX data on device. No arbitrary `delegatecall` |
| **Ronin Bridge (2022)** | $625M | Operator key SPOF | Rate limits on-chain (`maxDuelsPerHour`, `maxUSDCPerHour`). Timelock post-MVP |
| **Nomad Bridge (2022)** | $190M | Upgrade corrupted storage root | Invariant check post-upgrade: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` |
| **Euler (2023)** | $197M | Donation sin health check | Verify accounting invariant en CADA función que mueva fondos |
| **Curve (2023)** | $70M | Vyper compiler bug rompió reentrancy guard | NO rely solo en `ReentrancyGuard` — CEI pattern como defense in depth |

## VRF Front-Running Prevention

1. **`cancelDuel()` MUST verify `duel.vrfRequestId == 0`** — once VRF is requested, the duel is irreversible. A cancel after VRF request would leave the VRF callback orphaned (funds stuck in escrow).
2. **VRF callback MUST verify `duel.status == ACTIVE`** — late callbacks silently return (`return`, not `revert`). This makes callbacks idempotent and prevents double-resolution.
3. **Operator cannot choose WHEN to process callback** — the VRF coordinator calls `rawFulfillRandomSeed` directly. The operator has no front-running window on the result.

## Fee-on-Transfer Defense Pattern

USDC currently has NO fee-on-transfer. But if USDC upgrades its proxy (it is a proxy contract), behavior could change silently.

**Defensive pattern**: in `deposit()`, compare `USDC.balanceOf(address(this))` before and after `transferFrom`. Use actual received amount, not the requested amount:

```solidity
// Defense against fee-on-transfer tokens
uint256 balanceBefore = usdc.balanceOf(address(this));
usdc.safeTransferFrom(msg.sender, address(this), amount);
uint256 actualReceived = usdc.balanceOf(address(this)) - balanceBefore;
balances[msg.sender] += actualReceived; // NOT += amount
```

This is standard practice for DeFi protocols that accept arbitrary ERC-20s. For CryptoDuels (USDC-only): **acceptable to skip for MVP** if documented as assumption in `docs/SECURITY.md`. Implement if accepting multiple tokens post-MVP.

**Cross-ref**: `on-chain-event-listener` skill -- USDC Proxy Upgrade Monitoring -- subscribe to `Upgraded` events on the USDC proxy to detect implementation changes early.

## USDC Pause Risk

Circle can pause USDC globally via `pause()` on the token contract. If paused:
- **No transfers** — `deposit()`, `withdraw()`, and `safeTransfer` all revert.
- **Existing balances are safe** — on-chain state is unaffected; users just can't move funds.
- **Degraded mode**: Worker continues matchmaking but blocks new deposits. Show user notice.
- **Monitor**: Poll `USDC.paused()` state periodically (every 60s). If `true`, enter degraded mode immediately.
- **Recovery**: When unpaused, resume normal operations. No manual intervention needed.

> **Deep dives**: [references/2025-2026-incidents.md](references/2025-2026-incidents.md) (EIP-7702 vectors, Drift post-mortem, off-chain attack patterns) · [references/audit-prep.md](references/audit-prep.md) (pricing 2026, dual-audit recommendation, bug bounty rules, Immunefi setup)

## Gotchas — Errores Comunes

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Revisar solo el contrato sin verificar el deploy script | Initializer no llamado | Siempre revisar `deploy/` junto con `.sol` |
| 2 | Asumir que `msg.sender` en VRF callback es el jugador | Es el VRF coordinator, no el user | Callback solo debe llamar lógica interna |
| 3 | No verificar que `USDC.approve` usa monto exacto | Approval infinito = riesgo | ALWAYS exact approval, NEVER `type(uint256).max` |
| 4 | Ignorar re-entrancy en funciones view | Views llamadas en mid-transaction ven estado dirty | No depender de views para decisiones críticas en misma tx |
| 5 | No testear `cancelDuel` + `withdraw` durante pausa | Deben funcionar SIEMPRE | Test explícito: pause → cancel → withdraw |
| 6 | Auditar código incompleto | Findings se vuelven stale | Esperar 85–90% de completitud |
| 7 | No code freeze durante auditoria | Cambios invalidan findings | Tag commit hash; no cambios durante audit |
| 8 | Publicar auditoría parcial | Destruye confianza | Publicar el reporte completo |

## Reference Map

| File | When to read |
|------|-------------|
| [references/attack-patterns.md](references/attack-patterns.md) | Analyzing specific attack vectors, writing exploit tests |
| [references/upgrade-security.md](references/upgrade-security.md) | Writing upgrade scripts, reviewing proxy security |
| [references/audit-tooling.md](references/audit-tooling.md) | Setting up Slither/Mythril/Echidna/Medusa, preparing pre-audit package |
| [references/audit-prep.md](references/audit-prep.md) | Full audit engagement process, NatSpec templates, firm selection details |
| [references/2025-2026-incidents.md](references/2025-2026-incidents.md) | Bybit hack details, EIP-7702 implications, Ronin OP Stack migration security |
| `docs/SECURITY.md` | Invariants and known risks — share with auditors |
| `docs/ARCHITECTURE.md` | Architecture doc — provide to auditors at kickoff |
| `solidity-testing` skill | Test suite structure, loadFixture, coverage targets |
| `gnosis-safe-multisig` skill | Setting up multisig for upgrade admin before audit |
