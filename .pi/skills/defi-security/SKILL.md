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
    - "**/docs/product/SECURITY.md"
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

> **Verificado**: 2026-11-17 — Foundry v1.9.0 ([release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)): `forge properties` (swarm invariant testing), `forge exploit` (model-assisted bug search), fork reuse (~26×), invariant shrinking (~35×), `vm.storeTransient`/`loadTransient`, gas snapshots regenerate con `new` (dynamic linking via `vm.deployCode`), `--debug` SolDB, `getRecordedLogs` excludes reverted logs, `always_use_create_2_factory` cambia msg.sender; OZ v5.7.0 stable (29-Jul-2026): EIP712 ShortString ≤31 bytes (PR #6631), Create3 (PR #6402), RateLimiter (PR #6490), SimulateCall (PR #6290), Paymaster (PR #6576), `.at()` → `.pos()` (PR #6494), `StorageLayoutUpgradeable` → `ProxyStorageSlot` (PR #6348), Governor events renamed (PR #6582), AccessManager `canCall` fix (PR #6388), ERC721/ERC1155 operator(0x0) restriction (PR #6171), Defender sunset; Slither 0.11.6; Medusa 1.5.1 con `assert*` cheatcodes (PR #806); Echidna v2.4.0 ([release](https://github.com/crytic/echidna/releases/tag/v2.4.0)): `--server` MCP (no SSE), structured JSON args, seed no combina con campaign timeout, `symExecSolverMemory` default 16384 MB, `--test-mode verification`; Solidity 0.8.38 optimizer bug (Yul stale storage/memory knowledge, LOADRESOLVER/EqualStoreEliminator — [release](https://github.com/argotorg/solidity/releases/tag/v0.8.38)); Aderyn 0.6.8 **RETIRED** (2026-11-13, [release](https://github.com/Cyfrin/aderyn/releases)). Verificar periodicamente versiones — ver [Slither releases](https://github.com/crytic/slither/releases), [Echidna releases](https://github.com/crytic/echidna/releases), [Foundry releases](https://github.com/foundry-rs/foundry/releases).
> **Scope**: DeFi attack vectors, upgrade security, token security, threat model, audit tooling, and audit preparation.
> **NO duplica**: CEI pattern, invariantes, inDuel guard, late VRF callback, fee calculation (ver `solidity-ronin`); VRF native pricing >=21 gwei (ver `deploy-ronin`); Ronin L2 hardfork 12-may-2026 (ver `deploy-ronin`); EIP-7702 cheatcodes Foundry (ver `foundry-fuzz-testing`); Slither/Echidna->Medusa/Halmos toolchain (ver `slither-analysis`, `foundry-fuzz-testing`); Aderyn RETIRADO (ver NOTA abajo).

## 2026 Threat Landscape Summary

- **H1 2026**: $100M+ en 12+ incidentes. **Humanity Protocol $36.4M** (Jul 2026) — 7 keys en un laptop, key management roto. **BonkDAO $19.3M** (Jul 2026) — governance attack via token-weighted voting math. **Summer Finance $6M** (Jul 2026) — NAV manipulation via stale asset. **Secret Network $4.67M** (Jun 2026) — bridge IBC contract forked, 2 missing validation checks. **Gravity Bridge $5.4M** (Jun 2026) — token registry poisoning. **SecondFi $2.4M** (Jun 2026) — una linea de codigo faltante revelo private keys.
- **Q1 2026**: **Drift Protocol $285M** (1-abr) via social engineering + Solana durable nonces. **Kelp DAO $292M** (19-abr) via LayerZero bridge — mayor exploit del ano. **Step Finance $40M**, **Truebit $26.4M**.
- **Bybit $1.4B** (feb 2025): Safe{Wallet} UI compromised; signers blind-signed `delegatecall`. Lesson: verify raw TX data offline, monitorizar `delegatecall`.
- **EIP-7702** (Pectra, may 2025): 2-3M delegations/dia en EVM chains. Rompe `tx.origin`/`isContract()`. **CryptoDuels impact**: LOW directo, ALTO indirecto via frontend wallet phishing.
- **Off-chain dominan**: 80.5% fondos robados 2024-2025 = compromised accounts, supply chain, UI/social. Smart contract bugs ya NO son #1 vector.
- **Audit landscape**: Cyfrin/OZ/ToB/ChainSecurity ofrecen formal verification (Certora, Halmos) pre-audit. Dual-audit (private + contest) estandar 2026 para high-TVL.

> **Deep dive**: [references/2025-2026-incidents.md](references/2025-2026-incidents.md)

## OWASP Smart Contract Top 10 (2026)

**Edicion 2026** — publicada por OWASP SCS ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/), verificado 2026-11-10). Basada en 122 incidentes con $905.4M en perdidas 2025. **Cambio clave: Reentrancy cae de #2 a #8; Proxy Safety entra como nueva categoria #10.** ([scs.owasp.org/sctop10](https://scs.owasp.org/sctop10/))

| # | Categoria (2026) | Cambio vs 2025 | Relevancia CryptoDuels |
|---|-----------|---------------|----------------------|
| SC01 | Access Control Vulnerabilities | = Sin cambio | **ALTA** — OPERATOR_ROLE, DEFAULT_ADMIN_ROLE, _authorizeUpgrade |
| SC02 | Business Logic Vulnerabilities | ↑ Sube (era Logic Errors #3) | **ALTA** — fee math, game resolution, status transitions |
| SC03 | Price Oracle Manipulation | ↓ Baja (era Price #2) | Baja — sin oracles de precio |
| SC04 | Flash Loan Resilience | ↑ Sube (era #7) | Baja — VRF async bloquea flash loans en mismo bloque |
| SC05 | Input Validation | = Similar | **MEDIA** — tier validation, zero-address checks |
| SC06 | External Call Safety | = Similar | **MEDIA** — SafeERC20 mitiga, pero VRF call needs care |
| SC07 | Arithmetic (Precision/Rounding) | Reordenado | Baja — Solidity 0.8.28 checked math; cuidado en fee rounding |
| SC08 | Reentrancy | ↓ Baja (#2->8) | **ALTA** — withdraw(), VRF callback; CEI + nonReentrant aplicado |
| SC09 | Overflow/Underflow | = Similar | Baja — Solidity 0.8.28 checked math por defecto |
| SC10 | Proxy & Upgradeability Safety | ✨ NUEVA categoria | **ALTA** — UUPS vault; storage layout, _authorizeUpgrade, _disableInitializers |

## Ataques DeFi Clasicos

### 1. Reentrancy

**Relevancia CryptoDuels**: `withdraw()` transfiere USDC externamente.

**Mitigacion**: CEI pattern + `nonReentrant` en `withdraw()`, VRF callback, `_fulfillRandomSeed()`. Ver [attack-patterns.md](references/attack-patterns.md) para ejemplos detallados.

### 2. Flash Loan Amplification

**Relevancia CryptoDuels**: **BAJA**. No hay pools de liquidez, no hay precios on-chain. VRF callback asincrono impide flash loan en mismo bloque.

### 3. Oracle Manipulation

**Relevancia CryptoDuels**: **NULA**. Sin oracles de precio. VRF coordinator es unico "oracle" y es hardcoded + verificado criptograficamente.

### 4. Front-running / MEV / Sandwich

**Relevancia CryptoDuels**: **MEDIA**. Operator usa nonce queue con gas competitivo. Solo OPERATOR_ROLE puede llamar `createDuel()`.

### 5. Griefing (DoS via Revert)

**Relevancia CryptoDuels**: **MEDIA**. Pull pattern para retiros (ya implementado). Batch operations limitadas a 50 items.

> **Deep dive**: [references/attack-patterns.md](references/attack-patterns.md) — code examples detallados para cada ataque

## Seguridad de Upgrades UUPS

CryptoDuelsVault usa UUPS proxy via `hardhat-deploy`. Las 6 vulnerabilidades criticas:

1. **Uninitialized Implementation**: `_disableInitializers()` en constructor de implementation
2. **Storage Layout Collision**: Append-only + `__gap` arrays. Heredar `UUPSUpgradeable` + layout test en CI.
3. **Missing _authorizeUpgrade Guards**: `onlyRole(DEFAULT_ADMIN_ROLE)` obligatorio. NO permitir `self.authorizeUpgrade()`.
4. **Upgrade Bricking**: Test automatizado en CI que deploya v1 → upgrade a v2 → verifica state preservation.
5. **Dangerous delegatecall**: NEVER user-controlled `delegatecall` (Bybit lesson). Detectar con `controlled-delegatecall` Slither.
6. **Admin Key Compromise**: Gnosis Safe multisig (2-of3 minimo) + Timelock en mainnet. Monitorear `onlyOwner`/`onlyRole` con `slither-check-upgradeability`.

> **Deep dive**: [references/upgrade-security.md](references/upgrade-security.md) — casos reales (Wormhole $326M), layout examples, timelock pattern

## Seguridad ERC-20 / Token

### SafeERC20 Patterns (OZ v5+)

```solidity
using SafeERC20 for IERC20;
usdc.safeTransfer(recipient, amount);
usdc.safeTransferFrom(sender, address(this), amount);
usdc.forceApprove(spender, amount);
// OZ v5.7.0+: tryGetDecimals si el token no reporta decimals (PR #6482)
uint8 decimals = IERC20(token).tryGetDecimals(); // returns uint8, safe even if revert
// OZ v5.7.0+: SimulateCall para pre-validar transacciones on-chain sin mutation (PR #6290)
// (usar via viem simulateContract en frontend/worker)
```

### USDC Blacklist Impact

**Decision: ACCEPTED RISK.** CryptoDuels cannot control Circle's blacklist. Pull pattern ensures one blacklisted player doesn't block others. Monitor `Blacklisted(address)` event on Ronin.

## Threat Model — CryptoDuels

| Vector | Severidad | Mitigacion |
|--------|-----------|-----------|
| Operator wallet compromise | **CRITICA** | Multisig, rate-limit on-chain, max duel amount per block |
| Safe{Wallet} UI/infra compromise | **CRITICA** | Verify raw TX data on signing device, monitor `delegatecall` |
| VRF manipulation | Imposible | Coordinator hardcoded, prueba criptografica |
| USDC depeg / blacklist | **ALTA** | Pull pattern, monitor USDC pause/blacklist events |
| Storage collision en upgrade | **ALTA** | Append-only, `__gap`, CI test de layout |
| Reentrancy en withdraw | **ALTA** | nonReentrant + CEI |
| Proxy admin takeover | **CRITICA** | Gnosis Safe multisig, timelock en mainnet |
| Drift-style pre-signed TX | **ALTA** | Safe proposals expiracion <24h, decode offline, two-eyes verbal |
| EIP-7702 frontend phishing | **MEDIA** | Frontend NUNCA solicita autorizacion 7702; warning prominente |

### Invariantes de Seguridad

1. **No self-upgrade sin multisig**: `_authorizeUpgrade` requiere DEFAULT_ADMIN_ROLE
2. **No new roles sin admin**: Solo DEFAULT_ADMIN_ROLE puede `grantRole`
3. **Operator acotado**: OPERATOR_ROLE solo puede `createDuel`
4. **VRF unico**: Solo el coordinator address (immutable) puede triggear `rawFulfillRandomSeed`
5. **Fee caps**: `feeBps <= MAX_FEE_BPS` — hardcoded upper bound

## Notas de Version OZ Stacked

| Version | Release | Notas Clave | CryptoDuels Impact |
|---------|---------|-------------|-------------------|
| **v5.7.0** (stable) | 29-Jul-2026 | Create3, RateLimiter, SimulateCall, Paymaster, EIP712 ShortString, `.at()`→`.pos()`, Defender sunset | MEDIO — features nuevas documentadas arriba |
| v5.7.0-rc.0 | ~24-Jul-2026 | RC previo a stable | Reemplazado por v5.7.0 |
| v5.6.1 | 21-Jul-2026 | InteroperableAddress overflow fix | LOW — no usa InteroperableAddress |
| v5.6.0 | ~Jul 2026 | BREAKING: Proxy init enforced at deploy | CRITICO — ya documentado abajo |

## OpenZeppelin Breaking Changes — v5.6.0 (CRITICO) — Aplica en v5.7.0+

> v5.7.0 stable mantiene esta breaking change de v5.6.0. **No aplicar upgrade a v5.7.0 si los deploy scripts no inicializan `initialize()` inline.**

**BREAKING**: ERC1967Proxy y TransparentUpgradeableProxy ahora **obligatoriamente deben inicializarse durante la construcción**. El deploy ahora revierte con error `ERC1967ProxyUninitialized` si no hay `initialize()` durante la creación del proxy. ([PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906))

**CryptoDuels impact**: DIRECTO y BLOCKER.

- **hardhat-deploy**: Al usar `UUPSUpgradeable` con `hardhat-deploy`, el deploy script debe invocar `initialize()` **dentro** del deploy, no como paso separado post-deploy. Si `hardhat-deploy` crea el proxy primero y luego llama `initialize()` en una tx separada, ahora **falla**.
- **Ronin constraint**: Solo UUPS permitido. ERC1967Proxy con inicialización post-deploy ya no funciona. El constructor de la implementation debe incluir `initialize()` o el deploy debe usar factory pattern donde `initialize()` se llama concurrente con proxy creation.
- **Verificación**: Si un deploy script de `hardhat-deploy` no inicializa inline, ver que `hardhat-deploy` usa `deployUpgrades` mode que maneja initialization correcta.

```solidity
// OZ v5.6.0: initialize() debe ocurrir durante proxy creation
// NO hacer: deploy proxy → luego llamar initialize() desde tx separada
// HACER: factory pattern con initialize inline
```

## OpenZeppelin v5.7.0 — Stable Release (29-Jul-2026)

**Released 29-Jul-2026**. Full changelog: [github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)

### Breaking Changes

**EIP712 — storage fallback para name/version >31 bytes ELIMINADO** (PR [#6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)):
- Ahora EIP712 usa exclusivamente immutables que sobreviven `delegatecall`/clones
- Nombres/versiones >31 bytes causan revert con `ShortStrings.StringTooLong`
- **CryptoDuels**: NO usa EIP712 directamente, pero si se usa en MVP/post-MVP (permit, signature), `name` debe ser ≤31 chars. `IERC5267` getters (`_EIP712Name()`, `_EIP712Version()`) son view-only.

**Governor — eventos renombrados** (PR [#6582](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6582)):
- `GovernorQueueNotImplemented` → `GovernorProposalQueueingNotRequired`
- `GovernorProposalQueueingFailed` nuevo evento
- **CryptoDuels**: NO usa Governor actualmente. Si se agrega gobernanza post-MVP, adaptar eventos esperados.

**Checkpoints/DoubleEndedQueue/EnumerableMap/EnumerableSet — `.at()` deprecated** (PR [#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)):
- `.at(index)` → `.pos(index)`
- **CryptoDuels**: Revisar si Vault/GameResolver usa `EnumerableSet` o `DoubleEndedQueue`. Si no, no aplica ahora pero documentar para post-MVP.

**AccessManager — `setAuthority` tratado diferente en `canCall`** (PR [#6388](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6388)):
- Previene bypass de `updateAuthority` via `execute`
- **CryptoDuels**: NO usa AccessManager. Si se migra admin a AccessManager post-MVP, aplicar.

**ERC721/ERC1155 — No se puede setear operator para address(0)** (PR [#6171](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6171)):
- `setApprovalForAll` y `setOperator` de ERC721/ERC1155 ahora reverten con `ERC721InvalidOperator` si se llama con `operator == address(0)`
- **CryptoDuels**: NO impacta MVP (no usa NFTs), pero si se implementan tokens no fungibles post-MVP para rewards/gamification, adaptar cualquier lógica que intente desaprobar operators. El fix es usar `address(1)` (phantom operator) para "desaprobar" o simplemente no setear operator de nuevo.

**`StorageLayoutUpgradeable` import renamed to `ProxyStorageSlot`** (PR [#6348](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6348)):
- Import de upgradeability helper cambiado
- **CryptoDuels**: Si se actualiza OZ, replace import `StorageLayoutUpgradeable` → `ProxyStorageSlot`.

### Nuevas Features Relevantes para CryptoDuels

**Create3 library** (PR [#6402](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6402)):
- Deploy deterministic sin admin: `Create3.deploy(salt, bytecode)`
- **CryptoDuels**: Util para deployment de game resolvers sin ownership centralizado. Si se implementa factory pattern para nuevos juegos post-MVP, esto reemplaza `CREATE2` manual.

**RateLimiter library** (PR [#6490](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6490)):
- Token bucket + sliding window pattern for rate limiting on-chain
- **CryptoDuels**: Util para RLimit en operator operations, fee caps, max deposit por bloque. Reemplaza custom rate limiter logic.

**SimulateCall** (PR [#6290](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6290)):
- Inspect return data from contract calls sin mutation
- **CryptoDuels**: Pre-validar transacciones on-chain antes de enviar. Ejemplo: simular `withdraw()` para verificar balance sin ejecutar.

**Paymaster implementations (ERC-4337)** (PR [#6576](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6576)):
- Base Paymaster, PaymasterERC20, PaymasterERC20Guarantor
- **CryptoDuels**: Si se implementa Gas Sponsaring post-MVP (Ronin Waypoint), OZ ahora provee base contract. Update imports de `draft-` prefix removido (PR [#6581](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6581)).

### Deprecaciones y Cambios Internos (PR [#6348](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6348))

- `Memory.asBytes32` y `Memory.asPointer` **eliminados** — ya no se exportan
- `Memory.setFreeMemoryPointer` renombrado a `unsafeSetFreeMemoryPointer`
- **CryptoDuels**: NO impacta directo (son internals), pero si se usa `Memory.sol` en el codebase, actualizar imports.

### Defender Sunset

- Defender oficial sunset confirmado (Jun 2025). Migrar a **OpenZeppelin Defender** nuevo.
- **CryptoDuels**: Para upgrade admin (Gnosis Safe multisig), no afecta directamente el flujo actual pero monitorear la nueva plataforma.

## Foundry v1.9.0 — Breaking Changes (2026-11-02)

Fuente: [release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)

- **Gas snapshots deben regenerarse**: tests que deployan con `new` ahora usan `vm.deployCode` (dynamic test linking), que cobra creation gas. Regenerar snapshots (`forge snapshot`) tras actualizar.
  - **CryptoDuels**: Invariant tests en `contracts/test/` que deployan fixtures con `new` necesitan `forge snapshot` de nuevo.
- **`--debug` abre debugger SolDB**: debugger integrado reemplaza `--debug-layout`; `--dump` escribe bundle SolDB (no JSON). Scripts con `--debug` o `--dump` deben migrar.
  - **CryptoDuels**: Si los CI scripts o runbooks invocan `--debug`, actualizar.
- **`vm.getRecordedLogs` excluye reverts**: logs de llamadas/creaciones que revertan (incluyendo `expectRevert`) ya no se devuelven. **CryptoDuels**: si algun test usa `getRecordedLogs` para verificar un revert esperado, adaptar la verificacion (usar `vm.expectRevert` sin depender del log).
- **`always_use_create_2_factory = true` cambia `salted vm.deployCode`**: despliega via factory, la direccion resultante y `msg.sender` cambian. **CryptoDuels**: si se usa esta opcion en anvil/foundry config, verificar tests que dependen de `msg.sender` en deployments con salt.
- **Anvil mina cada tx inmediatamente**: tx concurrentes pueden caer en bloques separados. Para restaurar comportamiento 1.8: `--transaction-coalescing-window 5`.
- **`--resume` falla si la secuencia tiene revert registrado**: usar `--broadcast --start-fresh` en vez.

### Foundry v1.9.0 — Nuevas Features Relevantes

- **`forge properties`**: swarm de agentes para probar invariantes automaticamente. **CryptoDuels**: utilidad para los 4 invariantes (accounting balance, inDuel, fee exactness, VRF idempotency). Evaluar para reemplazar o complementar tests de invariantes manuales.
- **`forge exploit`** (experimental): busqueda de bugs asistida por modelo, genera test reproducible. **CryptoDuels**: potencial para descubrir vectores en Vault/GameResolver antes de audit.
- **Fork reuse (~26× mas rapido) e invariant shrinking (~35× mas rapido)**: acelerar fuzzing e invariant tests significativamente. **CryptoDuels**: reducir tiempo de CI en fuzzing.
- **`vm.storeTransient` / `vm.loadTransient`**: acceso a transient storage (EIP-1153). **CryptoDuels**: si se usa EIP-7702 delegations en post-MVP, estas cheatcodes permiten testear transient storage en callbacks.

### Solidity 0.8.38 — Optimizer Bug (2026-10)

- **Yul stale storage/memory knowledge**: Un bug del optimizador Yul hacia conocimiento obsoleto de relaciones entre storage y memory, permitiendo que `LoadResolver` reemplazara loads por valores viejos y que `EqualStoreEliminator` eliminara stores necesarios. **CryptoDuels**: asegura compilación con 0.8.38+, no pin a 0.8.37 ni anterior. ([release](https://github.com/argotorg/solidity/releases/tag/v0.8.38))

## Echidna v2.4.0 — Breaking Changes (2026-11-04)

Fuente: [release](https://github.com/crytic/echidna/releases/tag/v2.4.0)

- **`--server` sirve MCP en vez de SSE**: el endpoint por defecto es MCP. Scripts que consuman SSE de `--server` deben migrar a MCP (endpoint `/mcp`).
  - **CryptoDuels**: si se usa `--server` para inspectar coverage priorizar secuencias o replay de calls, actualizar al endpoint MCP.
- **Args JSON de transacciones ahora valores estructurados**: `bytes` como hex strings, arrays/tuples como JSON arrays. **CryptoDuels**: si se usan campaigns con args hardcodeados, verificar compatibilidad.
- **No se puede combinar seed fija con campaign timeout**: usar `testLimit`/`--test-limit` en vez. **CryptoDuels**: si los campaigns de Echidna usan seed fija + timeout, migrar a `testLimit`.

### Echidna v2.4.0 — Nuevas Features

- **Servidor MCP** (`--server 8080`, endpoint `/mcp`): inspeccionar coverage, priorizar secuencias de test, replay de calls. **CryptoDuels**: integrar con CI para reportes de coverage mas detallados.
- **`symExecSolverMemory` por defecto 16384 MB**: mayor memoria para symbol execution. **CryptoDuels**: ayuda con contracts complejos con many branches.
- **`--test-mode verification`**: modo de verificacion. Evaluar para validacion de invariantes post-audit.

## Auditoria y Tooling

### Pipeline de Seguridad (2026)

```
1. Threat Model    → Identificar superficies de ataque (este documento)
2. Static Analysis → Slither 0.11.6 (CI, 95+ detectors)
3. Upgradeability  → slither-check-upgradeability
4. Symbolic Exec   → Mythril + Halmos (bounded model checking)
5. Fuzzing         → Medusa (parallel) + Echidna (targeted) / Foundry (invariant)
6. Formal Verif    → Certora Prover (pre-mainnet, critical paths)
7. Manual Review   → Manual Review Checklist (17 items, abajo)
8. Pre-audit Pkg   → Documentacion para auditores externos
9. Post-deploy     → `cast events` para verificar eventos on-chain en Ronin (PR #16238), storage hooks (PR #16286)
```

**Multi-tool detection**: 3+ tools = 75-90% detection rate. **Slither 0.11.6** (Jul 2026, latest): new `msg-value-in-nonpayable` detector (PR #2923), `reentrancy-balance` detector (PR #2919), `--timing` (phase-level perf breakdown), `--exclude-location` (hide file locations), `--warn-unused-ignores` (detect unnecessary slither-disable), C3 linearization printer, ERC7201 comptime support (Sol 0.8.35), Hardhat v3 compat, `uninitialized-state` fix, `divide-before-multiply` false positive fix, dead-code FP fix, `unprotected-upgrade` accepts `onlyDelegateCall` modifier (PR #3014 — reduce FPs en UUPS), perf improvements 17-27% (transitive closure worklist, O(1) membership). **Medusa** 1.5.1 (2026): `assert*` cheatcodes soportados (PR [#806](https://github.com/crytic/medusa/pull/806)); supera a Echidna en campaigns paralelas. **Foundry**: mantener actualizado via `foundryup` con la última estable ([release](https://github.com/foundry-rs/foundry/releases)). **Echidna** 2.4.0 ([release](https://github.com/crytic/echidna/releases/tag/v2.4.0)): `--server` MCP (no SSE), structured JSON args, seed no combina con campaign timeout, `symExecSolverMemory` default 16384 MB, `--test-mode verification`; v2.3.3: RPC retries con exponential backoff (critico para Ronin RPC transitorio), `excludeViewPure`, `vm.expectRevert` family, auto-reproducers Foundry, `assertApproxEqAbs`/`assertApproxEqRel`, dynamic args symbolic; v2.3.0 [breaking] eliminados Etheno/estimateGas/symExecConcolic + `difficulty`→`prevrandao` (CryptoDuels no usa Etheno). **Aderyn v0.6.8**: RETIRADO por Cyfrin el 2026-11-13 ([release](https://github.com/Cyfrin/aderyn/releases)) — ya no se instala ni distribuye.

> **Slither 0.11.6 key detectors** (fuente: [0.11.6 release](https://github.com/crytic/slither/releases/tag/0.11.6)):

| Detector | Severidad | Que busca |
|----------|-----------|-----------|
| `reentrancy-eth` | High | Reentrancy con ETH |
| `reentrancy-balance` | High | Reentrancy detectando balance transferido (0.11.6 nuevo, PR #2919) |
| `reentrancy-no-eth` | Medium | Reentrancy sin ETH (tokens) |
| `msg-value-in-nonpayable` | High | `msg.value` en función no payable (0.11.6 nuevo, PR #2923) |
| `uninitialized-state` | High | Storage variables sin inicializar |
| `arbitrary-send-erc20` | High | Transferencias sin access control |
| `controlled-delegatecall` | High | delegatecall con input controlado por usuario |
| `div-without-cast-before-mul` | Medium | Dividir antes de multiplicar (FP fix 0.11.6) |
| `dead-code` | Info | Codigo inutilizable (FP fix 0.11.6 para library/virtual) |

> **Deep dive**: [references/audit-tooling.md](references/audit-tooling.md) — setup commands, CI integration, Foundry handler pattern

> **NOTA**: Aderyn fue RETIRADO por Cyfrin el 2026-11-13. Binarios, archives y Homebrew manifests eliminados; URLs imprimen aviso de retiro. [Fuente](https://github.com/Cyfrin/aderyn/releases). Para segunda pasada post-Slither usar: Foundry `forge properties` (swarm invariant testing) + Medusa paralela.

### Manual Review Checklist (17 items)

- [ ] 1. All external/public have appropriate access control
- [ ] 2. CEI pattern on all functions with external calls
- [ ] 3. `nonReentrant` on `withdraw()`, `cancelDuel()`, VRF callback
- [ ] 4. `_disableInitializers()` in implementation constructor
- [ ] 5. `__gap` arrays in all base contracts
- [ ] 6. `SafeERC20` for all token operations
- [ ] 7. No unchecked arithmetic (or `unchecked` justified)
- [ ] 8. Custom errors (no require strings)
- [ ] 9. Events emitted for all state changes
- [ ] 10. No hardcoded addresses (except USDC and VRF in deploy)
- [ ] 11. `withdraw()` and `cancelDuel()` not pausable
- [ ] 12. Fee wallets immutable, verified in `initialize()`
- [ ] 13. Accounting invariant: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`
- [ ] 14. VRF callback verifies `duel.status == ACTIVE`
- [ ] 15. Upgrade test: deploy v1, upgrade to v2, verify state preserved
- [ ] 16. No `delegatecall` to user-controlled addresses (Bybit lesson)
- [ ] 17. No dependency on `tx.origin == msg.sender` nor `isContract()` (EIP-7702)

## Audit Preparation

CryptoDuels holds user USDC in escrow on-chain. Non-negotiable before mainnet deployment.

### Audit Timeline

```
Pre-audit prep (2-4 weeks) -> Engagement (1-2 weeks) -> Audit (2-6 weeks) -> Post-audit (1-2 weeks) -> Deploy
```

**Total: 8-14 weeks minimum**. Start engagement **before code is 100% complete**.

### Scope

| Contract | Purpose | Est. nSLOC |
|---|---|---|
| `Vault.sol` | Deposits, escrows, fees, withdrawals | ~300 |
| `GameResolver.sol` | VRF callback, seed->result mapping | ~150 |

**Out-of-scope**: OZ contracts, Ronin VRF oracle, Frontend/Backend/WebSocket

### Audit Firm Selection (2026 pricing)

| Firm | Model | Est. price | Best for |
|---|---|---|---|
| **Cyfrin** | Private | $20K-$40K | EVM standard patterns |
| **Sherlock** | Contest | $25K-$60K prize | Breadth coverage |
| **Code4rena** | Contest | $20K-$50K prize | Alternative Sherlock |
| **Cantina** | Contest/Spear | $15K-$50K | Growing 2026 platform |
| **OpenZeppelin** | Private | $80K-$180K | Institutional DeFi |

**Recommendation**: Cyfrin private + Sherlock/Code4rena contest = ~$45K-$90K dual-audit. Bug bounty on Immunefi post-audit.

> **Deep dive**: [references/audit-prep.md](references/audit-prep.md) — full engagement process, NatSpec templates, pricing tables, bug bounty setup

## Real-World Hack Lessons

| Hack | Loss | Root Cause | CryptoDuels Lesson |
|------|------|------------|-------------------|
| **Humanity Protocol (Jul 2026)** | $36.4M | 7 keys on one laptop | Multisig + key rotation plan |
| **BonkDAO (Jul 2026)** | $19.3M | Governance attack via token math | Safe proposals expiracion <24h |
| **Summer Finance (Jul 2026)** | $6M | NAV manipulation via stale asset | Invariant checks on share prices |
| **Gravity Bridge (Jun 2026)** | $5.4M | Token registry poisoning | Validate all external inputs |
| **Secret Network (Jun 2026)** | $4.67M | Bridge IBC contract forked | Never skip validation checks |
| **SecondFi (Jun 2026)** | $2.4M | Missing secret in signing code | Audit signing infrastructure |
| **Aztec Bridge (Jun 2026)** | $4.5M | Deprecated ZK contract + broken circuit | Retire deprecated contracts |
| **Drift (Apr 2026)** | $285M | Pre-signed TXs via durable nonces | Safe proposals <24h, decode offline |
| **Kelp DAO (Apr 2026)** | $292M | LayerZero bridge drained | NO custodied bridges post-MVP |
| **Bybit (Feb 2025)** | $1.4B | Safe{Wallet} UI, blind `delegatecall` | NEVER trust UI alone. No arbitrary `delegatecall` |

## VRF Front-Running Prevention

1. **`cancelDuel()` MUST verify `duel.vrfRequestId == 0`** — irreversible once VRF requested
2. **VRF callback MUST verify `duel.status == ACTIVE`** — idempotent, prevents double-resolution
3. **Operator cannot choose WHEN to process callback** — VRF coordinator calls directly

## Fee-on-Transfer Defense

USDC has NO fee-on-transfer. But if USDC upgrades its proxy, behavior could change silently.

**Defensive pattern**: compare `USDC.balanceOf(address(this))` before and after `transferFrom`. Use actual received amount. **acceptable to skip for MVP** if documented as assumption. Implement if accepting multiple tokens post-MVP.

## USDC Pause Risk

Circle can pause USDC globally. If paused: **degraded mode** — worker blocks new deposits, continues matchmaking. Monitor: poll `USDC.paused()` every 60s.

## EIP-7702 + Drift + Audit Landscape 2026

**EIP-7702**: activo Pectra (may 2025), 2-3M delegations/dia. Frontend CryptoDuels NUNCA pide firmas 7702. Detectar con `eth_getCode` + prefix `0xef0100`.

**Drift Protocol lesson** (abr 2026, $285M): NO rompio codigo, rompio proceso humano via durable nonces. Safe proposals expiracion <24h, decode calldata offline, two-eyes verbal antes de firmar.

**OpenZeppelin developments 2026**: Contracts CLI (Apr), OpenZeppelin Skills for AI agents (Mar), Continuous Security Program (May), Defender sunset confirmed (Jun 2025). **v5.7.0 stable** (29-Jul-2026): full release with Create3, RateLimiter, SimulateCall, Paymaster, EIP712 ShortString (PR #6631), `.at()`→`.pos()` deprecation (PR #6494), `ProxyStorageSlot` rename (PR #6348), Governor event rename (PR #6582), AccessManager `canCall` fix (PR #6388). **v5.6.0 BREAKING**: ERC1967Proxy/TransparentUpgradeableProxy init enforced at deploy — throws `ERC1967ProxyUninitialized` (PR #5906). **v5.6.1** (Jul 2026): InteroperableAddress overflow fix (LOW). No Critical/High advisories for OZ v5 since GHSA-9rcw-c2f9-2j55 (Jul 2025, Low).

## Gotchas — Errores Comunes

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Revisar solo el contrato sin verificar el deploy script | Initializer no llamado | Siempre revisar `deploy/` junto con `.sol` |
| 2 | Asumir que `msg.sender` en VRF callback es el jugador | Es el VRF coordinator, no el user | Callback solo debe llamar logica interna |
| 3 | Deploy proxy UUPS sin `initialize()` inline (OZ v5.6.0+) | Deploy falla con `ERC1967ProxyUninitialized` | Factory pattern con `initialize()` concurrente con proxy creation |
| 4 | Asumir que `USDC.approve` usa monto exacto | Approval infinito = riesgo | ALWAYS exact approval, NEVER `type(uint256).max` |
| 5 | Ignorar re-entrancy en funciones view | Views llamadas en mid-transaction ven estado dirty | No depender de views para decisiones criticas |
| 6 | No testear `cancelDuel` + `withdraw` durante pausa | Deben funcionar SIEMPRE | Test explícito: pause -> cancel -> withdraw |
| 7 | Auditar codigo incompleto | Findings se vuelven stale | Esperar 85-90% de completitud |
| 8 | No code freeze durante auditoria | Cambios invalidan findings | Tag commit hash; no cambios durante audit |
| 9 | Publicar auditoria parcial | Destruye confianza | Publicar el reporte completo |

## Reference Map

| File | When to read |
|------|-------------|
| [references/attack-patterns.md](references/attack-patterns.md) | Code examples for reentrancy, flash loans, front-running, griefing, access control |
| [references/upgrade-security.md](references/upgrade-security.md) | UUPS pitfalls, Wormhole case, storage layout, timelock patterns |
| [references/audit-tooling.md](references/audit-tooling.md) | Slither/Mythril/Echidna/Medusa setup, CI integration, Foundry handler pattern |
| [references/audit-prep.md](references/audit-prep.md) | Engagement process, NatSpec templates, firm pricing, bug bounty setup |
| [references/2025-2026-incidents.md](references/2025-2026-incidents.md) | Bybit hack details, EIP-7702 vectors, Drift post-mortem, cross-chain attacks |
| `docs/product/SECURITY.md` | Invariants and known risks — share with auditors |
| `docs/product/ARCHITECTURE.md` | Architecture doc — provide to auditors at kickoff |
| `solidity-testing` skill | Test suite structure, loadFixture, coverage targets |
| `gnosis-safe-multisig` skill | Setting up multisig for upgrade admin before audit |
