---
name: self-security-audit
description: >
  Auto-auditoría de seguridad enterprise-grade para CryptoDuels sin depender
  de auditorías externas. Toolchain completo (Certora, Slither, Foundry,
  Medusa, Semgrep, OWASP ZAP), metodología de 6 fases replicando
  Trail of Bits/Cyfrin/OpenZeppelin, 12 vectores de ataque específicos,
  OWASP SC Top 10 2025, plan de seguridad continua.
  Triggers: audit, security audit, auto-audit, self-audit, penetration test,
  vulnerability assessment, security review, blindar, fortalecer.
  Verified: 2026-11-17
scope: root
auto_invoke:
  - "Run comprehensive security audit before mainnet deploy or after significant contract changes"
---

# Auto-auditoría de seguridad — CryptoDuels

## Cuándo ejecutar

- Antes de CUALQUIER deploy a mainnet
- Después de cambios en contratos (Vault, GameResolver, VRF)
- Después de cambios en auth/session (SIWE, JWT)
- Después de cambios en flujos de fondos (deposit, withdraw, escrow)
- Trimestralmente como revisión de mantenimiento
- Después de agregar un nuevo juego (nuevo GameResolver)

## Mapa de skills de seguridad

Esta skill orquesta 9 skills de seguridad especializadas. Cargar la skill
indicada en cada fase para obtener configuracion detallada y checklists.

| Fase | Skills a cargar | Que aportan |
|------|----------------|-------------|
| 1. Threat Model | `defi-security`, `blockchain-game-security` | Vectores de ataque, threat model STRIDE, OWASP SC Top 10 |
| 2. Static Analysis | `slither-analysis` | Config de detectors, false positives Ronin/UUPS, triage |
| 3. Invariant Testing | `contract-invariant-testing` | Foundry invariants, Echidna/Medusa, Certora specs |
| 4. Formal Verification | (sin skill dedicada — ver references) | Certora CVL specs |
| 5. Manual Review | `defi-security` + `security-hardening-app` + `vulnerability-scanner` | OWASP SC checklist, CSP/CORS/headers, supply chain |
| 6. Continuous | `blockchain-game-security` + `gnosis-safe-multisig` | GGA rules para CI, multisig para owner operations |

**Skills complementarias**: `chess-anti-cheat` (juegos de habilidad), `gnosis-safe-multisig` (ownership Vault).

## Toolchain completo (todo gratis)

### Versiones actuales (noviembre 2026)

| Herramienta | Version | Estado |
|---|---|---|
| Slither | **0.11.6** | Agosto 2026 — Serena MCP Server integration, Hardhat v3 support, new detectors (`msg-value-in-nonpayable`, `reentrancy-balance`), FP fixes, 17-27% faster, `--fail-high` flag, `--warn-unused-ignores`, `--timing` para benchmark CI, soporte Solidity 0.8.35 / ERC7201, `codex` detector eliminado — breaking: API Contract class vars y Calls API ([github.com/crytic/slither/releases/tag/0.11.6](https://github.com/crytic/slither/releases/tag/0.11.6)) |
| Aderyn | ~~0.6.8~~ | **RETIRADO** el 2026-11-13. Cyfrin retiró todos los binarios, updater, npm archives, Homebrew assets y manifests de distribución. Las instalaciones existentes no se remueven automáticamente. Archivos fuente y tags retenidos solo para referencia histórica. [github.com/Cyfrin/aderyn/releases](https://github.com/Cyfrin/aderyn/releases) |
| Foundry | **v1.9.0** | Nov 2026 — Breaking: `--debug` abre SolDB (reemplaza a `--debug-layout` eliminado), gas snapshots de tests que deployan con `new` deben regenerarse, `vm.getRecordedLogs` ya no devuelve logs de calls que revierten, `--resume` falla si la secuencia registró un revert, con `always_use_create_2_factory` los deploys salted van por factory (cambian dirección y `msg.sender`). Features nuevas: `forge properties` (swarm de agentes que prueban invariantes), `forge exploit` (búsqueda de bugs asistida por modelo con test reproducible, experimental). [github.com/foundry-rs/foundry/releases/tag/v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) |
| Medusa | **v1.5.1** | Marzo 2026 — `assert*` cheatcodes (PR [#806](https://github.com/crytic/medusa/pull/806)), corpus clean, parallel replay (v1.4.0, PR [#696](https://github.com/crytic/medusa/pull/696)), branch coverage-guided fuzzing (v1.2.0), external library support, integer overflow + memory leak fixes — complementario a Echidna (ambos activos). Branch coverage-guided fuzzing mejora significativamente coverage ([github.com/crytic/medusa/pull/585](https://github.com/crytic/medusa/pull/585), [696](https://github.com/crytic/medusa/pull/696), [630](https://github.com/crytic/medusa/pull/630)) |
| Certora Prover | **8.20.3** | Oct 2026 — CVL 2, `links` block, `safeCasting`, `@withrevert` — [github.com/Certora/CertoraProver/releases](https://github.com/Certora/CertoraProver/releases) |
| Semgrep | **v1.185.0** (2026-10-30) | Autofix public beta, Multimodal, Guardian (27 AI Security + 122 Pro rules), .tofu support, `--x-rule-validation=core-only`, `--lang ql` eliminado (v1.180, `.ql`/`.qll` ya no soportados), Intel Mac binarios eliminados (v1.182, usar Docker `semgrep/semgrep` o arm64), Docker sin OpenSSH incluido (v1.183+), multi-document `pnpm-lock.yaml` parseado correctamente (v1.183, ya no reporta "zero dependencies" — relevante para CryptoDuels), requirements.txt ranges reportados como SBOM deps (v1.185) — [github.com/semgrep/semgrep/releases/tag/v1.180.0](https://github.com/semgrep/semgrep/releases/tag/v1.180.0), [v1.182.0](https://github.com/semgrep/semgrep/releases/tag/v1.182.0), [v1.183.0](https://github.com/semgrep/semgrep/releases/tag/v1.183.0), [v1.185.0](https://github.com/semgrep/semgrep/releases/tag/v1.185.0) |
| OWASP ZAP | 2.17.0+ | 2026 — PTK add-on, WebSocket fuzzing |
| TruffleHog | latest (v4+) | 800+ detectors, TruffleHog Analyze, `.trufflehog.red` config |
| OpenZeppelin Contracts | **5.7.0** | Agosto 2026 — estable. `BlockHeader` library (validacion/parsing de block headers on-chain), `SimulateCall` (pre-validate on-chain txs sin mutation), RateLimiter (token bucket + sliding window counter), ERC3009, new Create3 (EIP712 no-blocker no impacta), ERC1967Clones, Paymaster, GovernorPreventLateQuorum. BREAKING: `Memory.asBytes32` y `Memory.asPointer` eliminados (v5.6.0/v5.7.0), EIP712 storage fallback >31 bytes eliminado (SOLO ShortString ≤31 bytes), `at()` → `pos()` deprecación en Checkpoints/DoubleEndedQueue/EnumerableMap/EnumerableSet, AccessManager `setAuthority` treated differently in `canCall`, InteroperableAddress overflow fix, SignatureChecker zero-padding fix, Governor strict state enforcement, ERC721/ERC1155 no se puede setear operator para address(0), SignerWebAuthn P26 fallback removed ([github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)) |

### Breaking changes y migracion (septiembre 2026)

| Herramienta | Cambio | Impacto CryptoDuels | Mitigacion |
|---|---|---|---|
| **OZ 5.7.0** | `Memory.asBytes32` y `Memory.asPointer` eliminados | Si usamos inline-assembly que dependa de estas utilidades de OZ | Reemplazar con assembly manual equivalente o usar `bytes32` directo ([github.com/OpenZeppelin/openzeppelin-contracts/pull/6340](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6340)) |
| **OZ 5.7.0** | EIP712 storage fallback >31 bytes eliminado | Si hay domains con name/version >31 chars, dejaran de funcionar | Usar EIP712ShortString (nuevo en 5.7.0) o acortar domain names ([github.com/OpenZeppelin/openzeppelin-contracts/pull/6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)) |
| **OZ 5.7.0** | `at()` → `pos()` deprecación en Checkpoints/DoubleEndedQueue/EnumerableMap/EnumerableSet | Si usamos estas colecciones con `.at()` | Reemplazar `.at()` por `.pos()` ([github.com/OpenZeppelin/openzeppelin-contracts/pull/6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)) |
| **OZ 5.7.0** | AccessManager `setAuthority` treated differently in `canCall` | Si usamos AccessManager para admin operations | Actualizar checks de autorización ([github.com/OpenZeppelin/openzeppelin-contracts/pull/6388](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6388)) |
| **OZ 5.7.0** | ERC721/ERC1155 no se puede setear operator para address(0) | Si hay código que hace `setApprovalForAll(address(0), ...)` | Agregar validación explícita pre-calls a OZ ([github.com/OpenZeppelin/openzeppelin-contracts/pull/6171](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6171)) |
| **Echidna 2.3.0** | Eliminados Etheno, estimateGas, symExecConcolic | Si hay config de Echidna que referencie estas herramientas | Eliminar referencias; migrar a Medusa o Foundry para esas capacidades ([github.com/crytic/echidna/releases/tag/v2.3.0](https://github.com/crytic/echidna/releases/tag/v2.3.0)) |
| **Echidna 2.3.0** | Cheatcode `difficulty` deprecado → `prevrandao` | Si hay invariant tests usando `difficulty` | Reemplazar `difficulty` por `prevrandao` en todos los specs ([github.com/crytic/echidna/releases/tag/v2.3.0](https://github.com/crytic/echidna/releases/tag/v2.3.0)) |
| **Foundry** | `--lock-build` obligatorio para prevencir concurrent forge processes | CI con forge paralelo puede corromper build cache | Agregar `--lock-build` a todos los jobs forge ([github.com/foundry-rs/foundry/pull/16048](https://github.com/foundry-rs/foundry/pull/16048)) |
| **Echidna 2.4.0** | `--server` sirve MCP (no SSE); args JSON de transacciones ahora valores estructurados (bytes hex strings, arrays/tuples JSON arrays); no se puede combinar seed fija con campaign timeout (usar `testLimit`) | Si hay config de Echidna con `--server`, args complejos o seed+timeout, la corrida falla | Migrar a endpoint `/mcp` para inspección, reformatar args, usar `testLimit` en vez de seed+timeout ([github.com/crytic/echidna/releases/tag/v2.4.0](https://github.com/crytic/echidna/releases/tag/v2.4.0)) |
| **Foundry v1.9.0** | `--debug-layout` eliminado (reemplazado por SolDB en `--debug`); gas snapshots de tests con `new` deben regenerarse; `vm.getRecordedLogs` ya no devuelve logs de calls que revierten; `--resume` falla si secuencia registró revert | Spec de invariants con `--debug-layout` o snapshots de `new`; tests que leen logs de calls revertidas | Eliminar `--debug-layout`, regenerar gas snapshots, verificar que invariant tests no dependan de `vm.getRecordedLogs` post-revert ([github.com/foundry-rs/foundry/releases/tag/v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)) |

### Features nuevas de Foundry v1.9.0 (2026-11-02)

| Feature | Uso en CryptoDuels | Fuente |
|---|---|---|
| `forge properties` | Swarm de agentes que prueban invariantes — nueva herramienta para las 4 invariantes del Vault (solvencia, inDuel, fee exactness, VRF idempotency) — complemento a Medusa y Certora | [github.com/foundry-rs/foundry/releases/tag/v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) |
| `forge exploit` (experimental) | Búsqueda de bugs asistida por modelo con test reproducible — útil para los 12 vectores de ataque | [github.com/foundry-rs/foundry/releases/tag/v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) |

### Features de Foundry v1.8.x (estable, consolidadas)

| Feature | Uso en CryptoDuels | Fuente |
|---|---|---|
| `cast --delegate` | Delegatecall simulation para probar rutas de upgrade UUPS off-chain sin enviar tx real — validar que el proxy correctly delega al implementation ([PR #16422](https://github.com/foundry-rs/foundry/pull/16422)) | Validación pre-deploy de UUPS upgrades |
| `forge reinit` | Reinitialize submodules tras cambios de dependencias — util en monorepo pnpm ([PR #16508](https://github.com/foundry-rs/foundry/pull/16508)) | Mantenimiento CI |
| `cast erc2612` | Permit helper — relevante post-MVP si se añaden approvals permit para USDC en vez de approve clásico ([PR #16672](https://github.com/foundry-rs/foundry/pull/16672)) | Future: permit-based USDC flows |
| `forge lint` mejorado | Detección de storage return mutations, missing-zero-check más estricto, ecrecover lint trackea struct fields ([PR #16624](https://github.com/foundry-rs/foundry/pull/16624), [PR #16608](https://github.com/foundry-rs/foundry/pull/16608)) | Security linting en CI |
| `secp256k1 EC arithmetic` | Tests de firma ECDSA para operator wallet y VRF proofs ([github.com/foundry-rs/foundry/pull/16160](https://github.com/foundry-rs/foundry/pull/16160)) | Firma operator wallet |
| `expectDelegateCall` | Tests de UUPS proxy upgrade con delegatecall ([github.com/foundry-rs/foundry/pull/16192](https://github.com/foundry-rs/foundry/pull/16192)) | UUPS upgrade tests |
| `show fork block on failures` | Debugging de fork-based tests en CI ([github.com/foundry-rs/foundry/pull/16179](https://github.com/foundry-rs/foundry/pull/16179)) | Debug fork tests |
| `--lock-build` | CI determinista — previene concurrent forge processes que corrompen cache ([github.com/foundry-rs/foundry/pull/16048](https://github.com/foundry-rs/foundry/pull/16048)) | CI safety |
| `cast events` | Escuchar eventos on-chain con filtros por address, topic0, block range ([github.com/foundry-rs/foundry/pull/16238](https://github.com/foundry-rs/foundry/pull/16238)) | Event debugging |
| `expectRevert` match EVM errors | Match revert reason por nombre + args (no solo selector) ([github.com/foundry-rs/foundry/pull/16294](https://github.com/foundry-rs/foundry/pull/16294)) | Test assertions |
| `forge validate` | Fuzz runs en ficheros individuales de test — útil para CI diff-scoped ([github.com/foundry-rs/foundry/pull/16303](https://github.com/foundry-rs/foundry/pull/16303)) | CI diff-scoped |
| Chisel `inspect` + `_` | Debug interactivo: inspect inline assembly, expose last result como `_` ([github.com/foundry-rs/foundry/pull/16310](https://github.com/foundry-rs/foundry/pull/16310), [16244](https://github.com/foundry-rs/foundry/pull/16244)) | Debug assembly |
| anvil Tempo fee payer | Miner config integrado en anvil para fee estimation realista ([github.com/foundry-rs/foundry/pull/16278](https://github.com/foundry-rs/foundry/pull/16278)) | Fork testing |
| Storage hooks estabilizados | Ya no requieren nightly — utiles para invariant testing ([github.com/foundry-rs/foundry/pull/16286](https://github.com/foundry-rs/foundry/pull/16286)) | Invariant testing |
| `forge generate` removido | Deprecated eliminado (era nightly-only) ([github.com/foundry-rs/foundry/pull/16242](https://github.com/foundry-rs/foundry/pull/16242)) | Cleanup |
| Foundryup usa Rust por defecto | `--rustup` explícito ya no necesario ([github.com/foundry-rs/foundry/pull/15498](https://github.com/foundry-rs/foundry/pull/15498)) | Setup |

### Features nuevas de Echidna v2.4.0 (2026-11-04)

| Feature | Uso en CryptoDuels | Fuente |
|---|---|---|
| Servidor MCP (`--server 8080`, endpoint `/mcp`) | Inspeccionar coverage, priorizar secuencias, replay de calls desde LLM — reemplaza al preview de v2.3.2 ([github.com/crytic/echidna/releases/tag/v2.4.0](https://github.com/crytic/echidna/releases/tag/v2.4.0)) | AI-assisted fuzzing (production) |
| `--test-mode verification` | Modo de verificación para invariantes — usar con MCP server para validación guiada | Property testing refinement |
| Args JSON estructurados | Bytes hex strings y arrays/tuples JSON para transacciones complejas | Fuzzing de contratos con parámetros multi-tupla |
| **Nota**: no combinar seed fija con campaign timeout — usar `testLimit` en su lugar | Previne resultados no determinísticos | Configuración de corrida |

> **Echidna v2.3.3 (jul 2026) features aún válidas**: `excludeViewPure`, Foundry reproducers, RPC retries exponential backoff, `vm.expectRevert` completa, `assertApproxEqAbs`/`Rel`, argumentos dinámicos simbólicos.

### Capa de contratos

| Herramienta | Tipo | Comando |
|---|---|---|
| **Slither** v0.11.6 | Análisis estático | `cd contracts && slither . --hardhat-ignore-compile --fail-high` |
| **Aderyn** ~~v0.6.8~~ ~~(retirado 2026-11-13)~~ | ~~Análisis estático~~ ~~`cd contracts && aderyn .`~~ Retirado por Cyfrin — binarios y npm archives retirados, solo fuentes históricas. Ver [Cyfrin release](https://github.com/Cyfrin/aderyn/releases). |
| **Foundry** v1.9.0 | Fuzz/stateful invariant | `cd contracts && forge test --match-contract Invariant --gas-report --fuzz-corpus-dir corpus/ --lock-build`
| **Foundry** `forge properties` | Swarm de agentes para probar las 4 invariantes del Vault | Nuevo en v1.9.0 |
| **Medusa** v1.5.1 | Parallel fuzzing | `medusa fuzz --target contracts/test/VaultMedusa.sol` |
| **Certora** v8.20.3 | Verificación formal | `certoraRun --server ronin contracts/src/CryptoDuelsVault.sol --verify CryptoDuelsVault:specs/vault.spec` |
| **Solhint** | Linter | `solhint 'contracts/src/**/*.sol'` |

### Capa backend (Node.js / WebSocket)

| Herramienta | Tipo | Comando |
|---|---|---|
| **Semgrep Pro** | SAST | `semgrep scan --config=p/owasp-top-ten --config=p/security-audit --config=p/ai-security` (Guardian rules v1.179.0) |
| **pnpm audit** | Deps | `pnpm audit --audit-level=moderate` |
| **OWASP ZAP** v2.17.0 | DAST | `docker run -t zaproxy/zap-stable zap-baseline.py -t https://target` |
| **TruffleHog** | Secret scanning | `trufflehog git file://. --only-verified` |

### Prioridad de adopción

| Prioridad | Herramienta | Estado actual | Acción |
|---|---|---|---|
| **P0** | Certora Prover v8.20 | NO TENEMOS | CVL 2, `links` block, `safeCasting`, `@withrevert` |
| **P0** | TruffleHog CI | NO TENEMOS | 800+ detectors, 0 verified secrets = pre-deploy gate |
| **P1** | Medusa v1.5.1 | NO TENEMOS | `assert*` cheatcodes, corpus clean, parallel replay |
| **P1** | OWASP ZAP v2.17.0 | NO TENEMOS | PTK add-on, bare Docker para CI |
| **P1** | Semgrep + Decurity rules | Parcial | Agregar `p/smart-contracts` para Solidity |
| **P1** | Semgrep Guardian | NO TENEMOS | 27 AI Security rules + 122 Pro rules, real-time security for AI-written code ([semgrep.dev/blog/2026/introducing-semgrep-guardian](https://semgrep.dev/blog/2026/introducing-semgrep-guardian-real-time-security-for-ai-written-code)) |

## Workflow integrado del toolchain (orden canonico)

```
1. Slither      (segundos, AST)             → first-pass cheap, marca todo lo obvio
2. Semgrep      (minutos, AST)              → SAST backend/frontend, Guardian AI Security rules (27 + 122 Pro)
3. Semgrep autofix (beta) → aplicar autofix automático en findings LOW/MEDIUM de `p/owasp-top-ten`, `p/security-audit`, `p/ai-security` ([semgrep.dev/blog/2026/semgrep-autofix-public-beta](https://semgrep.dev/blog/2026/semgrep-autofix-public-beta)); usar `--x-rule-validation=core-only` (v1.165.0+). `--lang ql` eliminado en v1.180 — ya no usar `--lang ql` ni archivos `.ql`/`.qll`.
4. Medusa       (horas, parallel fuzz)      → coverage-guided invariantes
5. Foundry      (horas, stateful invariant) → Sancov edges + inline config + `--lock-build` (determinista, previene concurrent forge processes)
6. Certora      (horas-dias, formal)        → solo invariantes criticas (las 4 del Vault)
7. AI + MCP review (asincrono) → Serena MCP + Claude Opus + OZ Contracts MCP
8. Manual       (horas humanas)             → 12 vectores + OWASP SC + business logic
```

**Regla META**: NO saltar pasos. Si Slither encuentra issues, fixear ANTES de correr Medusa.

## Triage policy (false positives + severity)

> **Certeza ≠ prioridad.** Clasifica primero con el contrato de hallazgos
> (`references/findings-contract.md`): `confirmed` (lleva severidad) / `needs_validation` (sin
> severidad, con el hecho exacto que falta) / `rejected` (documentado). La severidad se aplica
> **solo** a `confirmed`; debajo está la tabla de acción por severidad. El test de admisibilidad de
> 6 campos, las anclas de severidad y el discriminador high/medium viven en ese documento.

| Tipo finding | Acción obligatoria |
|---|---|
| **CRITICAL** (drain, bypass auth, upgrade hijack) | BLOQUEA merge. Fix antes de PR. Test de regresión |
| **HIGH** (lógica rota, DoS permanente) | BLOQUEA mainnet deploy. OK en testnet con tracking issue |
| **MEDIUM** (best practice, gas, info leak) | Issue con etiqueta `security-medium`. Fix en sprint actual |
| **LOW / INFO** | Triage en batch mensual. Documentar si se descarta |
| **False positive** | NUNCA borrar — anotar en `references/static-analysis-playbook.md` |

**Cross-tool dedupe**: si Slither + Semgrep reportan lo mismo → 1 finding. Si discrepan → revisar manualmente. El dedupe es por **fingerprint del root cause** (ver `references/findings-contract.md`), no por descripción.
**Cross-tool mandatory**: mínimo 2 scanners cruzados para pre-deploy gate (2026 best practice).
**Refutación**: ningún candidato se confirma con el razonamiento que lo encontró — un verificador fresco intenta refutarlo.

## Pre-deploy gate criteria

Checklist binaria antes de CUALQUIER deploy a Ronin mainnet. Si falta UN item, NO se deploya.

- [ ] SLSA v1.2 compliant: Build + Source Track attestation (2026 approved spec) — machine-readable provenance, behavioral analysis > simple provenance (Mini Shai-Hulud Wave 4 bypass) — SBOM/CBOM por EU CRA (deadline Dec 2027, reporting 24h incident) ([slsa.dev/spec/v1.2](https://slsa.dev/spec/v1.2/))
- [ ] pnpm 11.10+ _auth hardening: tokens atados a registry URL, no reutilizar tokens entre registries
- [ ] Socket Certified Patches: verificar que dependencias críticas tengan patches certificados (Jul 27+, Socket.dev)
- [ ] GitHub Actions: no usar `pull_request_target` con checkout de code PR (# `pull_request_target` blocks risky, Socket.dev Jun 2026; Large-Scale GA Abuse → cPanel Jul 22)
- [ ] Slither: 0 findings HIGH/CRITICAL sin justificación documentada
- [ ] Foundry v1.9.0 `--lock-build` + SolDB: CI determinista sin concurrent forge processes; no usar `--debug-layout` (eliminado)
- [ ] 4 invariantes formales del Vault: mínimo Foundry + Medusa passing
- [ ] Medusa: ≥ 50K runs sin contraejemplo en las 4 invariantes (**CI gate: `medusa fuzz --target contracts/test/invariant/` en push a main**)
- [ ] Coverage de tests Solidity: ≥ 95% lines, ≥ 90% branches en Vault y GameResolver
- [ ] Storage layout test passing (UUPS proxy compatibility)
- [ ] TruffleHog en CI: 0 secrets verificados
- [ ] Semgrep `p/owasp-top-ten` + `p/security-audit` + `p/smart-contracts` + `p/ai-security`: 0 HIGH backend, 0 HIGH Solidity
- [ ] Owner del Vault = Gnosis Safe multisig (NUNCA EOA)
- [ ] OZ Monitor configurado en Saigon con alertas funcionales
- [ ] Script accounting invariant corriendo cada N bloques (verificado en testnet)
- [ ] Volume caps del operator implementados (Redis counter + auto-pause)
- [ ] Code freeze de 7 días mínimo
- [ ] CertiK AI Auditor o equivalente ejecutado, findings triageados

## Coverage targets por skill domain

> Estos targets miden **herramientas** (exit code): acreditan que la herramienta corrió, no qué
> superficie se miró. Para afirmar cobertura de código — y para poder declarar lo NO examinado —
> usar el ledger de `references/coverage-claims.md`.

| Skill domain | Target | Cómo se mide |
|---|---|---|
| `slither-analysis` | 0 HIGH+ unjustified | `slither . --fail-high` en CI |
| `contract-invariant-testing` | 4/4 invariantes Vault verificadas | Foundry + Medusa passing reports |
| `solidity-testing` | ≥ 95% lines, ≥ 90% branches | `forge coverage --report summary --ir-minimum` |
| `defi-security` | OWASP SC 2025 1-10 verificados | `references/manual-review-checklist.md` checked |
| `blockchain-game-security` | Full-stack threat model documentado | `docs/product/SECURITY.md` updated |
| `siwe-authentication` | Replay protection + nonce queue verified | Vitest passing + integration test |
| `operator-wallet-management` | Volume caps + balance monitoring | Redis counter + error tracking alert configurada |
| `gnosis-safe-multisig` | Owner Vault = Safe address | `vault.owner() == SAFE_ADDR` test |
| `secrets-management` | TruffleHog 0 verified secrets | CI job passing |

## Audit externo — firmas, costes y preparación

Self-audit no reemplaza auditoría profesional para protocolos con TVL real.

**Ver referencias detalladas:**
- `references/audit-firms-2026.md` — comparativa Cyfrin/Sherlock/OZ/ToB/Code4rena
- `references/pre-audit-readiness.md` — checklist completo de audit-readiness

**2026 pricing snapshot:**

| Tipo | Costo aprox | Cuándo |
|---|---|---|
| **Single audit** Cyfrin/Sherlock | $25–45K | MVP con TVL bajo (< $500K) |
| **Hybrid** tier-2 + contest | $40–80K | Mejor cobertura por coste — recomendado |
| **Dual audit** (Cyfrin + Sherlock/OZ) | $65–120K | TVL esperado > $1M |
| **Contest** Code4rena/CodeHawks | $30–100K (prize pool) | Complemento o alternativa rápida |
| **Bug bounty** Immunefi Critical tier | 10% TVL cap, max $50K | Post-launch SIEMPRE |

**Booking queues 2026**: 4–12 semanas de espera. Reservar con **2–3 meses** de antelación.

## Metodología de 6 fases

Adaptada de Trail of Bits, OpenZeppelin y Cyfrin. Estimación total: ~20h para una auditoría completa.

### Fase 1: Threat Model (~2h)

> Cargar `defi-security` para threat model completo y `blockchain-game-security` para vectores full-stack.

Documentar activos, actores, superficie de ataque antes de tocar herramientas.

**Ejecutar:** Ver `references/threat-model-template.md`

- [ ] Diagrama de flujo de fondos actualizado
- [ ] Trust boundaries identificados (on-chain vs off-chain vs user)
- [ ] Actores enumerados con sus privilegios
- [ ] STRIDE analysis por componente
- [ ] **ASTRIDE** si hay AI agents: agrega categoría "A" — AI Agent-Specific Attacks (nueva en 2026)
- [ ] Threat model documentado en `docs/product/SECURITY.md`

### Fase 2: Análisis estático automatizado (~1h)

> Cargar `slither-analysis` para config de detectors.

**Ejecutar:** Ver `references/static-analysis-playbook.md`

- [ ] Slither: triagear findings, documentar false positives
- [ ] Semgrep: OWASP Top 10 + security-audit en backend y frontend
  - `pnpm-lock.yaml` multi-documento parseado automáticamente (v1.183+), ya no "zero dependencies"
  - `--lang ql` eliminado en v1.180 — no usar ni `--lang ql` ni archivos `.ql`/`.qll`
  - Docker: sin OpenSSH incluido (v1.183+), usar `semgrep/semgrep` image
  - Intel Mac: sin binarios nativos (v1.182+), usar Docker arm64
- [ ] Solhint: security rules en contratos
- [ ] TODOS los findings documentados (incluso false positives)

### Fase 3: Invariant Testing (~4h)

> Ver tambien skill `contract-invariant-testing` para patrones Foundry/Medusa avanzados.

Las 4 invariantes formales del Vault — el corazón de la seguridad.
**Ejecutar:** Ver `references/invariant-tests.md`


> **Nota:** Echidna v2.4.0 (nov 2026) tiene servidor MCP production (`--server 8080`, endpoint `/mcp`) para AI-assisted fuzzing y `--test-mode verification`. Foundry v1.9.0 añade `forge properties` (swarm de agentes para invariantes) y `forge exploit` (experimental). Medusa v1.5.1 sigue complementario para parallel coverage-guided fuzzing. Foundry fuzzing sancov-edge + Medusa parallel coverage-guided + Echidna MCP para property testing son las herramientas de invariant testing en producción.

- [ ] Foundry latest invariant tests con Sancov edges coverage
- [ ] Medusa v1.5.1: parallelized coverage-guided fuzzing
- [ ] Fuzz con inputs extremos: 0, MAX_UINT, address(0)
- [ ] Mínimo 10,000 runs, depth 500

### Fase 4: Verificación formal (~4h)

Prueba matemática de invariantes con Certora Prover v8.13.0.

**Ejecutar:** Ver `references/invariant-tests.md` (sección Certora)

- [ ] Certora CVL 2 spec para cada una de las 4 invariantes
- [ ] Usar `links` block para bind storage vars directamente en spec
- [ ] Usar `safeCasting` built-in rule para detectar casting out-of-bounds
- [ ] Todos los contraejemplos investigados y resueltos

### Fase 5: Revisión manual (~4h)

> Cargar `security-hardening-app` para CSP/CORS/headers y `vulnerability-scanner` para OWASP/supply chain.

**Ejecutar:** Ver `references/manual-review-checklist.md`

- [ ] OWASP SC Top 10 2025 verificadas con código específico
- [ ] 12 vectores de ataque revisados (ver tabla abajo)
- [ ] Backend: SIWE, WS, operator wallet, rate limiting
- [ ] Frontend: CSP, CORS, input validation, secrets
- [ ] Testing dinámico: ZAP baseline + WS fuzzing

### Fase 6: Seguridad continua

> Cargar `blockchain-game-security` para GGA CI rules y `gnosis-safe-multisig` para setup de owner.

**Ejecutar:** Ver `references/continuous-security.md`

- [ ] GitHub Actions security pipeline (6 jobs)
- [ ] OpenZeppelin Monitor configurado
- [ ] Script de invariante de contabilidad corriendo cada N bloques
- [ ] Bug bounty en Immunefi (post-MVP)
- [ ] Incident response plan formalizado

## 12 vectores de ataque (ranked by risk)

| # | Vector | Riesgo | Mitigación | Estado |
|---|---|---|---|---|
| 1 | **Operator wallet compromise** | CRÍTICO | onlyOperator, env sealed, volume caps, balance monitoring | Volume caps: GAP |
| 2 | **Vault business logic** | CRÍTICO | 4 invariantes formales, Certora, fuzz 10K+ runs | Invariant tests: GAP |
| 3 | **UUPS proxy upgrade** | CRÍTICO | onlyOwner, initializer, storage layout tests | Multisig owner: GAP |
| 4 | **VRF manipulation** | ALTO | Timeout + cancelación, late callback check | VRF timeout: GAP |
| 5 | **USDC blacklist/freeze** | ALTO | Check blacklist pre-deposit, plan contingencia | Blacklist check: GAP |
| 6 | **Front-running / MEV** | ALTO | cancelDuel solo participante, timelock post-VRF | Bajo riesgo en L2 |
| 6b | **Cross-chain MEV** | ALTO | Source-chain event leakage → sandwich attacks ($5.27M, Symbiosis Aug-Oct 2025, OWASP SC Top 10:2026) | Post-MVP |
| 7 | **WebSocket attacks** | ALTO | Origin validation, SIWE, rate limiting, Zod | ZAP WS fuzzing: GAP |
| 8 | **Sybil matchmaking** | MEDIO | FIFO matching, IP monitoring, cooldown | Sybil detection: GAP |
| 9 | **Flash loan** | MEDIO | Off-chain matchmaking rompe atomicidad, ReentrancyGuard | Riesgo bajo |
| 10 | **Replay cross-chain** | MEDIO | ChainId en SIWE, EIP-712 domain separator | Cubierto |
| 11 | **Supply chain / AI Agent phishing** | MEDIO | npm v12 scripts OFF, Socket Certified Patches, behavioral analysis > provenance (Mini Shai-Hulud Wave 4), slopsquatting LLMs, PolinRider N.K. campaign ([slsa.dev/spec/v1.2](https://slsa.dev/spec/v1.2/), [socket.dev/blog/slopsquatting-targets-across-frontier-llms](https://socket.dev/blog/slopsquatting-targets-across-frontier-llms)) | pnpm _auth hardening: GAP |
| 12 | **Game manipulation** | BAJO-MEDIO | Commit-reveal, anti-cheat, server-authoritative | Post-MVP |
| 13 | **Tier arbitrage** | BAJO | Fórmula fija, tiers predefinidos, invariante de fees | Cubierto |

## Las 4 invariantes formales del Vault

```
1. SOLVENCIA:
   sum(playerBalances[]) + sum(duelEscrows[]) == USDC.balanceOf(vault) - accumulatedFees

2. CONSISTENCIA inDuel:
   inDuel[player] == true ⟺ ∃ duel : (duel.player1 == player ∨ duel.player2 == player) ∧ duel.status == ACTIVE

3. EXACTITUD de fees:
   fee == (2 × entryAmount × feeBps) / 10000

4. IDEMPOTENCIA VRF:
   duel.status != ACTIVE ⟹ fulfillRandomSeed(duelId) es no-op
```

Cada invariante debe ser verificada por al menos 2 herramientas (Foundry + Certora, o Foundry + Medusa).

## Gap analysis

### CRÍTICOS (resolver antes de mainnet)

| Gap | Estado actual | Acción | Esfuerzo |
|---|---|---|---|
| Sin invariant tests formales | Solo unit tests | Escribir 4 invariantes Foundry + Certora specs | 2-3 días |
| Sin ejecución simbólica | Solo Slither estático | Agregar Medusa parallel fuzzing | 1 día |
| Owner key = deployer key | Sin multisig | Transferir ownership a Safe | 4h |
| Sin volume caps en operator | Duelos ilimitados posibles | Redis counter con TTL | 4h |
| Sin monitoreo on-chain | Ninguno | OZ Monitor + invariant script | 1 día |
| Sin secret scanning en CI | Ningún scanner | TruffleHog en GitHub Actions | 1h |

## Anti-patrones de seguridad

| Anti-patrón | Por qué es peligroso | Correcto |
|---|---|---|
| `require(msg.sender == operator)` sin volume cap | Operator comprometido = drain ilimitado | Volume caps + balance monitoring + auto-pause |
| `USDC.transfer()` sin SafeERC20 | Algunos ERC20 no retornan bool | Siempre `SafeERC20.safeTransfer()` |
| `balanceOf(vault)` para accounting | Cualquiera puede enviar USDC y romper la contabilidad | Accounting interno con ghost variables |
| Unlimited USDC approval | Permite drain total si vault es explotado | Exact approval per-operation |
| `onlyOwner` en upgrade sin multisig | Owner key comprometida = game over | Safe multisig para ownership |
| VRF callback sin check de status | Late callback resuelve duelo ya cancelado | `require(duel.status == ACTIVE)` en callback |
| Confiar en `block.timestamp` para randomness | Manipulable por validadores | Solo VRF para aleatoriedad |
| Rate limiting solo por IP | Fácil de bypasear con proxies | Rate limit por player + por IP + por wallet |

## Incident Response Plan

### Severidades

| Sev | Ejemplo | Tiempo respuesta | Acción |
|---|---|---|---|
| **P0** | Fondos en riesgo, invariante rota | Inmediato | Pausar contratos + worker |
| **P1** | Operator key comprometida | <1 hora | Rotar key, pausar matchmaking |
| **P2** | Bug en matchmaking, DoS temporal | <4 horas | Fix + deploy + monitorear |
| **P3** | UI bug, issue menor | <24 horas | Fix en siguiente release |

### Runbook P0 (fondos en riesgo)

```
1. PAUSAR vault → npx hardhat --network ronin pause (o via Sourcify write)
2. DETENER worker → Railway: stop service immediately
3. VERIFICAR invariante → correr monitoring/accounting-invariant.ts
4. COMUNICAR → Discord: "Operaciones pausadas por investigación de seguridad"
5. INVESTIGAR → Logs worker + txs recientes operator + identificar tx problemática
6. REMEDIAR → Fix + test en Saigon + deploy mainnet + unpause
7. POST-MORTEM → Root cause + actualizar threat model + agregar test
```

## Bug Bounty Program (Immunefi)

Lanzar post-MVP, antes de mainnet idealmente.

| Severidad | Reward | Cap |
|---|---|---|
| **Critical** | 10% del TVL en riesgo | **$50,000 max** (CryptoDuels MVP) |
| **High** | $5,000 - $10,000 | — |
| **Medium** | $1,000 - $2,500 | — |
| **Low** | $100 - $500 | — |

**Scope:** Smart contracts + Backend worker + Frontend. Fuera de scope: third-party services, social engineering.

## Lo que SÍ tenemos bien

| Área | Herramienta/Práctica | Estado |
|---|---|---|
| Static analysis contratos | Slither | Configurado |
| SAST backend/frontend | Semgrep Pro v1.185.0 (OWASP + security-audit + Guardian) | Autofix public beta, Multimodal AI+rule-based detection, Guardian (27 AI Security + 122 Pro rules real-time), `--x-rule-validation=core-only`, `--lang ql` eliminado (v1.180), pnpm-lock.yaml multi-doc parseado (v1.183) |
| Pre-commit review | GGA hooks (design + convention) | Configurado |
| Supply chain | Socket.dev | Integrado via GitHub — Suno/Shai-Hulud worm (jul 2026), jscrambler compromised (jul 2026), Fake Corepack infostealer (Jul 24), GitHub Actions → cPanel abuse (Jul 22), npm v12 install scripts OFF by default, SLSA v1.2 Build+Source Track (approved), Mini Shai-Hulud Wave 4 (provenance robada → behavioral analysis mandatory), slopsquatting de LLMs (53 targets), AI Agent phishing social engineering (UK Cyber Test), PolinRider N.K.-linked campaign (npm/PyPI) — Socket Certified Patches (Jul 27), Socket MCP (7 tools) ([socket.dev/blog/npm-12](https://socket.dev/blog/npm-12), [socket.dev/blog/suno-breach-shai-hulud-worm](https://socket.dev/blog/suno-breach-shai-hulud-worm), [socket.dev/blog/slopsquatting-targets-across-frontier-llms](https://socket.dev/blog/slopsquatting-targets-across-frontier-llms), [socket.dev/blog/ai-agent-open-source-malware](https://socket.dev/blog/ai-agent-open-source-malware), [socket.dev/blog/polinrider-north-korea-linked-supply-chain-campaign-expands](https://socket.dev/blog/polinrider-north-korea-linked-supply-chain-campaign-expands)) |
| Security IaC | Semgrep .tofu | v1.179.0 — soporte OpenTofu para IaC + **bun.lock parsing** (nueva superficie supply chain). CryptoDuels usa `pnpm-lock.yaml` como lockfile; bun.lock support es capacidad de detección general para proyectos que usen bun. [github.com/semgrep/semgrep/releases/tag/v1.179.0](https://github.com/semgrep/semgrep/releases/tag/v1.179.0) |
| Security docs | docs/product/SECURITY.md con invariantes y edge cases | Escrito |
| Guard rules | 47 dangerous command patterns | Configurado |
| Fuzz testing skill | Foundry fuzz skill documentado | Disponible |
| Solidity conventions | UUPS, CEI, custom errors, SafeERC20, events, OZ v5.7.0 (`BlockHeader`, `SimulateCall`, RateLimiter, Create3, ERC1967Clones, Paymaster, EIP712 ShortString) | Documentados |
| WS security patterns | SIWE, rate limiting, heartbeat, Zod validation | Documentados |

## Limitación honesta

Datos 2026 (publicados en investigaciones del sector):
- **Tools automaticas detectan ~40%** de hallazgos vs. human-only (sube de ~30% en 2025 gracias a AI-assisted: OZ Contracts MCP + Claude/CertiK) — *Aderyn MCP retirado con Aderyn (2026-11-13)*
- **70-90% cobertura** alcanzable con toolchain completo (Slither + Medusa + Foundry + Certora + AI review)
- **10-30% restante** = razonamiento humano experto sobre business logic, novel attack chains, economic exploits
- **2026 stats**: $3.4B perdidos — Proxy/Upgradeability nueva categoría OWASP SC #10. Business Logic sube a #2. Access Control sigue #1 ($953M). Cross-chain MEV: $5.27M via source-chain event leakage (Symbiosis, Aug-Oct 2025, OWASP SC Top 10:2026)
- **Supply chain 2026**: Suno breach via Shai-Hulud worm (Jul 16), jscrambler compromised via preinstall hook (Jul 11), Miasma v3 hits 4 AsyncAPI packages (Jul 14), Fake Corepack Site infostealer+proxyware (Jul 24), Large-Scale GitHub Actions Abuse → cPanel exploitation (Jul 22), npm v12 GA cambia install scripts a OFF by default (reduce riesgo pero pnpm 11.10 hardenes _auth — tokens atados a registry URL) — Mini Shai-Hulud Wave 4 (provenance robada → behavioral analysis mandatory), slopsquatting de LLMs (53 targets across 5 frontier LLMs), AI Agent social engineering phishing (UK Cyber Test), PolinRider N.K.-linked campaign (npm/PyPI) — Socket Certified Patches (Jul 27), SLSA v1.2 approved — Socket MCP (7 tools) ([slsa.dev/spec/v1.2](https://slsa.dev/spec/v1.2/), [socket.dev/blog/npm-12](https://socket.dev/blog/npm-12), [socket.dev/blog/suno-breach-shai-hulud-worm](https://socket.dev/blog/suno-breach-shai-hulud-worm), [socket.dev/blog/slopsquatting-targets-across-frontier-llms](https://socket.dev/blog/slopsquatting-targets-across-frontier-llms), [socket.dev/blog/ai-agent-open-source-malware](https://socket.dev/blog/ai-agent-open-source-malware), [socket.dev/blog/polinrider-north-korea-linked-supply-chain-campaign-expands](https://socket.dev/blog/polinrider-north-korea-linked-supply-chain-campaign-expands))
- **GitHub Actions**: `pull_request_target` con checkout de código PR ahora bloqueado por defecto por GitHub (Jun 2026) — proyectos que aún lo usan deben migrar ([socket.dev/blog/github-actions-checkout-blocks-pull-request-target-checkouts](https://socket.dev/blog/github-actions-checkout-blocks-pull-request-target-checkouts))
- **Audited apps = 10.8% of exploit losses** — tener audit no garantiza seguridad; exploits atacan business logic
- **2026 trend**: AI dev tools introducen nuevos vectores — exposición de credentials a 2x rate vs human-only
- **Zealynx 2026**: 5 touchpoints recomendados (architecture → mid-dev → pre-launch → fix-review → post-deploy). Red team cada 6-12 meses

**Para CryptoDuels MVP**: con self-audit riguroso + AI-review + bug bounty desde día 1, alcanzamos cobertura suficiente para TVL bajo (< $500K). Para escalar a TVL > $1M sin auditoria externa = **negligencia**.

## Referencias detalladas

- `references/threat-model-template.md` — Template STRIDE para CryptoDuels
- `references/static-analysis-playbook.md` — Comandos paso a paso, interpretación, false positives
- `references/manual-review-checklist.md` — OWASP SC Top 10 + 12 vectores con ubicaciones de código
- `references/continuous-security.md` — CI pipeline, OZ Monitor, Immunefi, incident response
- `references/invariant-tests.md` — Foundry invariants, Medusa properties, Certora specs
- `references/pre-audit-readiness.md` — Checklist pre-audit externo: code freeze, 100% branch, invariants list, scope doc
- `references/audit-firms-2026.md` — Comparativa Cyfrin/Sherlock/OZ/ToB/Code4rena, booking queues, estrategia por budget
- `references/findings-contract.md` — Veredictos `confirmed`/`needs_validation`/`rejected`, test de admisibilidad de 6 campos, anclas de severidad, fingerprint del root cause, refutación independiente, anti-patrones de reporte
- `references/coverage-claims.md` — Afirmación de cobertura: unidad (surface × boundary × subsystem × attack class), estados, qué NO es evidencia de cobertura, formato mínimo
