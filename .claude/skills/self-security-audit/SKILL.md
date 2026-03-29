---
name: self-security-audit
description: >
  Auto-auditoría de seguridad enterprise-grade para CryptoDuels sin depender
  de auditorías externas. Toolchain completo (Certora, Slither, Aderyn, Mythril,
  Foundry, Echidna, Semgrep, OWASP ZAP), metodología de 6 fases replicando
  Trail of Bits/Cyfrin, 12 vectores de ataque específicos, plan de seguridad
  continua. Triggers: audit, security audit, auto-audit, self-audit, penetration
  test, vulnerability assessment, security review, blindar, fortalecer.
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

### Capa de contratos

| Herramienta | Tipo | Qué detecta | Comando |
|---|---|---|---|
| **Slither** | Análisis estático | 92+ detectores: reentrancy, boolean equality, gas opt, variables no usadas | `cd contracts && slither . --hardhat-ignore-compile` |
| **Aderyn** (Cyfrin) | Análisis estático | AST traversal, centralización, vulnerabilidades comunes | `cd contracts && aderyn .` |
| **Mythril** | Ejecución simbólica | Reentrancy, integer overflow, unchecked calls, EVM bytecode | `myth analyze contracts/src/CryptoDuelsVault.sol --solv 0.8.28` |
| **Foundry invariant** | Fuzz testing | Invariantes de negocio rotas, edge cases con inputs aleatorios | `cd contracts && forge test --match-contract Invariant --gas-report` |
| **Echidna** | Property testing | Propiedades violadas con fuzzing guiado, secuencias largas | `echidna contracts/test/VaultEchidna.sol --contract VaultEchidna` |
| **Certora Prover** | Verificación formal | Prueba matemática de correctitud contra reglas CVL | `certoraRun contracts/src/CryptoDuelsVault.sol --verify CryptoDuelsVault:specs/vault.spec` |
| **Solhint** | Linter | Style, mejores prácticas, security rules | `solhint 'contracts/src/**/*.sol'` |
| **Gas reports** | DoS prevention | Funciones que excedan gas limit del bloque | `cd contracts && forge test --gas-report` |

### Capa backend (Node.js / WebSocket)

| Herramienta | Tipo | Qué detecta | Comando |
|---|---|---|---|
| **Semgrep Pro** | SAST | OWASP Top 10, injection, auth bypass, security-audit | `semgrep scan --config=p/owasp-top-ten --config=p/security-audit` |
| **pnpm audit** | Deps | CVEs conocidas en dependencias (npm advisory DB) | `pnpm audit --audit-level=moderate` |
| **Snyk** (free tier) | Deps + remediation | CVEs + sugerencias de fix (400 tests/mes free) | `snyk test` |
| **Socket.dev** | Supply chain | Typosquatting, malware en deps | GitHub integration (ya activo) |
| **OWASP ZAP** | DAST | XSS, CSRF, injection en runtime, WebSocket fuzzing | `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://target` |
| **TruffleHog** | Secret scanning | Credenciales activas en git history (800+ patterns) | `trufflehog git file://. --only-verified` |

### Capa frontend (Next.js)

| Herramienta | Tipo | Qué detecta |
|---|---|---|
| **CSP Evaluator** | Headers | CSP bypass vectors — https://csp-evaluator.withgoogle.com/ |
| **SecurityHeaders.com** | Headers | CSP, HSTS, X-Frame-Options, Permissions-Policy |
| **Mozilla Observatory** | Headers + TLS | HTTP headers, TLS, cookies — https://observatory.mozilla.org/ |
| **Semgrep** | SAST | XSS, dangerouslySetInnerHTML, eval(), URL no validadas |

### Prioridad de adopción

| Prioridad | Herramienta | Capa | Estado actual | Acción |
|---|---|---|---|---|
| **P0** | Certora Prover | Contratos | NO TENEMOS | Aprender CVL, escribir specs Vault |
| **P0** | Foundry invariant tests | Contratos | Skill existe, faltan tests | Escribir 4 invariantes formales |
| **P0** | TruffleHog CI | Cross | NO TENEMOS | Agregar a GitHub Actions |
| **P1** | Mythril | Contratos | NO TENEMOS | Agregar al pipeline |
| **P1** | Echidna | Contratos | NO TENEMOS | Complementar Foundry fuzz |
| **P1** | OWASP ZAP | Backend/Frontend | NO TENEMOS | Docker, configurar scans |
| **P2** | Snyk free | Backend | NO TENEMOS | Complementar pnpm audit |
| **P2** | SecurityHeaders.com | Frontend | NO TENEMOS | Escanear post-deploy |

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
- [ ] STRIDE analysis por componente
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

> Ver tambien skill `contract-invariant-testing` para patrones Foundry/Echidna avanzados.

Las 4 invariantes formales del Vault — el corazón de la seguridad.

**Ejecutar:** Ver `references/invariant-tests.md`

Checklist rápido:
- [ ] Foundry invariant tests para las 4 invariantes
- [ ] Echidna property tests como complemento
- [ ] Fuzz con inputs extremos: 0, MAX_UINT, address(0)
- [ ] Coverage-guided fuzzing con `corpus_dir` (Foundry v1.3+)
- [ ] Mínimo 10,000 runs, depth 500

### Fase 4: Verificación formal (~4h)

Prueba matemática de invariantes con Certora Prover (gratis desde 2025).

**Ejecutar:** Ver `references/invariant-tests.md` (sección Certora)

Checklist rápido:
- [ ] Certora CVL spec para invariante de solvencia (mínimo)
- [ ] Certora CVL spec para inDuel consistency
- [ ] Certora CVL spec para fee exactness
- [ ] Certora CVL spec para VRF idempotency
- [ ] Todos los contraejemplos investigados y resueltos

### Fase 5: Revisión manual (~4h)

> Cargar `security-hardening-app` para CSP/CORS/headers y `vulnerability-scanner` para OWASP/supply chain.

OWASP SC Top 10 (2026) + 12 vectores específicos de CryptoDuels.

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

Cada invariante debe ser verificada por al menos 2 herramientas (Foundry + Certora, o Foundry + Echidna).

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
| Sin Echidna | Solo Foundry fuzz | Agregar property tests | 1 día |
| Incident response no formalizado | Solo en docs internos | Formalizar en docs/SECURITY.md | 2h |

### MEDIOS (primeros 90 días)

| Gap | Estado actual | Acción | Esfuerzo |
|---|---|---|---|
| Sin Certora formal verification | No setup | Aprender CVL, escribir specs | 3-5 días |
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

Lanzar post-MVP, antes de mainnet idealmente.

| Severidad | Reward | Ejemplo |
|---|---|---|
| Crítico | $5,000 - $50,000 | Drain de fondos, bypass auth |
| Alto | $1,000 - $5,000 | Lógica rota, DoS permanente |
| Medio | $500 - $1,000 | Info leak, DoS temporal |
| Bajo | $100 - $500 | Best practice violation |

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

## Limitación honesta

Las herramientas automáticas detectan ~8-20% de bugs explotables (IEEE). La revisión manual experta es irremplazable. Con toolchain completo + invariant testing + formal verification, podemos acercarnos al 70-90% que logran auditorías profesionales. El 10-30% restante requiere ojos humanos expertos — de ahí la importancia del bug bounty en Immunefi.

## Referencias detalladas

- `references/threat-model-template.md` — Template STRIDE para CryptoDuels
- `references/static-analysis-playbook.md` — Comandos paso a paso, interpretación, false positives
- `references/manual-review-checklist.md` — OWASP SC Top 10 + 12 vectores con ubicaciones de código
- `references/continuous-security.md` — CI pipeline, OZ Monitor, Immunefi, incident response
- `references/invariant-tests.md` — Foundry invariants, Echidna properties, Certora specs
