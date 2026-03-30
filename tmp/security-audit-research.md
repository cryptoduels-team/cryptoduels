# Auditoria de seguridad CryptoDuels: investigacion completa

> Fecha: 2026-03-28 | Autor: Investigacion AI | Estado: Referencia viva
> Objetivo: Maximizar la seguridad de CryptoDuels sin auditores externos pagados.

---

## Indice

1. [Toolchain completo por capa](#1-toolchain-completo-por-capa)
2. [Metodologia de auto-auditoria](#2-metodologia-de-auto-auditoria)
3. [Vectores de ataque especificos de CryptoDuels](#3-vectores-de-ataque-especificos-de-cryptoduels)
4. [Plan de seguridad continua](#4-plan-de-seguridad-continua)
5. [Casos reales relevantes](#5-casos-reales-relevantes)
6. [Gaps en nuestra seguridad actual](#6-gaps-en-nuestra-seguridad-actual)

---

## 1. Toolchain completo por capa

### 1.1 Smart Contracts (Solidity)

#### Analisis estatico

| Herramienta | Tipo | Coste | Que detecta | Como ejecutar | Notas CryptoDuels |
|-------------|------|-------|-------------|---------------|-------------------|
| **Slither** | Estatico (Python) | Gratis/OSS | 92+ detectores: reentrancy, boolean equality, gas optimization, variables no usadas | `slither contracts/ --hardhat-ignore-compile` | YA TENEMOS. Desactivar detectores de false positives UUPS: `naming-convention` en proxies. Activar `reentrancy-eth`, `reentrancy-no-eth`, `unchecked-transfer`, `arbitrary-send-erc20`, `suicidal`, `uninitialized-state` |
| **Aderyn** (Cyfrin) | Estatico (Rust) | Gratis/OSS | AST traversal, vulnerabilidades comunes, centralizacion | `aderyn contracts/` | YA TENEMOS skill. Ultra-rapido (<1s por contrato). Genera report markdown. Usar como segunda opinion a Slither |
| **Solhint** | Linter | Gratis/OSS | Style, mejores practicas, security rules | `solhint 'contracts/**/*.sol'` | YA TENEMOS. Configurar `.solhint.json` con plugin `security` |

#### Ejecucion simbolica

| Herramienta | Tipo | Coste | Que detecta | Como ejecutar | Notas CryptoDuels |
|-------------|------|-------|-------------|---------------|-------------------|
| **Mythril** | Simbolico (Python) | Gratis/OSS | Reentrancy, integer overflow, unchecked calls, gas limits, EVM bytecode analysis | `myth analyze contracts/CryptoDuelsVault.sol --solv 0.8.28` | RECOMENDADO AGREGAR. Complementa Slither porque explora caminos de ejecucion, no solo sintaxis. Lento (~5-20 min por contrato) pero encuentra bugs que Slither no puede |
| **Manticore** | Simbolico (Python) | Gratis/OSS | Analisis binario + contratos, deteccion mas profunda | `manticore contracts/CryptoDuelsVault.sol` | Opcional. Mas lento que Mythril, mejor para contratos muy complejos. Nuestros contratos son relativamente simples |

#### Verificacion formal

| Herramienta | Tipo | Coste | Que detecta | Como ejecutar | Notas CryptoDuels |
|-------------|------|-------|-------------|---------------|-------------------|
| **Certora Prover** | Verificacion formal (CVL) | **GRATIS** (open-source GPL v3 desde 2025) | Prueba matematica de correctitud contra reglas CVL. Explora TODOS los estados posibles | 1. Instalar: `pip install certora-cli` 2. Escribir specs en `.spec` (CVL) 3. `certoraRun contracts/CryptoDuelsVault.sol --verify CryptoDuelsVault:specs/vault.spec` | ALTAMENTE RECOMENDADO. Antes costaba >$200K. Ahora gratis. Ideal para probar invariantes del Vault: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`. Curva de aprendizaje empinada (CVL es un lenguaje nuevo) pero vale la pena para contratos con dinero real |

#### Fuzzing y testing de propiedades

| Herramienta | Tipo | Coste | Que detecta | Como ejecutar | Notas CryptoDuels |
|-------------|------|-------|-------------|---------------|-------------------|
| **Foundry (forge)** | Fuzz + Invariant | Gratis/OSS | Invariantes rotas, edge cases con inputs aleatorios | `forge test --match-contract Invariant` | YA TENEMOS skill. Desde v1.3.0: coverage-guided fuzzing con `corpus_dir`. Escribir invariantes para: solvencia del vault, consistencia inDuel, exactitud de fees, idempotencia VRF |
| **Echidna** | Property-based fuzzer (Haskell) | Gratis/OSS | Propiedades violadas, gas usage, test coverage | `echidna contracts/test/VaultEchidna.sol --contract VaultEchidna` | RECOMENDADO como complemento a Foundry. Mas maduro en property testing. Mejor cuando se necesita verificar propiedades especificas con inputs extremos. Trail of Bits lo usa en todas sus auditorias |
| **Medusa** | Fuzzer paralelo (Go) | Gratis/OSS (experimental) | Similar a Echidna pero parallelizado | `medusa fuzz` | Opcional. Experimental. Util si Echidna es demasiado lento |

#### Gas como seguridad (DoS)

| Herramienta | Como | Notas |
|-------------|------|-------|
| **Foundry gas reports** | `forge test --gas-report` | Verificar que ninguna funcion exceda el gas limit del bloque. Especialmente `resolveGame()` y loops sobre arrays |
| **Slither gas detectors** | `slither --detect constable-states,external-function` | Detecta optimizaciones de gas que tambien previenen DoS |
| **hardhat-gas-reporter** | Plugin en hardhat.config | YA DISPONIBLE en nuestro stack |

### 1.2 Backend (Node.js / WebSocket)

#### Dependencias y supply chain

| Herramienta | Coste | Que cubre | Como ejecutar | Limites free |
|-------------|-------|-----------|---------------|-------------|
| **pnpm audit** | Gratis (built-in) | Vulnerabilidades conocidas en dependencias (npm advisory DB) | `pnpm audit --audit-level=moderate` | Sin limite |
| **Snyk** | Free tier | Vulnerabilidades + remediation suggestions | `snyk test` / `snyk monitor` | 400 Open Source tests/mes. En monorepo con 3 package.json = 133 scans/mes. Suficiente para CI semanal |
| **Socket.dev** | YA INTEGRADO | Supply chain attacks, typosquatting, comportamiento sospechoso en dependencias | Integrado via GitHub app | Gratis para open source |
| **npm-check-updates** | Gratis | Detectar deps desactualizadas (indirectamente = security) | `npx ncu` | Sin limite |

#### DAST (Dynamic Application Security Testing)

| Herramienta | Coste | Que cubre | Como ejecutar | Notas CryptoDuels |
|-------------|-------|-----------|---------------|-------------------|
| **OWASP ZAP** | Gratis/OSS | XSS, SQL injection, CSRF, headers faltantes, WebSocket fuzzing | Docker: `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://target` | RECOMENDADO AGREGAR. Tiene soporte nativo para WebSocket: intercepta, analiza y fuzza trafico WS. Integrable en CI/CD. Rebautizado "ZAP by Checkmarx" pero sigue siendo gratis |
| **Akto** | Free tier | API security testing, OWASP Top 10 API | `docker-compose up` (self-hosted gratis) | Alternativa a ZAP para API-focused testing |

#### WebSocket especifico

| Herramienta | Como | Que verifica |
|-------------|------|-------------|
| **ZAP WebSocket tab** | Interceptar y fuzzer mensajes WS | Origin validation, autenticacion, inyeccion de mensajes, hijacking |
| **wscat** | `npx wscat -c wss://target` | Testing manual de protocolo WS |
| **Burp Suite Community** | Proxy + WebSocket interceptor | Manipulacion de mensajes WS (free edition tiene limitaciones) |

#### Codigo estatico backend

| Herramienta | Coste | Que cubre | Como ejecutar |
|-------------|-------|-----------|---------------|
| **Semgrep Pro** | YA TENEMOS | OWASP Top 10, security-audit rules, custom rules | `semgrep scan --config=p/owasp-top-ten --config=p/security-audit` |
| **ESLint security plugins** | Gratis | `eslint-plugin-security`, `eslint-plugin-no-secrets` | Agregar a `.eslintrc` |

### 1.3 Frontend (Next.js)

#### CSP y headers

| Herramienta | Coste | Que verifica | Como usar |
|-------------|-------|-------------|-----------|
| **Google CSP Evaluator** | Gratis (web) | Fortaleza de la politica CSP, bypasses conocidos | https://csp-evaluator.withgoogle.com/ |
| **SecurityHeaders.com** | Gratis (web) | CSP, HSTS, X-Frame-Options, Permissions-Policy, etc. | Escanear URL de produccion |
| **Mozilla Observatory** | Gratis (web) | HTTP headers, TLS, cookies, CSP | https://observatory.mozilla.org/ |
| **ZAP passive scan** | Gratis | Headers faltantes, cookies inseguras, CSP issues | Parte del scan automatico de ZAP |

#### XSS y CSRF

| Herramienta | Como | Notas |
|-------------|------|-------|
| **Semgrep** | YA TENEMOS reglas OWASP | Detecta `dangerouslySetInnerHTML`, `eval()`, URL no validadas |
| **ZAP active scan** | Fuzzing XSS automatico | Correr contra staging, NO produccion |
| **React built-in** | JSX escapa por defecto | Auditar manualmente cualquier uso de `dangerouslySetInnerHTML` |

#### Secret scanning

| Herramienta | Coste | Fortaleza | Como integrar | Recomendacion |
|-------------|-------|-----------|---------------|---------------|
| **Gitleaks** | MIT (gratis) | Rapido, 150+ patrones, ideal pre-commit, output SARIF | Pre-commit hook: `gitleaks protect --staged` CI: `gitleaks detect --source .` | PRIMERA PRIORIDAD. Instalar como pre-commit hook HOY |
| **TruffleHog** | OSS (gratis) | 800+ patrones, VERIFICA si credenciales estan activas, escanea S3/Docker/Slack | CI: `trufflehog git file://. --since-commit HEAD~1` Full scan: `trufflehog git file://.` | SEGUNDA PRIORIDAD. Agregar a CI/CD para escaneo profundo |
| **git-secrets** (AWS) | Apache 2.0 (gratis) | Solo AWS patterns | `git secrets --install` | Solo si usamos AWS (no es nuestro caso principal) |

**Recomendacion combinada:** Gitleaks como pre-commit (rapido, bloquea antes de push) + TruffleHog en CI (profundo, verifica credenciales activas).

### 1.4 Tabla resumen de prioridades

| Prioridad | Herramienta | Capa | Estado | Accion |
|-----------|-------------|------|--------|--------|
| P0 (critico) | Gitleaks pre-commit | Cross | NO TENEMOS | Instalar inmediatamente |
| P0 (critico) | Certora Prover | Contratos | NO TENEMOS | Aprender CVL, escribir specs para invariantes del Vault |
| P0 (critico) | Foundry invariant tests | Contratos | TENEMOS skill, faltan tests | Escribir invariantes: solvencia, inDuel, fees, VRF |
| P1 (alto) | Mythril | Contratos | NO TENEMOS | Agregar al pipeline de analisis |
| P1 (alto) | Echidna | Contratos | NO TENEMOS | Complementar Foundry fuzz con property testing |
| P1 (alto) | OWASP ZAP | Backend/Frontend | NO TENEMOS | Instalar Docker, configurar scans |
| P1 (alto) | TruffleHog CI | Cross | NO TENEMOS | Agregar a GitHub Actions |
| P2 (medio) | Snyk free | Backend | NO TENEMOS | `pnpm audit` cubre basico; Snyk agrega remediacion |
| P2 (medio) | SecurityHeaders.com | Frontend | NO TENEMOS | Escanear post-deploy |
| P3 (bajo) | Medusa | Contratos | NO TENEMOS | Solo si Echidna es insuficiente |
| P3 (bajo) | Manticore | Contratos | NO TENEMOS | Solo para analisis profundo puntual |

---

## 2. Metodologia de auto-auditoria

### 2.1 Que siguen los auditores profesionales

Basado en la metodologia de Trail of Bits, OpenZeppelin, y Cyfrin:

**Trail of Bits** no usa checklists. Usa:
- Razonamiento automatizado (Slither, Echidna, Medusa)
- Fuzzing de propiedades e invariantes
- Revision manual de arquitectura (threat modeling)
- Revision manual linea por linea del codigo
- Herramientas custom para componentes dificiles de analizar
- Revision semanal iterativa (no un solo pase)

**OpenZeppelin** sigue un proceso similar pero mas estructurado:
- Threat model primero
- Analisis estatico automatizado
- Revision manual del codigo
- Testing de invariantes
- Reporte con severidad clasificada

**Cyfrin** (Patrick Collins) enfatiza:
- Cobertura de tests >90% antes de cualquier auditoria
- Invariant testing como pilar central
- Documentacion completa del sistema
- Fuzz testing agresivo

### 2.2 Checklist de auto-auditoria para CryptoDuels

Adaptado de OWASP Smart Contract Top 10 (2026), OWASP Web Top 10, y metodologias de Trail of Bits / Cyfrin.

#### Fase 0: Preparacion (antes de auditar)

- [ ] Documentacion de arquitectura completa y actualizada (`docs/ARCHITECTURE.md`)
- [ ] Threat model documentado: actores, trust boundaries, flujo de fondos
- [ ] Test coverage >90% en contratos (unit + integration)
- [ ] Invariantes formales definidas por escrito
- [ ] NatSpec completo en todas las funciones publicas/externas
- [ ] Dependencias actualizadas (`pnpm audit` limpio)

#### Fase 1: Analisis estatico automatizado

- [ ] Slither: correr con todos los detectores, triagear resultados
- [ ] Aderyn: correr como segunda opinion
- [ ] Mythril: ejecucion simbolica del Vault y Resolvers
- [ ] Semgrep: OWASP Top 10 + security-audit en backend y frontend
- [ ] Solhint: security rules
- [ ] Documentar TODOS los findings, incluso false positives (con justificacion)

#### Fase 2: Testing de propiedades e invariantes

Las 4 invariantes formales de CryptoDuels:

1. **Invariante de solvencia (contabilidad)**
   ```
   sum(playerBalances[]) + sum(duelEscrows[]) == USDC.balanceOf(vault) - accumulatedFees
   ```
   - Test: Foundry invariant con ghost variables tracking deposits/withdrawals/fees
   - Test: Certora CVL rule

2. **Invariante inDuel**
   ```
   inDuel[player] == true <==> exists duel where duel.player1 == player || duel.player2 == player AND duel.status == ACTIVE
   ```
   - Test: Foundry invariant despues de cada secuencia de createDuel/resolveGame/cancelDuel

3. **Invariante de fees**
   ```
   fee == (2 * entryAmount * feeBps) / 10000
   ```
   - Test: Fuzz con todos los tiers y cantidades

4. **Invariante VRF (idempotencia)**
   ```
   Una vez que duel.status != ACTIVE, fulfillRandomSeed no puede cambiar nada
   ```
   - Test: Llamar fulfillRandomSeed multiples veces, verificar que solo la primera tiene efecto

- [ ] Foundry invariant tests para las 4 invariantes
- [ ] Echidna property tests como complemento
- [ ] Certora formal verification para invariante de solvencia (minimo)
- [ ] Fuzz testing de inputs extremos: amounts = 0, MAX_UINT, address(0), etc.

#### Fase 3: Revision manual (OWASP SC Top 10: 2026)

Revisar el codigo contra cada categoria:

| # | OWASP SC | Que verificar en CryptoDuels | Riesgo |
|---|----------|------------------------------|--------|
| SC01 | Access Control | `onlyOwner` en upgrade, `onlyOperator` en createDuel, `onlyVRF` en callback. Verificar que NO hay funciones privilegiadas sin modifier | CRITICO |
| SC02 | Business Logic | Flujo completo: deposit->match->createDuel->VRF->resolve->withdraw. Buscar edge cases: que pasa si un jugador deposita y retira entre match y createDuel? | CRITICO |
| SC03 | Price Oracle | No aplica directamente (no usamos oracles de precio). Pero el VRF ES un oraculo de aleatoriedad - verificar que no se puede manipular | MEDIO |
| SC04 | Flash Loan | Verificar que deposit()+withdraw() en la misma tx no da ventaja. Verificar que no se puede usar flash loan para bypassear balance checks | ALTO |
| SC05 | Input Validation | Validar: amount > 0, amount <= balance, tier valido, addresses != 0, duelId valido | ALTO |
| SC06 | Unchecked External | Verificar return values de USDC.transfer(), USDC.transferFrom(). Usar SafeERC20 | ALTO |
| SC07 | Arithmetic | Verificar calculo de fees (rounding), division por cero, overflow en fee accumulation | MEDIO |
| SC08 | Reentrancy | CEI pattern en withdraw(), cancelDuel(). ReentrancyGuard en funciones que mueven fondos | ALTO |
| SC09 | Overflow/Underflow | Solidity 0.8.28 tiene checks built-in. Verificar que no hay `unchecked {}` blocks peligrosos | BAJO |
| SC10 | Proxy/Upgrade | UUPS: verificar _authorizeUpgrade tiene onlyOwner. Verificar storage layout compatibility. Verificar que initialize() tiene initializer modifier | CRITICO |

#### Fase 4: Revision manual (backend + frontend)

| Area | Que verificar |
|------|---------------|
| **SIWE Auth** | Nonce aleatorio, replay protection, expiracion, domain binding |
| **WebSocket** | Origin validation, rate limiting por conexion, message size limits, auth en primer mensaje |
| **Operator wallet** | Nonce management, key storage seguro, balance monitoring |
| **CSP** | Nonce-based, no unsafe-inline, no unsafe-eval, script-src restrictivo |
| **CORS** | Origin allowlist estricto, no wildcard |
| **Input validation** | Zod schemas en todos los endpoints y mensajes WS |
| **Secrets** | No hay secrets en codigo, .env en .gitignore, variables de entorno validadas al startup |
| **Dependencies** | No deps abandonadas, no deps con vulnerabilidades conocidas |

#### Fase 5: Testing dinamico

- [ ] OWASP ZAP baseline scan contra staging
- [ ] ZAP WebSocket fuzzing contra el worker
- [ ] Test manual: 2 clientes WS simultaneos, flujo completo
- [ ] Test manual: intentar enviar mensajes WS sin autenticacion
- [ ] Test manual: intentar enviar mensajes WS con formato invalido
- [ ] Test manual: desconectar durante un duelo activo
- [ ] Test de carga: multiples conexiones WS simultaneas

#### Fase 6: Verificacion final

- [ ] Todos los findings documentados con severidad y estado
- [ ] Invariantes verificadas por al menos 2 herramientas
- [ ] Secret scan limpio (Gitleaks + TruffleHog)
- [ ] Headers de seguridad validados
- [ ] Test coverage reportado
- [ ] Reporte de auditoria generado (formato similar a auditorias profesionales)

### 2.3 Orden de operaciones recomendado

```
1. Preparacion (docs, tests, coverage)
       |
2. Analisis estatico automatizado (Slither + Aderyn + Mythril + Semgrep)
       |
3. Invariant testing (Foundry + Echidna)
       |
4. Verificacion formal (Certora Prover) -- en paralelo con 3
       |
5. Revision manual contra OWASP Top 10 SC + Web
       |
6. DAST (ZAP contra staging)
       |
7. Secret scanning (Gitleaks + TruffleHog full history)
       |
8. Reporte + remediation
       |
9. Re-test despues de fixes
```

### 2.4 Replicando auditorias profesionales con herramientas gratis

| Lo que hace Trail of Bits | Nuestro equivalente gratis |
|---------------------------|---------------------------|
| Slither customizado | Slither + Aderyn (doble cobertura) |
| Echidna/Medusa fuzzing | Foundry invariants + Echidna |
| Ejecucion simbolica interna | Mythril + Certora Prover |
| Threat modeling manual | Documentar en `docs/SECURITY.md` |
| Revision linea por linea | AI-assisted review (Semgrep + revision manual) |
| Crytic CI | GitHub Actions con Slither + Foundry + Gitleaks |
| Design assessment | Documentado en `docs/ARCHITECTURE.md` |

**Limitacion honesta:** Las herramientas automaticas detectan ~8-20% de bugs explotables segun investigacion IEEE. La revision manual experta es irremplazable. Pero con el toolchain completo + invariant testing + formal verification, podemos acercarnos al 70-90% que logran auditorias profesionales.

---

## 3. Vectores de ataque especificos de CryptoDuels

Ordenados por riesgo (impacto x probabilidad) para NUESTRA arquitectura:

### 3.1 CRITICO: Compromiso del operator wallet (hot wallet)

**Riesgo:** El operator tiene permisos para `createDuel()` (mueve fondos a escrow). Si la private key se compromete, el atacante puede crear duelos fraudulentos y resolver a favor de wallets controladas.

**Impacto:** Perdida total de fondos en escrow.

**Mitigacion existente:**
- Key en variable de entorno (Railway sealed)
- `onlyOperator` modifier en contratos

**Mitigacion adicional necesaria:**
- [ ] Volume caps: limite de tx/hora via Redis counter
- [ ] Balance monitoring con alertas multi-tier (warning/critical/emergency)
- [ ] Auto-pause matchmaking si balance cae debajo de threshold
- [ ] Key rotation procedure documentada (`setOperator()`)
- [ ] Considerar multisig (Safe) para ownership del vault (separar owner de operator)

### 3.2 CRITICO: Vulnerabilidad en logica de negocio del Vault

**Riesgo:** Error logico que permita retirar mas de lo depositado, doble resolucion de duelos, o fee calculation incorrecta.

**Impacto:** Perdida directa de fondos.

**Mitigacion:**
- [ ] 4 invariantes formales verificadas (ver Fase 2)
- [ ] Certora Prover para prueba matematica de solvencia
- [ ] Fuzz testing agresivo (>10K runs, depth 500)
- [ ] Test manual de cada edge case documentado en `docs/SECURITY.md`

### 3.3 CRITICO: Vulnerabilidad en upgrade (UUPS proxy)

**Riesgo:** UUPS es nuevo en OWASP Top 10 (#10). Storage collision en upgrade, `_authorizeUpgrade` sin proteccion, o initialize() llamable multiples veces.

**Impacto:** Perdida total de fondos o control del contrato.

**Mitigacion:**
- [ ] `_authorizeUpgrade` con `onlyOwner`
- [ ] Storage layout tests automatizados (comparar slots antes/despues)
- [ ] `initializer` modifier en `initialize()`
- [ ] Ownership en multisig (Safe) post-MVP
- [ ] Test de upgrade con `hardhat-deploy` en Saigon antes de mainnet

### 3.4 ALTO: Manipulacion VRF (Ronin VRF)

**Riesgo:** El coordinador VRF de Ronin es un actor de confianza. Si esta comprometido o es malicioso, puede influir en resultados.

**Impacto:** Manipulacion de resultados de juegos.

**Analisis:**
- Ronin VRF genera prueba criptografica verificable on-chain
- El coordinador NO puede predecir el resultado antes de generar la prueba
- PERO el coordinador PUEDE censurar (no entregar callback) o retrasar
- La prueba es verificable: `VRF.verify(proof, seed) == true`

**Mitigacion:**
- [ ] Timeout en duelos: si VRF no responde en X bloques, cancelar y devolver fondos
- [ ] Verificar en callback que `duel.status == ACTIVE` (late callback protection)
- [ ] Monitorear tiempo de respuesta VRF en produccion
- [ ] Post-MVP: evaluar Chainlink VRF como backup (si llega a Ronin)

### 3.5 ALTO: USDC blacklist/freeze

**Riesgo:** Circle puede congelar direcciones que interactuan con el vault. 372 addresses frozen ($109M) a 2025. Triggers: ordenes judiciales, sanciones OFAC.

**Impacto:** Fondos del vault congelados. Jugadores no pueden retirar.

**Analisis para CryptoDuels:**
- Nuestro vault es un contrato, no una persona. Riesgo bajo de ser target directo
- Mayor riesgo: un JUGADOR es blacklisted. Su deposito en el vault no se puede devolver
- USDC `transfer()` revierte si sender O receiver esta blacklisted

**Mitigacion:**
- [ ] Check `USDC.isBlacklisted(player)` antes de aceptar deposito (si la funcion existe en CCIP Bridged USDC)
- [ ] Documentar que pasa si un jugador es blacklisted: fondos quedan atrapados en vault (no podemos enviar ni el jugador puede recibir)
- [ ] Plan de contingencia: funcion admin para marcar fondos como "irrecuperables" y ajustar contabilidad
- [ ] Monitorear blacklist events del contrato USDC
- [ ] Diversificacion post-MVP: soportar RON u otras stablecoins

### 3.6 ALTO: Front-running / MEV en Ronin

**Riesgo:** Sandwich attacks representan 51% del volumen MEV en 2025 ($289M). Ronin migra a OP Stack (L2) con sequencer centralizado.

**Analisis para CryptoDuels:**
- Nuestras transacciones principales son `createDuel()` y `resolveGame()` llamadas por el operator
- No hay AMM ni swaps de precio - el sandwich clasico NO aplica
- PERO: un validador/sequencer malicioso podria reordenar `cancelDuel()` antes de `resolveGame()` para evitar una perdida
- Riesgo REDUCIDO en L2 con sequencer centralizado (FIFO ordering)

**Mitigacion:**
- [ ] Verificar que `cancelDuel()` solo funciona si el caller es un participante del duelo
- [ ] Timelock en cancelaciones post-VRF-request
- [ ] Monitorear si Ronin OP Stack introduce MEV protection

### 3.7 ALTO: Ataques WebSocket

**Riesgo:** Cross-Site WebSocket Hijacking (CSWSH), message injection, session fixation, DoS.

**Impacto:** Manipulacion de matchmaking, suplantacion de identidad, denial of service.

**Mitigacion:**
- [ ] Validar Origin header en el handshake HTTP upgrade
- [ ] SIWE auth obligatoria en primer mensaje post-conexion
- [ ] Rate limiting por IP y por player (Redis sliding window)
- [ ] Message size limits (max 4KB)
- [ ] Zod validation en TODOS los mensajes entrantes
- [ ] Heartbeat ping/pong cada 30s (detectar conexiones zombies)
- [ ] TLS obligatorio (wss://)

### 3.8 MEDIO: Sybil attacks en matchmaking

**Riesgo:** Un atacante crea multiples wallets para manipular matchmaking, quedar emparejado consigo mismo, y farmear rewards o manipular resultados.

**Impacto:** Explotacion economica, matchmaking injusto.

**Mitigacion:**
- [ ] Matchmaking FIFO (no skill-based, reduce incentivo de sybil)
- [ ] Monitorear patrones: misma IP con multiples wallets, wallets que siempre se emparejan entre si
- [ ] Cooldown entre duelos para la misma wallet
- [ ] Post-MVP: Worldcoin/proof-of-personhood, deposito minimo como barrera economica

### 3.9 MEDIO: Flash loan contra el Vault

**Riesgo:** Atacante usa flash loan para depositar, crear ventaja, y retirar en la misma transaccion.

**Analisis para CryptoDuels:**
- Nuestro vault NO ofrece flash loans
- Deposit y withdraw son operaciones separadas
- `createDuel()` requiere que el operator llame off-chain -> no se puede incluir en una flash loan atomica
- El riesgo de "side entrance" (deposit durante flash loan) NO aplica porque no prestamos fondos

**Conclusion:** Riesgo BAJO para nuestra arquitectura. El flujo off-chain del matchmaking rompe la atomicidad que los flash loans necesitan.

**Mitigacion preventiva:**
- [ ] Verificar que deposit() y withdraw() no son llamables en la misma transaccion (reentrancy guard)
- [ ] Verificar que no hay funciones que muevan fondos basandose solo en balanceOf() sin accounting interno

### 3.10 MEDIO: Replay attacks cross-chain

**Riesgo:** Si Ronin migra a L2 o hay un fork, transacciones podrian ser replayadas en otra cadena.

**Mitigacion:**
- [ ] Chain ID verificado en SIWE messages
- [ ] EIP-712 domain separator incluye chainId en firmas
- [ ] Nonces unicos por transaccion

### 3.11 BAJO-MEDIO: Manipulacion de juegos de habilidad (post-MVP)

**Riesgo:** En juegos como Pong o Chess, input injection o bots automaticos.

**Impacto:** Juego injusto, perdida de confianza.

**Mitigacion (para cuando se implementen):**
- [ ] Commit-reveal para juegos con eleccion (RPS)
- [ ] Anti-cheat engine: timing analysis, pattern detection
- [ ] Server-authoritative game state (el backend decide, no el frontend)

### 3.12 BAJO: Economic attacks (tier arbitrage)

**Riesgo:** Explotar diferencias entre tiers o fee calculations para extraer valor.

**Mitigacion:**
- [ ] Fees calculados con formula fija, no configurable per-duel
- [ ] Tiers predefinidos con amounts exactos
- [ ] Invariante de fees verificada

---

## 4. Plan de seguridad continua

### 4.1 Integracion CI/CD

```yaml
# .github/workflows/security.yml (propuesto)
name: Security Pipeline
on: [push, pull_request]

jobs:
  # Job 1: Secret scanning (rapido, bloquea PRs)
  secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2

  # Job 2: Dependency audit
  deps:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - run: pnpm audit --audit-level=moderate

  # Job 3: Semgrep (backend + frontend)
  semgrep:
    runs-on: ubuntu-latest
    container: semgrep/semgrep
    steps:
      - uses: actions/checkout@v4
      - run: semgrep scan --config=p/owasp-top-ten --config=p/security-audit --sarif > semgrep.sarif

  # Job 4: Slither (contratos)
  slither:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: crytic/slither-action@v0.4.0
        with:
          target: contracts/
          sarif: slither.sarif

  # Job 5: Foundry tests + invariants
  foundry:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: foundry-rs/foundry-toolchain@v1
      - run: cd contracts && forge test --gas-report

  # Job 6: TruffleHog (deep scan, solo en PRs a main)
  trufflehog:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: trufflesecurity/trufflehog@main
        with:
          extra_args: --only-verified
```

**Nota sobre CI free tier:** GitHub Actions ofrece 2,000 minutos/mes gratis para repos privados. Este pipeline usa ~10 min por push. Con ~200 pushes/mes, estamos dentro del limite.

### 4.2 Pre-commit hooks

```bash
# Agregar a .husky/pre-commit o similar
gitleaks protect --staged --verbose
npx solhint 'contracts/**/*.sol'
pnpm run lint
```

### 4.3 Monitoreo on-chain en produccion

#### OpenZeppelin Monitor (open source, gratuito)

OpenZeppelin esta sunseteando Defender y open-sourcing Monitor y Relayer:
- **Monitor open source** es configurable con CUALQUIER cadena EVM (incluye Ronin)
- Monitorear: `transferOwnership`, `pause`, `unpause`, `upgradeTo`, depositos/retiros grandes
- Alertas a Discord/Telegram

Setup propuesto:
```
Monitor events:
- OwnershipTransferred -> CRITICO: alerta inmediata
- Paused / Unpaused -> ALTO: verificar que fue intencional
- DuelResolved con amount > threshold -> MEDIO: verificar integridad
- Deposited / Withdrawn con amount > threshold -> MEDIO: tracking
- USDC Blacklisted event -> ALTO: verificar si afecta a jugadores activos
```

#### Invariante de contabilidad (custom)

Script que corre cada N bloques:
```typescript
// monitoring/accounting-invariant.ts
const vaultBalance = await usdc.balanceOf(vaultAddress);
const sumBalances = await vault.totalPlayerBalances();
const sumEscrows = await vault.totalActiveEscrows();
const fees = await vault.accumulatedFees();

const expected = sumBalances + sumEscrows + fees;
if (vaultBalance !== expected) {
  // ALERTA CRITICA: invariante de contabilidad rota
  alert("ACCOUNTING INVARIANT BROKEN", { vaultBalance, expected, diff: vaultBalance - expected });
}
```

### 4.4 Incident response plan (equipo de 1 persona)

#### Severidades y tiempos de respuesta

| Severidad | Ejemplo | Tiempo respuesta | Accion |
|-----------|---------|-----------------|--------|
| P0 CRITICO | Fondos en riesgo, invariante rota | Inmediato | Pausar contratos, detener worker, investigar |
| P1 ALTO | Operator key comprometida | <1 hora | Rotar key, pausar matchmaking, auditar txs recientes |
| P2 MEDIO | Bug en matchmaking, DoS temporal | <4 horas | Fix + deploy, monitorear |
| P3 BAJO | UI bug, issue menor | <24 horas | Fix en siguiente release |

#### Runbook P0 (fondos en riesgo)

```
1. PAUSAR el contrato vault inmediatamente
   - Ir a Etherscan/Sourcify -> Write -> pause()
   - O via script: npx hardhat --network ronin pause

2. DETENER el worker
   - Railway: detener servicio inmediatamente
   - Esto desconecta todos los jugadores

3. VERIFICAR invariante de contabilidad
   - Correr script de monitoring
   - Comparar balance on-chain vs accounting interno

4. COMUNICAR
   - Discord/Telegram: "Operaciones pausadas por investigacion de seguridad"
   - NO revelar detalles del exploit

5. INVESTIGAR
   - Revisar logs del worker
   - Revisar transacciones recientes del operator
   - Identificar la transaccion problematica

6. REMEDIAR
   - Fix + deploy en testnet
   - Test exhaustivo
   - Deploy a mainnet
   - Unpause

7. POST-MORTEM
   - Documentar root cause
   - Actualizar threat model
   - Agregar test que hubiera detectado el issue
```

### 4.5 Bug bounty program

#### Immunefi

- Plataforma lider en Web3 bug bounties
- Chain-agnostic (soporta Ronin)
- Onboarding en ~5 dias habiles
- Sin fee barrier mencionada para proyectos pequenos

**Estructura de rewards recomendada para CryptoDuels:**

| Severidad | Reward | Ejemplo |
|-----------|--------|---------|
| Critico | $5,000 - $50,000 (o 10% de fondos afectados, max $50K) | Drain de fondos, bypass de auth |
| Alto | $1,000 - $5,000 | Logica de negocio rota, DoS permanente |
| Medio | $500 - $1,000 | Info leak, DoS temporal |
| Bajo | $100 - $500 | Best practice violation con impacto limitado |

**Cuando lanzar:** Post-MVP, cuando haya fondos reales en juego. Antes de mainnet launch idealmente.

**Scope sugerido:**
- Smart contracts (CryptoDuelsVault, GameResolvers)
- Backend worker (WebSocket, auth, matchmaking)
- Frontend (XSS, CSRF, redirect)
- Fuera de scope: third-party services, social engineering

---

## 5. Casos reales relevantes

### 5.1 Bybit ($1.5B, febrero 2025) — Supply chain attack

**Que paso:** NO fue un bug en smart contracts. Fue un supply chain attack en la infraestructura frontend de Safe{Wallet}. Atacantes manipularon la interfaz de firma del multisig.

**Relevancia para CryptoDuels:**
- Nuestro frontend interactua con wallets para firmar transacciones
- Si el frontend es comprometido, puede mostrar una transaccion diferente a la que el usuario firma
- El 80.5% de fondos robados en 2024 fueron via ataques off-chain (no smart contract bugs)

**Proteccion:**
- CSP estricto para prevenir script injection en frontend
- Subresource Integrity (SRI) para CDN dependencies
- Verificacion de integridad del build en Vercel
- Post-MVP: reproducible builds

### 5.2 Chainlink VRF vulnerability ($300K bounty)

**Que paso:** White hat hackers encontraron una vulnerabilidad critica en Chainlink VRF. Detalles no publicos, pero se pago $300K de bounty.

**Relevancia para CryptoDuels:**
- Usamos Ronin VRF (no Chainlink), pero el concepto es similar
- Incluso sistemas VRF "probados" pueden tener vulnerabilidades
- El coordinador VRF es un punto de confianza

**Proteccion:**
- Timeout en duelos si VRF no responde
- Monitorear patrones anomalos en resultados VRF
- Plan de contingencia si VRF falla sistematicamente

### 5.3 zkSync airdrop exploit (abril 2025) — Admin key leaked

**Que paso:** La admin key de un contrato de airdrop fue comprometida. El atacante llamo `sweepUnclaimed()` y minteo 111M tokens ZK.

**Relevancia para CryptoDuels:**
- Nuestro operator key tiene poder significativo (crear duelos, resolver)
- Si la deployer key se compromete, podrian upgradearse los contratos

**Proteccion:**
- Separar operator key (hot, limitada) de owner key (cold, multisig)
- Volume caps en operator transactions
- Transferir ownership a Safe multisig post-MVP

### 5.4 Radiant Capital ($53M) — Access control

**Que paso:** Brecha de access control que permitio acceso no autorizado a funciones privilegiadas.

**Relevancia:** Access control es el #1 en OWASP SC Top 10 2026 ($953M en perdidas).

**Proteccion:**
- Verificar CADA funcion publica: tiene el modifier correcto?
- Test automatizado: llamar cada funcion privilegiada desde una address no autorizada -> debe revertir

### 5.5 Ronin Bridge hack ($625M, 2022) — Validators comprometidos

**Que paso:** 5 de 9 validator nodes comprometidos (incluyendo 4 de Sky Mavis + 1 de Axie DAO). Atribuido al grupo Lazarus (North Korea).

**Relevancia:**
- Ronin ha reforzado seguridad significativamente desde entonces
- La migracion a L2 (OP Stack) hereda seguridad de Ethereum
- TVL de Ronin cayo 95% — la confianza tarda en reconstruirse

**Leccion:** Descentralizar puntos de falla. No depender de pocos actores para seguridad critica.

### 5.6 MEV sandwich attacks ($289M en 2025)

**Que paso:** Bots extraen valor interceptando transacciones DEX. Un trader perdio 98% de su swap ($220K -> $5K).

**Relevancia para CryptoDuels:** Riesgo BAJO. No hacemos swaps ni AMM. Nuestras transacciones son `createDuel`/`resolveGame` llamadas por el operator, no por usuarios directamente. El sequencer L2 de Ronin usa FIFO ordering.

### 5.7 Ronin bridge disruption (marzo 2026)

**Que paso:** Problema temporal con el bridge que causo panico y un sell-off del 90% en un gaming token.

**Relevancia:** El bridge de Ronin sigue siendo un punto de fragilidad. Nuestro USDC (CCIP Bridged) depende del bridge para llegar a Ronin. Si el bridge se rompe, no se puede depositar ni retirar USDC (pero los fondos ya en el vault estan seguros).

---

## 6. Gaps en nuestra seguridad actual

### 6.1 Gaps CRITICOS (resolver antes de mainnet)

| Gap | Estado actual | Accion requerida | Esfuerzo estimado |
|-----|---------------|------------------|-------------------|
| **Sin secret scanning** | Ningun scanner configurado | Instalar Gitleaks pre-commit + TruffleHog CI | 1 hora |
| **Sin invariant tests formales** | Solo unit tests | Escribir 4 invariantes Foundry + Certora specs | 2-3 dias |
| **Sin ejecucion simbolica** | Solo Slither (estatico) | Agregar Mythril al pipeline | 2 horas setup + 4 horas triaje |
| **Owner key = deployer key** | Sin multisig | Transferir ownership a Safe post-deploy | 4 horas |
| **Sin volume caps en operator** | Operator puede crear duelos ilimitados | Implementar Redis counter con TTL | 4 horas |
| **Sin monitoreo on-chain** | Ninguno | OpenZeppelin Monitor + invariant script | 1 dia |

### 6.2 Gaps ALTOS (resolver en primeros 30 dias post-launch)

| Gap | Estado actual | Accion requerida | Esfuerzo estimado |
|-----|---------------|------------------|-------------------|
| **Sin DAST** | No hay ZAP ni testing dinamico | Configurar OWASP ZAP + baseline scan | 4 horas |
| **Sin bug bounty** | Sin programa | Registrar en Immunefi | 1-2 dias |
| **CSP no validado** | Puede que este configurado pero no verificado | Escanear con CSP Evaluator + SecurityHeaders | 1 hora |
| **Sin Echidna** | Solo Foundry fuzz | Agregar Echidna property tests | 1 dia |
| **Sin plan de incident response documentado** | Solo en este doc | Formalizar en `docs/SECURITY.md` | 2 horas |

### 6.3 Gaps MEDIOS (resolver en primeros 90 dias)

| Gap | Estado actual | Accion requerida | Esfuerzo estimado |
|-----|---------------|------------------|-------------------|
| **Sin Certora formal verification** | No setup | Aprender CVL, escribir specs | 3-5 dias (curva aprendizaje) |
| **Sin Snyk** | Solo pnpm audit | Agregar Snyk free tier | 1 hora |
| **Sin sybil detection** | Ningun monitoreo | Implementar heuristicas basicas | 1 dia |
| **Sin monitoring de VRF response times** | No tracked | Agregar metricas | 2 horas |
| **Sin USDC blacklist monitoring** | No monitoreado | Listener de eventos Blacklisted | 2 horas |

### 6.4 Lo que SI tenemos bien

| Area | Herramienta/Practica | Estado |
|------|---------------------|--------|
| Static analysis contratos | Slither + Aderyn | Configurado |
| Static analysis backend/frontend | Semgrep Pro (OWASP + security-audit) | Configurado |
| Pre-commit review | GGA hooks (design + convention) | Configurado |
| Supply chain | Socket.dev | Integrado via GitHub |
| Security documentation | `docs/SECURITY.md` con invariantes y edge cases | Escrito |
| Guard rules | 47 dangerous command patterns | Configurado |
| Fuzz testing skill | Foundry fuzz skill documentado | Disponible |
| Security skills | defi-security, blockchain-game-security, security-hardening-app, vulnerability-scanner | Documentados |
| Solidity conventions | UUPS, CEI, custom errors, SafeERC20, events | Documentados |
| WS security patterns | SIWE, rate limiting, heartbeat, Zod validation | Documentados |

---

## Fuentes

### Herramientas de smart contracts
- [Top Free Smart Contract Security Tools 2025 - Hashlock](https://hashlock.com/blog/top-free-smart-contract-security-and-audit-tools-2025)
- [Top 10 Smart Contract Security Tools 2026 - QuillAudits](https://www.quillaudits.com/blog/smart-contract/smart-contract-security-tools-guide)
- [Best Smart Contract Auditing Tools - Cyfrin](https://www.cyfrin.io/blog/industry-leading-smart-contract-auditing-and-security-tools)
- [Certora Prover Goes Open Source](https://www.certora.com/blog/certora-goes-open-source)
- [Certora Prover GitHub](https://github.com/Certora/CertoraProver)

### Foundry invariant testing
- [Foundry Invariant Testing Docs](https://book.getfoundry.sh/forge/invariant-testing)
- [Invariant Testing in Foundry - RareSkills](https://rareskills.io/post/invariant-testing-solidity)

### OWASP
- [OWASP Smart Contract Top 10: 2026](https://scs.owasp.org/sctop10/)
- [OWASP SC Top 10 - Every Vulnerability Explained](https://dev.to/ohmygod/the-owasp-smart-contract-top-10-2026-every-vulnerability-explained-with-real-exploits-i30)

### DeFi hacks y exploits
- [Top 100 DeFi Hacks 2025 - Halborn](https://www.halborn.com/reports/top-100-defi-hacks-2025)
- [Smart Contract Security Risks and Audits Statistics 2026](https://coinlaw.io/smart-contract-security-risks-and-audits-statistics/)
- [Common Smart Contract Attacks - Hacken](https://hacken.io/discover/most-common-smart-contract-attacks/)

### Trail of Bits
- [Trail of Bits Testing Handbook](https://appsec.guide/)
- [Trail of Bits Audit Review 2026](https://m3dython.com/blog/trail-of-bits-review-2026)
- [Trail of Bits Publications](https://github.com/trailofbits/publications)

### USDC blacklist
- [Stablecoin Freezes 2023-2025 Analysis - AMLBot](https://blog.amlbot.com/stablecoin-freezes-2023-2025-a-data-backed-analysis-of-usdt-vs-usdc-by-amlbot/)
- [Can Circle Freeze USDC - Bitget](https://www.bitget.com/wiki/can-circle-freeze-usdc)

### VRF
- [Chainlink VRF Documentation](https://docs.chain.link/vrf)
- [Chainlink VRF Vulnerability - $300K Bounty](https://cryptoslate.com/chainlink-vrf-vulnerability-thwarted-by-white-hat-hackers-with-300k-reward/)

### Secret scanning
- [TruffleHog vs Gitleaks Comparison - Jit](https://www.jit.io/resources/appsec-tools/trufflehog-vs-gitleaks-a-detailed-comparison-of-secret-scanning-tools)
- [Best Secret Scanning Tools 2025 - Aikido](https://www.aikido.dev/blog/top-secret-scanning-tools)

### WebSocket security
- [OWASP WebSocket Testing Guide](https://owasp.org/www-project-web-security-testing-guide/v41/4-Web_Application_Security_Testing/11-Client_Side_Testing/10-Testing_WebSockets)
- [ZAP Getting Started](https://www.zaproxy.org/getting-started/)

### Next.js security
- [Next.js CSP Guide](https://nextjs.org/docs/app/guides/content-security-policy)
- [Next.js Security Checklist - Arcjet](https://blog.arcjet.com/next-js-security-checklist/)
- [Complete Next.js Security Guide 2025](https://www.turbostarter.dev/blog/complete-nextjs-security-guide-2025-authentication-api-protection-and-best-practices)

### Monitoreo on-chain
- [OpenZeppelin Doubling Down on Open Source](https://www.openzeppelin.com/news/doubling-down-on-open-source-and-phasing-out-defender)
- [Guardrail - Post-Defender Alternative](https://www.guardrail.ai/blog/migrating-from-openzeppelin-defender-to-guardrails-real-time-smart-contract-monitoring)

### Ronin
- [Ronin L2 Migration - The Block](https://www.theblock.co/post/367152/ethereum-is-back-ronin-chain-to-transition-into-layer-2-citing-network-security-scalability-and-success)
- [Ronin Bridge Hack Explained - LeveX](https://levex.com/en/blog/ronin-bridge-hack-explained)

### MEV
- [MEV Sandwich Attacks in Private L2 Mempools](https://arxiv.org/pdf/2601.19570)
- [MEV Protection 2025](https://medium.com/@ancilartech/implementing-effective-mev-protection-in-2025-c8a65570be3a)

### Immunefi
- [Immunefi Bug Bounty Program](https://immunefi.com/bug-bounty-program/)

### Snyk
- [Snyk Plans and Pricing](https://snyk.io/plans/)
- [Snyk JavaScript/Node.js Guidance](https://docs.snyk.io/supported-languages/supported-languages-list/javascript/best-practices-for-javascript-and-node.js)

### Flash loans
- [OWASP SC07: Flash Loan Attacks](https://scs.owasp.org/sctop10/SC07-FlashLoanAttacks/)
- [Protecting DeFi Against Non-Price Flash Loan Attacks](https://arxiv.org/abs/2503.01944)
