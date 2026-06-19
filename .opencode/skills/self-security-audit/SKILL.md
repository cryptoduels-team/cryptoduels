---
name: self-security-audit
description: >
  Auto-auditoría de seguridad enterprise-grade para CryptoDuels sin depender
  de auditorías externas. Toolchain completo (Certora, Slither, Aderyn, Mythril,
  Foundry, Echidna, Medusa, Semgrep, OWASP ZAP), metodología de 6 fases
  replicando Trail of Bits/Cyfrin/OpenZeppelin, 12 vectores de ataque específicos,
  OWASP SC Top 10 2026, plan de seguridad continua.
  Triggers: audit, security audit, auto-audit, self-audit, penetration test,
  vulnerability assessment, security review, blindar, fortalecer.
  Verified: 2026-06-18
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
| 2. Static Analysis | `slither-analysis`, `aderyn-analysis` | Config de detectors, false positives Ronin/UUPS, triage |
| 3. Invariant Testing | `contract-invariant-testing` (no es de seguridad pero es critica aqui) | Foundry invariants, Echidna, handler contracts |
| 4. Formal Verification | (sin skill dedicada — usar references/invariant-tests.md) | Certora CVL specs |
| 5. Manual Review | `defi-security` + `security-hardening-app` + `vulnerability-scanner` | OWASP SC checklist, CSP/CORS/headers, supply chain |
| 6. Continuous | `blockchain-game-security` + `gnosis-safe-multisig` | GGA rules para CI, multisig para owner operations |

**Skills complementarias** (cargar segun contexto):
- `chess-anti-cheat` — cuando audites juegos de habilidad (timing analysis, engine detection)
- `gnosis-safe-multisig` — cuando configures ownership del Vault (transferOwnership a Safe)

## Toolchain completo (todo gratis)

### Versiones actuales (junio 2026)

| Herramienta | Version | Fecha release / estado |
|---|---|---|
| Slither | 0.11.5 | Enero 2026 (last release, sigue activo) |
| Aderyn | 0.6.8 | Enero 2026 (MCP integration graduada) |
| Mythril | latest (pip) | Activo |
| Foundry | latest (main) | Invariant testing inline config, symbolic exploration bounds |
| Echidna | **2.3.2** | Marzo 2026 — Foundry test support, corpus shrinking, Etherscan coverage |
| Medusa | **v1.5.1** | Marzo 2026 — `assert*` cheatcodes, corpus clean, parallel replay, memory leak fixes |
| Halmos | latest | 2026 — symbolic verification para precision proofs |
| Certora Prover | **8.13.0** | Mayo 2026 — CVL 2, `links` block, `safeCasting`, `@withrevert`, strong invariants |
| Semgrep | latest | Activo |
| OWASP ZAP | 2.17.0 | 2026 |
| TruffleHog | latest | Activo (800+ detectors) |

### Capa de contratos

| Herramienta | Tipo | Qué detecta | Comando |
|---|---|---|---|
| **Slither** v0.11.5 | Análisis estático | 92+ detectores: reentrancy, unchecked transfers, transient storage, entry-points, upgradeability (Ronin hack check) | `cd contracts && slither . --hardhat-ignore-compile` |
| **Aderyn** v0.6.8 (Cyfrin) | Análisis estático | 100+ detectors: AST traversal, centralización, via_ir semantic ordering | `cd contracts && aderyn .` |
| **Mythril** | Ejecución simbólica | Reentrancy, integer overflow, unchecked calls, EVM bytecode | `myth analyze contracts/src/CryptoDuelsVault.sol --solv 0.8.28` |
| **Foundry** latest | Fuzz testing | `forge invariant` stateful, inline config (`/// forge-config:`), symbolic exploration bounds, EIP-7702 cheatcodes, afterInvariant() hook | `cd contracts && forge test --match-contract Invariant --gas-report` |
| **Echidna** v2.3.2 | Property testing | Propiedades violadas, multi-solver. **Maintenance Mode** desde 2026 — usar Medusa para casos nuevos. Soporte Foundry tests, corpus shrinking, Etherscan coverage | `echidna contracts/test/VaultEchidna.sol --contract VaultEchidna` |
| **Medusa** v1.5.1 | Parallel fuzz testing | Successor oficial de Echidna — coverage-guided, parallelizado (Go), mutational. `assert*` cheatcodes, `corpus clean` command, parallel corpus replay | `medusa fuzz --target contracts/test/VaultMedusa.sol` |
| **Halmos** | Symbolic verification | **Precision proofs** ligeras sin escribir CVL — symbolic execution puro, ideal para invariantes simples antes de escalar a Certora | `halmos --contract CryptoDuelsVault` |
| **Certora Prover** v8.13.0 | Verificación formal | Prueba matematica. CVL 2 (certora-cli 4.0+), `links` block, `safeCasting` built-in, `@withrevert`, strong `requireInvariant`, `uncheckedOverflow` | `certoraRun --server ronin contracts/src/CryptoDuelsVault.sol --verify CryptoDuelsVault:specs/vault.spec` |
| **Solhint** | Linter | Style, mejores prácticas, security rules | `solhint 'contracts/src/**/*.sol'` |
| **Gas reports** | DoS prevention | Funciones que excedan gas limit del bloque | `cd contracts && forge test --gas-report` |

### Capa backend (Node.js / WebSocket)

| Herramienta | Tipo | Qué detecta | Comando |
|---|---|---|---|
| **Semgrep Pro** | SAST | OWASP Top 10, injection, auth bypass, security-audit + p/smart-contracts (Decurity rules) | `semgrep scan --config=p/owasp-top-ten --config=p/security-audit` |
| **pnpm audit** | Deps | CVEs conocidas en dependencias (npm advisory DB) | `pnpm audit --audit-level=moderate` |
| **Snyk** (free tier) | Deps + remediation | CVEs + sugerencias de fix (400 tests/mes free) | `snyk test` |
| **Socket.dev** | Supply chain | Typosquatting, malware en deps | GitHub integration (ya activo) |
| **OWASP ZAP** v2.17.0 | DAST | XSS, CSRF, injection, WS fuzzing, OWASP PTK add-on, reduced duplicate alerts | `docker run -t zaproxy/zap-stable zap-baseline.py -t https://target` |
| **TruffleHog** | Secret scanning | 800+ credential types con verificacion activa, TruffleHog Analyze (permisos de keys) | `trufflehog git file://. --only-verified` |

### Capa frontend (Next.js)

| Herramienta | Tipo | Qué detecta |
|---|---|---|
| **CSP Evaluator** | Headers | CSP bypass vectors — https://csp-evaluator.withgoogle.com/ |
| **SecurityHeaders.com** | Headers | CSP, HSTS, X-Frame-Options, Permissions-Policy |
| **Mozilla Observatory** | Headers + TLS | HTTP headers, TLS, cookies — https://observatory.mozilla.org/ |
| **Semgrep** | SAST | XSS, dangerouslySetInnerHTML, eval(), URL no validadas |

### Prioridad de adopcion

| Prioridad | Herramienta | Capa | Estado actual | Accion |
|---|---|---|---|---|
| **P0** | Certora Prover v8.13 | Contratos | NO TENEMOS | CVL 2, `links` block, `safeCasting`, `@withrevert`, strong invariants + CVL specs |
| **P0** | Foundry latest invariant tests | Contratos | Skill existe, faltan tests | Inline config, symbolic bounds, afterInvariant() hook |
| **P0** | TruffleHog CI | Cross | NO TENEMOS | 800+ detectors, TruffleHog Analyze para impacto de keys |
| **P1** | Medusa v1.5.1 (actualizado) | Contratos | NO TENEMOS | `assert*` cheatcodes, corpus clean, parallel replay, memory leak fixes |
| **P1** | Mythril | Contratos | NO TENEMOS | Symbolic execution, complementa Slither estatico |
| **P1** | Echidna v2.3.2 | Contratos | NO TENEMOS | Foundry test support, corpus shrinking, Etherscan coverage |
| **P1** | OWASP ZAP v2.17.0 | Backend/Frontend | NO TENEMOS | PTK add-on, bare Docker para CI, reduced duplicate alerts |
| **P1** | Semgrep + Decurity rules | Contratos | Parcial (solo backend) | Agregar `p/smart-contracts` para Solidity |
| **P2** | Snyk free | Backend | NO TENEMOS | Complementar pnpm audit |
| **P2** | SecurityHeaders.com | Frontend | NO TENEMOS | Escanear post-deploy |

### Tendencia 2026: AI-assisted security

- **Echidna MCP** (v2.3.2-agents-preview): workers reemplazados por agentes colaborativos con MCP server — query status, inspect coverage, inject fuzz transactions (experimental)
- **Certora AI Composer**: generacion de specs CVL asistida por AI (open-source)
- **AI-assisted invariant discovery**: Certora auto-invariant + Medusa ML-guided mutation
- **OpenZeppelin AI code gen + Contracts MCP**: codigo seguro auto-genenerado segun sus standards. Reportan **50% menos tiempo de audit**
- **Cyfrin Aderyn MCP**: Aderyn callable directo desde Claude Code/Cursor (graduado 2026)
- **Cyfrin AI First Flights + Solodit API** (49K findings) — sin "AI Auditor" standalone aun
- **CertiK AI Auditor**: public testing abril 2026, **88.6% accuracy** en 35 hacks 2026
- **Coinbase Frosty** (interno, abril 2026): full audit en 1-2h, ~1/100 del costo manual
- **AI tools detection rate**: ~40% findings vs human-only (sube de ~30% que reportaba 2025)
- **Consenso 2026 = HIBRIDO**: AI primer paso (triage/atack-paths) → human business logic. AI no reemplaza, multiplica
- Tendencia general: atacantes encadenan vulnerabilidades (flash loan + oracle + upgrade governance)
- **Sherlock 2026 self-audit guide**: framework estructurado de 5 pasos (scope → threat model → tests → fix → external prep) — ver https://sherlock.xyz/post/audit-your-own-smart-contract-before-hiring-an-auditor-2026-guide

### AI auditors aplicados a CryptoDuels

| Tool | Estado | Uso recomendado en CryptoDuels |
|---|---|---|
| **Claude Opus** (este modelo) | Disponible | Code review pre-PR, threat model brainstorm, generacion de tests de vulnerabilidad |
| **Aderyn MCP** | Production | Static analysis on-demand desde el editor (segunda opinion a Slither) |
| **OpenZeppelin Contracts MCP** | Production | Validar que UUPS/SafeERC20/AccessControl siguen standards OZ v5 |
| **Cyfrin Solodit API** | Beta (acceso vetted) | Buscar findings historicos en proyectos similares (DeFi P2P, vaults, VRF) |
| **CertiK AI Auditor** | Public testing 2026 | Evaluar antes de mainnet — 88.6% accuracy probada en hacks reales |
| **Coinbase Frosty** | Interno (no publico) | No disponible — referencia de capacidad esperada |
| **Cyfrin AI Auditor (standalone)** | NO existe aun | Esperar anuncio oficial — monitorear cyfrin.io/blog |

## Workflow integrado del toolchain (orden canonico)

Esta skill orquesta otras skills. El orden NO es arbitrario — cada herramienta consume el output de la anterior y el costo aumenta progresivamente:

```
1. Slither      (segundos, AST)             → first-pass cheap, marca todo lo obvio
2. Aderyn       (segundos, AST)             → segunda opinion, distinta filosofia detector
3. Halmos       (minutos, symbolic)         → precision proofs ligeras (sin escribir CVL)
4. Medusa       (horas, parallel fuzz)      → coverage-guided invariantes; supera Echidna
5. Foundry      (horas, stateful invariant) → afterInvariant() + inline config
6. Certora      (horas-dias, formal)        → solo invariantes criticas (las 4 del Vault)
7. AI review    (asincrono)                 → Claude Opus + Aderyn MCP + OZ Contracts MCP
8. Manual       (horas humanas)             → 12 vectores + OWASP SC + business logic
```

**Regla META**: NO saltear pasos. Si Slither encuentra issues, fixear ANTES de correr Medusa — fuzz sobre codigo con bugs estaticos conocidos es desperdicio de CPU.

## Triage policy (false positives + severity)

Sin politica de triage, las herramientas generan ruido y nadie las ejecutan. Reglas META:

| Tipo finding | Accion obligatoria |
|---|---|
| **CRITICAL** (drain, bypass auth, upgrade hijack) | BLOQUEA merge. Fix antes de PR. Crear test de regresion |
| **HIGH** (logica rota, DoS permanente) | BLOQUEA mainnet deploy. OK en testnet con tracking issue |
| **MEDIUM** (best practice, gas, info leak) | Issue con etiqueta `security-medium`. Fix en sprint actual o siguiente |
| **LOW / INFO** | Triage en batch mensual. Documentar si se descarta |
| **False positive** | NUNCA borrar — anotar en `references/static-analysis-playbook.md` con justificacion del por que (linea + commit) |

**Severity unificada (CVSS-style)**:
- CRITICAL ≥ 9.0 (perdida directa de fondos o control total)
- HIGH 7.0–8.9 (perdida indirecta o degradacion mayor)
- MEDIUM 4.0–6.9 (riesgo limitado o requiere combinacion)
- LOW < 4.0 (best practice, info leak menor)

**Cross-tool dedupe**: si Slither + Aderyn reportan lo mismo → 1 finding. Si discrepan → revisar manualmente.

## Pre-deploy gate criteria

Checklist binaria antes de QUALQUIER deploy a Ronin mainnet. Si falta UN item, NO se deploya.

### Bloqueantes (criticos)

- [ ] Slither + Aderyn: 0 findings HIGH/CRITICAL sin justificacion documentada
- [ ] 4 invariantes formales del Vault: minimo Foundry + Halmos passing (Certora ideal)
- [ ] Medusa: ≥ 50K runs sin contraejemplo en las 4 invariantes
- [ ] Coverage de tests Solidity: ≥ 95% lines, ≥ 90% branches en Vault y GameResolver
- [ ] Storage layout test passing (UUPS proxy compatibility)
- [ ] TruffleHog en CI: 0 secrets verificados
- [ ] Semgrep `p/owasp-top-ten` + `p/security-audit`: 0 HIGH backend
- [ ] Owner del Vault = Gnosis Safe multisig (NUNCA EOA)
- [ ] OZ Monitor configurado en Saigon con alertas funcionales
- [ ] Script accounting invariant corriendo cada N bloques (verificado en testnet)
- [ ] Volume caps del operator implementados (Redis counter + auto-pause)
- [ ] Code freeze de 7 dias minimo (sin merges de logica nueva al branch de release)
- [ ] CertiK AI Auditor o equivalente ejecutado, findings triageados

### Recomendados (no bloqueantes, fuertemente sugeridos)

- [ ] Dual-audit externo si presupuesto disponible (ver seccion abajo)
- [ ] Bug bounty Immunefi listo para activarse en T+24h post-launch
- [ ] Incident response plan ensayado (drill P0 al menos 1 vez)
- [ ] Subgraph desplegado y funcional para reconstruccion historica

## Coverage targets por skill domain

Estas son las metricas que esta skill META exige a las skills hermanas. Si una skill no cumple → bloquea el pre-deploy gate.

| Skill domain | Target | Como se mide |
|---|---|---|
| `slither-analysis` | 0 HIGH+ unjustified | `slither . --fail-high` en CI |
| `aderyn-analysis` | 0 HIGH+ unjustified | `aderyn .` exit code |
| `contract-invariant-testing` | 4/4 invariantes Vault verificadas | Foundry + Halmos passing reports |
| `foundry-fuzz-testing` | 50K runs, depth 500, 0 contraejemplos | `forge test --invariant` summary |
| `solidity-testing` | ≥ 95% lines, ≥ 90% branches | `forge coverage --report summary` |
| `defi-security` | OWASP SC 2026 1-10 verificados | `references/manual-review-checklist.md` checked |
| `blockchain-game-security` | Full-stack threat model documentado | `docs/SECURITY.md` updated |
| `siwe-authentication` | Replay protection + nonce queue verified | Vitest passing + integration test |
| `operator-wallet-management` | Volume caps + balance monitoring | Redis counter + Sentry alert configurada |
| `gnosis-safe-multisig` | Owner Vault = Safe address | `vault.owner() == SAFE_ADDR` test |
| `secrets-management` | TruffleHog 0 verified secrets | CI job passing |

## Audit externo — firmas, costes y preparación

Self-audit no reemplaza auditoria profesional para protocolos con TVL real.

**Ver referencias detalladas:**
- `references/audit-firms-2026.md` — comparativa Cyfrin/Sherlock/OZ/ToB/Code4rena, booking queues, estrategia por budget
- `references/pre-audit-readiness.md` — checklist completo de audit-readiness (código, cobertura, invariants, scope doc, timeline)

**2026 pricing snapshot:**

| Tipo | Costo aprox | Cuándo |
|---|---|---|
| **Single audit** Cyfrin/Sherlock | $25–45K | MVP con TVL bajo (< $500K esperado) |
| **Hybrid** tier-2 + contest | $40–80K | Mejor cobertura por coste — recomendado |
| **Dual audit** (Cyfrin + Sherlock/OZ) | $65–120K | TVL esperado > $1M, antes de mainnet |
| **Contest** Code4rena/CodeHawks | $30–100K (prize pool) | Complemento o alternativa rápida (sin queue) |
| **Bug bounty** Immunefi Critical tier | 10% TVL cap, max $50K | Post-launch SIEMPRE — incentivo continuo |

**Booking queues 2026**: top-tier firms tienen 4–12 semanas de espera. Reservar con **2–3 meses** de antelación. Urgency premium: 30–50% extra.

**Reducción de coste**: invariant tests + fuzz completos → −15–25% del presupuesto. Prep = ahorro de $20–50K.

**CryptoDuels policy**: ver `references/audit-firms-2026.md` para decisión por etapa.

**MiCA EU**: si CryptoDuels opera USDC en jurisdiccion EU con calificacion regulatoria, audits externos pueden ser requisito legal (no solo recomendacion).

## Metodología de 6 fases

Adaptada de Trail of Bits, OpenZeppelin y Cyfrin. Estimación total: ~20h para una auditoría completa.

### Fase 1: Threat Model (~2h)

> Cargar `defi-security` para threat model completo y `blockchain-game-security` para vectores full-stack.

Documentar activos, actores, superficie de ataque antes de tocar herramientas.

**Ejecutar:** Ver `references/threat-model-template.md`

Checklist rápido:
- [ ] Diagrama de flujo de fondos actualizado
- [ ] Trust boundaries identificados (on-chain vs off-chain vs user)
- [ ] Actores enumerados con sus privilegios
- [ ] STRIDE analysis por componente (Spoofing, Tampering, Repudiation, Information Disclosure, DoS, Elevation of Privilege)
- [ ] **ASTRIDE** si hay AI agents: agrega categoría "A" — AI Agent-Specific Attacks (nueva en 2026)
- [ ] Threat model documentado en `docs/SECURITY.md`

### Fase 2: Análisis estático automatizado (~1h)

> Cargar `slither-analysis` para config de detectors y `aderyn-analysis` para centralización.

Ejecutar todas las herramientas estáticas, triagear resultados.

**Ejecutar:** Ver `references/static-analysis-playbook.md`

Checklist rápido:
- [ ] Slither: triagear findings, documentar false positives con justificación
- [ ] Aderyn: segunda opinión, comparar con Slither
- [ ] Mythril: ejecución simbólica del Vault y cada Resolver
- [ ] Semgrep: OWASP Top 10 + security-audit en backend y frontend
- [ ] Solhint: security rules en contratos
- [ ] TODOS los findings documentados (incluso false positives)

### Fase 3: Invariant Testing (~4h)

> Ver tambien skill `contract-invariant-testing` para patrones Foundry/Echidna/Medusa avanzados.

Las 4 invariantes formales del Vault — el corazon de la seguridad.

**Ejecutar:** Ver `references/invariant-tests.md`

Checklist rapido:
- [ ] Foundry latest invariant tests inline config para las 4 invariantes (afterInvariant() hook para metricas)
- [ ] Medusa v1.5.1: parallelized coverage-guided fuzzing como complemento principal (reemplaza Echidna para la mayoria de casos)
- [ ] Echidna v2.3.2: Foundry test support para analisis exhaustivo de single-tx paths
- [ ] Fuzz con inputs extremos: 0, MAX_UINT, address(0)
- [ ] Coverage-guided fuzzing con `corpus_dir` (Foundry) y corpus de Medusa
- [ ] Minimo 10,000 runs, depth 500

### Fase 4: Verificacion formal (~4h)

Prueba matematica de invariantes con Certora Prover v8.13.0 (gratis desde 2025).

**Ejecutar:** Ver `references/invariant-tests.md` (seccion Certora)

Checklist rapido:
- [ ] Certora CVL 2 spec para invariante de solvencia (minimo)
- [ ] Certora CVL 2 spec para inDuel consistency
- [ ] Certora CVL 2 spec para fee exactness
- [ ] Certora CVL 2 spec para VRF idempotency
- [ ] Usar `links` block (nuevo en CVL 2) para bind storage vars directamente en spec
- [ ] Usar `safeCasting` built-in rule para detectar casting out-of-bounds
- [ ] Usar `@withrevert` para capturar reverts en llamadas Solidity/CVL
- [ ] Usar strong `requireInvariant` para reducir false counterexamples post-external-call
- [ ] Todos los contraejemplos investigados y resueltos

### Fase 5: Revisión manual (~4h)

> Cargar `security-hardening-app` para CSP/CORS/headers y `vulnerability-scanner` para OWASP/supply chain.

OWASP SC Top 10 2026 (oficial, publicado febrero 2026, basado en 122 incidentes y $905M en perdidas 2025) + 12 vectores especificos de CryptoDuels. Cambio clave: reentrancy baja a #8, proxy bugs nuevo en #10. Access control sigue #1 (75% de exploits 2025).

**Ejecutar:** Ver `references/manual-review-checklist.md`

Checklist rápido:
- [ ] SC01-SC10 verificados con código específico
- [ ] 12 vectores de ataque revisados (ver tabla abajo)
- [ ] Backend: SIWE, WS, operator wallet, rate limiting
- [ ] Frontend: CSP, CORS, input validation, secrets
- [ ] Testing dinámico: ZAP baseline + WS fuzzing

### Fase 6: Seguridad continua

> Cargar `blockchain-game-security` para GGA CI rules y `gnosis-safe-multisig` para setup de owner.

Pipeline CI, monitoreo on-chain, bug bounty, incident response.

**Ejecutar:** Ver `references/continuous-security.md`

Checklist rápido:
- [ ] GitHub Actions security pipeline (6 jobs)
- [ ] OpenZeppelin Monitor configurado
- [ ] Script de invariante de contabilidad corriendo cada N bloques
- [ ] Bug bounty en Immunefi (post-MVP)
- [ ] Incident response plan formalizado

## 12 vectores de ataque (ranked by risk)

| # | Vector | Riesgo | Descripción del ataque | Nuestra mitigación | Estado |
|---|---|---|---|---|---|
| 1 | **Operator wallet compromise** | CRÍTICO | Key comprometida → duelos fraudulentos → drain fondos | onlyOperator, env sealed, volume caps, balance monitoring | Volume caps: GAP |
| 2 | **Vault business logic** | CRÍTICO | Error lógico → withdraw más de lo depositado, doble resolución | 4 invariantes formales, Certora, fuzz 10K+ runs | Invariant tests: GAP |
| 3 | **UUPS proxy upgrade** | CRÍTICO | Storage collision, _authorizeUpgrade sin protección, re-initialize | onlyOwner, initializer, storage layout tests | Multisig owner: GAP |
| 4 | **VRF manipulation** | ALTO | Coordinador censura/retrasa callback, influye resultados | Timeout + cancelación, late callback check, monitoring | VRF timeout: GAP |
| 5 | **USDC blacklist/freeze** | ALTO | Circle congela vault o jugador → fondos atrapados | Check blacklist pre-deposit, plan contingencia, diversificación | Blacklist check: GAP |
| 6 | **Front-running / MEV** | ALTO | Sequencer reordena cancelDuel antes de resolveGame | cancelDuel solo participante, timelock post-VRF, L2 FIFO | Bajo riesgo en L2 |
| 7 | **WebSocket attacks** | ALTO | CSWSH, message injection, session fixation, DoS | Origin validation, SIWE, rate limiting, Zod, heartbeat | ZAP WS fuzzing: GAP |
| 8 | **Sybil matchmaking** | MEDIO | Múltiples wallets → emparejarse consigo mismo → farmear | FIFO matching, IP monitoring, cooldown | Sybil detection: GAP |
| 9 | **Flash loan** | MEDIO | Flash loan → deposit → ventaja → withdraw en 1 tx | Off-chain matchmaking rompe atomicidad, ReentrancyGuard | Riesgo bajo |
| 10 | **Replay cross-chain** | MEDIO | Fork/L2 migration → replay de transacciones | ChainId en SIWE, EIP-712 domain separator, nonces | Cubierto |
| 11 | **Game manipulation** | BAJO-MEDIO | Bots, input injection en juegos de habilidad (post-MVP) | Commit-reveal, anti-cheat, server-authoritative | Post-MVP |
| 12 | **Tier arbitrage** | BAJO | Explotar diferencias de fees entre tiers | Fórmula fija, tiers predefinidos, invariante de fees | Cubierto |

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
| Sin ejecución simbólica | Solo Slither estático | Agregar Mythril al pipeline | 2h setup + 4h triaje |
| Owner key = deployer key | Sin multisig | Transferir ownership a Safe | 4h |
| Sin volume caps en operator | Duelos ilimitados posibles | Redis counter con TTL | 4h |
| Sin monitoreo on-chain | Ninguno | OZ Monitor + invariant script | 1 día |
| Sin secret scanning en CI | Ningún scanner | TruffleHog en GitHub Actions | 1h |

### ALTOS (primeros 30 días post-launch)

| Gap | Estado actual | Acción | Esfuerzo |
|---|---|---|---|
| Sin DAST | No hay ZAP | Configurar OWASP ZAP + baseline | 4h |
| Sin bug bounty | Sin programa | Registrar en Immunefi | 1-2 días |
| CSP no validado | Sin verificar | CSP Evaluator + SecurityHeaders | 1h |
| Sin Medusa | Solo Foundry fuzz | Agregar parallelized fuzzing | 1 día |
| Incident response no formalizado | Solo en docs internos | Formalizar en docs/SECURITY.md | 2h |

### MEDIOS (primeros 90 días)

| Gap | Estado actual | Acción | Esfuerzo |
|---|---|---|---|
| Sin Certora formal verification | No setup | Aprender CVL 2, escribir specs | 3-5 días |
| Sin Snyk | Solo pnpm audit | Snyk free tier | 1h |
| Sin sybil detection | Sin monitoreo | Heurísticas básicas | 1 día |
| Sin VRF response time monitoring | No tracked | Métricas custom | 2h |
| Sin USDC blacklist monitoring | No monitoreado | Listener eventos Blacklisted | 2h |

## Anti-patrones de seguridad

Cosas que parecen seguras pero NO lo son en nuestra arquitectura:

| Anti-patrón | Por qué es peligroso | Correcto |
|---|---|---|
| `require(msg.sender == operator)` sin volume cap | Operator comprometido = drain ilimitado | Volume caps + balance monitoring + auto-pause |
| `USDC.transfer()` sin SafeERC20 | Algunos ERC20 no retornan bool | Siempre `SafeERC20.safeTransfer()` |
| `balanceOf(vault)` para accounting | Cualquiera puede enviar USDC al vault y romper la contabilidad | Accounting interno con ghost variables |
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

Lanzar post-MVP, antes de mainnet idealmente. **Immunefi 2026 standard tiers** (CryptoDuels alineado con la norma):

| Severidad | Reward | Cap | Ejemplo |
|---|---|---|---|
| **Critical** | 10% del TVL en riesgo | **$50,000 max** (CryptoDuels MVP) | Drain de fondos, bypass auth, freeze contractual |
| **High** | $5,000 - $10,000 | — | Logica rota, DoS permanente |
| **Medium** | $1,000 - $2,500 | — | Info leak, DoS temporal |
| **Low** | $100 - $500 | — | Best practice violation |

> **Nota**: el cap Critical de $50K es razonable para MVP con TVL bajo. Cuando TVL crezca, ajustar el cap proporcionalmente (10% TVL es el estandar Immunefi para Critical).

**Scope:** Smart contracts + Backend worker + Frontend. Fuera de scope: third-party services, social engineering.

## Lo que SÍ tenemos bien

| Área | Herramienta/Práctica | Estado |
|---|---|---|
| Static analysis contratos | Slither + Aderyn | Configurado |
| SAST backend/frontend | Semgrep Pro (OWASP + security-audit) | Configurado |
| Pre-commit review | GGA hooks (design + convention) | Configurado |
| Supply chain | Socket.dev | Integrado via GitHub |
| Security docs | docs/SECURITY.md con invariantes y edge cases | Escrito |
| Guard rules | 47 dangerous command patterns | Configurado |
| Fuzz testing skill | Foundry fuzz skill documentado | Disponible |
| Security skills | defi-security, blockchain-game-security, security-hardening-app | Documentados |
| Solidity conventions | UUPS, CEI, custom errors, SafeERC20, events | Documentados |
| WS security patterns | SIWE, rate limiting, heartbeat, Zod validation | Documentados |
## Limitacion honesta

Datos 2026 (publicados en investigaciones del sector):
- **Tools automaticas detectan ~40%** de hallazgos vs. human-only (sube de ~30% en 2025 gracias a AI-assisted: Aderyn MCP + OZ Contracts MCP + Claude/CertiK)
- **70-90% cobertura** alcanzable con toolchain META completo (Slither + Aderyn + Halmos + Medusa + Foundry + Certora + AI review)
- **10-30% restante** = razonamiento humano experto sobre business logic, novel attack chains, economic exploits
- **2025 stats**: $4.0B perdidos en DeFi total — **$2.12B (53%) access control**, **$512M (12.8%) smart contract bugs**, resto (oracle/bridge/social)
- **2026 stats**: $3.4B perdidos — Proxy/Upgradeability entra como nueva categoría OWASP SC #10. Business Logic sube a #2. Access Control sigue #1 ($953M)
- **Audited apps = 10.8% of exploit losses** (2026 Software Security Report) — tener audit no garantiza seguridad; el patrón: audits evalúan code correctness, exploits atacan business logic
- **2026 trend**: AI dev tools introducen nuevos vectores — exposicion de credentials a 2x rate vs human-only ("AI fixes typos but creates timebombs")
- **Zealynx 2026 audit timeline**: 5 touchpoints recomendados (architecture review → mid-dev checkpoint → pre-launch audit → fix-review → post-deploy bytecode audit). Cadencia: red team cada 6-12 meses
- **Sherlock 2026 self-audit**: framework de 5 pasos (scope → threat model → tests → fix → external prep) — equipos que hacen self-audit serio entran a auditorias externas con menos blockers y rewrites
- Trail of Bits sigue usando Slither como primer paso en toda auditoria manual — no es opcional, es el baseline

**Para CryptoDuels MVP**: con self-audit riguroso + AI-review + bug bounty desde dia 1, alcanzamos cobertura suficiente para TVL bajo (< $500K). Para escalar a TVL > $1M sin auditoria externa = **negligencia**.

## Referencias detalladas

- `references/threat-model-template.md` — Template STRIDE para CryptoDuels
- `references/static-analysis-playbook.md` — Comandos paso a paso, interpretación, false positives
- `references/manual-review-checklist.md` — OWASP SC Top 10 + 12 vectores con ubicaciones de código
- `references/continuous-security.md` — CI pipeline, OZ Monitor, Immunefi, incident response
- `references/invariant-tests.md` — Foundry invariants, Echidna properties, Certora specs
- `references/pre-audit-readiness.md` — Checklist pre-audit externo: code freeze, 100% branch, invariants list, scope doc, timeline, reducción de coste
- `references/audit-firms-2026.md` — Comparativa Cyfrin/Sherlock/OZ/ToB/Code4rena, booking queues, estrategia por budget, red flags
