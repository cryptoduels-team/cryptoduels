# Manual Review Checklist — CryptoDuels

> Para checklist OWASP SC completo, ver skill `defi-security`. Para headers/CSP/CORS, ver `security-hardening-app`.
> **Estándares**: OWASP SC Top 10 2026 (https://scs.owasp.org/sctop10/) + OWASP ASVS 5.0 para web/backend (https://owasp.org/www-project-application-security-verification-standard/).

## Cuándo usar

Fase 5 de la auditoría. Ejecutar DESPUÉS de invariant testing y formal verification.
Tiempo estimado: ~4 horas.

## Parte 1: OWASP Smart Contract Top 10 (2026)

### SC01 — Access Control ($953M en pérdidas)

**Qué verificar en CryptoDuels:**

- [ ] `_authorizeUpgrade()` tiene `onlyOwner` — archivo: `contracts/src/CryptoDuelsVault.sol`
- [ ] `createDuel()` tiene `onlyOperator` — archivo: `contracts/src/CryptoDuelsVault.sol`
- [ ] `resolveGame()` tiene restricción adecuada (solo via VRF callback o operator)
- [ ] `withdrawFees()` tiene `onlyOwner`
- [ ] `pause()` / `unpause()` tienen `onlyOwner`
- [ ] `setOperator()` tiene `onlyOwner`
- [ ] `setTier()` tiene `onlyOwner`
- [ ] VRF callback `_fulfillRandomSeed()` verifica `msg.sender == vrfCoordinator`
- [ ] NO hay funciones públicas/externas sin modifier que modifiquen estado
- [ ] Test automático: llamar cada función privilegiada desde address no autorizada → debe revertir

**Cómo verificar:**
```bash
# Grep para funciones public/external sin modifier
cd contracts
slither . --print function-summary | grep -E "public|external"
# Verificar manualmente que cada una tiene el modifier correcto
```

### SC02 — Business Logic

**Qué verificar en CryptoDuels:**

- [ ] Flujo completo deposit → match → createDuel → VRF → resolve → withdraw funciona
- [ ] Edge case: jugador deposita y retira ENTRE match y createDuel
- [ ] Edge case: jugador intenta retirar mientras está en duelo (`inDuel` check)
- [ ] Edge case: dos jugadores intentan crear duelo con el mismo matchmaking slot
- [ ] Edge case: VRF callback llega después de que el duelo fue cancelado
- [ ] Edge case: mismo jugador intenta unirse a dos colas simultáneamente
- [ ] `cancelDuel()` devuelve fondos correctamente a ambos jugadores
- [ ] `withdraw()` no puede retirar más que `playerBalances[player]`
- [ ] No se puede resolver un duelo que ya fue resuelto (idempotencia)

### SC03 — Price/Oracle Manipulation

**Qué verificar en CryptoDuels:**

- [ ] VRF es nuestro único "oráculo" — no usamos price feeds
- [ ] VRF seed no puede ser predicho antes de generar la prueba
- [ ] VRF callback no puede ser llamado por address distinta al coordinator
- [ ] No se pueden crear múltiples VRF requests para el mismo duelo
- [ ] Timeout si VRF no responde (cancelar y devolver fondos)

### SC04 — Flash Loan Attacks

**Qué verificar en CryptoDuels:**

- [ ] `deposit()` + `withdraw()` en la misma tx no da ventaja (ReentrancyGuard)
- [ ] Accounting interno (`playerBalances`) no depende de `balanceOf(vault)`
- [ ] No hay funciones que calculen ratios basados en balance del contrato
- [ ] Off-chain matchmaking rompe atomicidad de flash loans

### SC05 — Input Validation

**Qué verificar en CryptoDuels:**

- [ ] `deposit(amount)`: `amount > 0`, `amount <= USDC.balanceOf(player)`
- [ ] `withdraw(amount)`: `amount > 0`, `amount <= playerBalances[player]`
- [ ] `createDuel(p1, p2, amount, gameType)`: addresses != 0, p1 != p2, amount corresponde a tier válido, gameType válido
- [ ] `setTier(tierId, amount, feeBps)`: feeBps <= 10000, amount > 0
- [ ] Zod schemas en TODOS los mensajes WS entrantes (backend)
- [ ] No hay `address(0)` como player en duelos

### SC06 — Unchecked External Calls

**Qué verificar en CryptoDuels:**

- [ ] USDC `transfer()` usa `SafeERC20.safeTransfer()`
- [ ] USDC `transferFrom()` usa `SafeERC20.safeTransferFrom()`
- [ ] USDC `approve()` usa `SafeERC20.safeApprove()` o `forceApprove()`
- [ ] VRF request verifica return value
- [ ] No hay raw `.call()` sin verificar return value

**Cómo verificar:**
```bash
cd contracts
slither . --detect unchecked-transfer,unchecked-lowlevel
```

### SC07 — Arithmetic Issues

**Qué verificar en CryptoDuels:**

- [ ] Fee calculation: `fee = (2 * entryAmount * feeBps) / 10000` — verificar rounding
- [ ] Division por cero imposible (feeBps siempre > 0 si tier existe)
- [ ] No hay `unchecked {}` blocks con operaciones de fondos
- [ ] Overflow en `2 * entryAmount` si entryAmount es muy grande
- [ ] `accumulatedFees` no puede overflow (uint256 es suficiente para USDC 6 decimals)

### SC08 — Reentrancy

**Qué verificar en CryptoDuels:**

- [ ] `withdraw()` sigue CEI (Checks-Effects-Interactions)
- [ ] `cancelDuel()` sigue CEI
- [ ] `resolveGame()` sigue CEI
- [ ] `ReentrancyGuard` en funciones que mueven USDC
- [ ] Slither no reporta reentrancy findings sin justificación
- [ ] **EIP-1153 (transient storage)**: verificar que ningún path de fondos usa `TSTORE`/`TLOAD`. El transient storage introduce reentrancy low-gas al reducir el costo de reentrancy locks a 100 gas, y no se descarta en revert ni entre calls del mismo tx. Exploit real: SIR.trading (marzo 2025, $355K). Ref: https://www.chainsecurity.com/blog/tstore-low-gas-reentrancy

**Pattern correcto:**
```solidity
// CORRECTO: CEI
function withdraw(uint256 amount) external nonReentrant {
    require(amount <= playerBalances[msg.sender]); // Check
    playerBalances[msg.sender] -= amount;           // Effect
    usdc.safeTransfer(msg.sender, amount);          // Interaction
}
```

### SC09 — Overflow/Underflow

**Qué verificar en CryptoDuels:**

- [ ] Solidity 0.8.28 tiene checks built-in (SafeMath implícito)
- [ ] Buscar `unchecked {}` blocks — cada uno debe ser justificado
- [ ] Gas optimization con unchecked NO debe usarse en operaciones de fondos

### SC10 — Proxy/Upgrade Vulnerabilities

**Qué verificar en CryptoDuels:**

- [ ] UUPS pattern (no TransparentProxy — roto en Ronin + OZ v5)
- [ ] `initialize()` tiene modifier `initializer`
- [ ] `_authorizeUpgrade()` tiene `onlyOwner`
- [ ] Storage layout compatible entre versiones (no reordenar variables)
- [ ] Storage gaps (`uint256[50] private __gap`) en contratos base
- [ ] Test de upgrade en Saigon antes de mainnet
- [ ] `_disableInitializers()` en constructor de implementación

**Cómo verificar storage layout:**
```bash
cd contracts
# Comparar storage layout antes y después del upgrade
npx hardhat compile
# Inspeccionar storage layout en artifacts
```

## Parte 2: 12 vectores de ataque — ubicaciones de código

### Vector 1: Operator wallet compromise

**Archivos a revisar:**
- `apps/worker/src/*/operator*.ts` — key handling
- `contracts/src/CryptoDuelsVault.sol` — `onlyOperator` functions
- `.env*` files — NO deben contener keys en plaintext committed

**Checklist:**
- [ ] Operator key SOLO en env vars (Railway sealed)
- [ ] Volume caps implementados (Redis counter con TTL)
- [ ] Balance monitoring con alertas (RON + VRF reserve)
- [ ] Auto-pause matchmaking si balance < emergency threshold
- [ ] `setOperator()` permite rotación de key
- [ ] Logs de TODAS las transacciones del operator (structured JSON)

### Vector 2: Vault business logic

**Archivos a revisar:**
- `contracts/src/CryptoDuelsVault.sol` — core logic
- `contracts/test/` — invariant tests

**Checklist:**
- [ ] 4 invariantes formales tienen tests
- [ ] Certora specs verifican solvencia
- [ ] Fuzz testing >10K runs
- [ ] Cada edge case de `docs/SECURITY.md` tiene test

### Vector 3: UUPS proxy upgrade

**Archivos a revisar:**
- `contracts/src/CryptoDuelsVault.sol` — `_authorizeUpgrade`, `initialize`
- `contracts/deploy/` — deploy scripts

**Checklist:**
- [ ] `_authorizeUpgrade` → `onlyOwner`
- [ ] `initializer` modifier en `initialize()`
- [ ] `_disableInitializers()` en constructor
- [ ] Storage gaps en base contracts
- [ ] Owner transferido a Safe multisig post-deploy

### Vector 4: VRF manipulation

**Archivos a revisar:**
- `contracts/src/CryptoDuelsVault.sol` — VRF request/callback
- `contracts/src/GameResolver*.sol` — seed interpretation

**Checklist:**
- [ ] `_fulfillRandomSeed` verifica `msg.sender` (solo VRF coordinator)
- [ ] Check `duel.status == ACTIVE` en callback (late callback protection)
- [ ] Timeout + cancelación si VRF no responde
- [ ] Seed → resultado es determinístico y verificable
- [ ] No se puede influir en qué request ID se asigna a qué duelo

### Vector 5: USDC blacklist/freeze

**Archivos a revisar:**
- `contracts/src/CryptoDuelsVault.sol` — deposit, withdraw, resolve

**Checklist:**
- [ ] Evaluar si CCIP Bridged USDC en Ronin expone `isBlacklisted()`
- [ ] Documentar escenario: jugador blacklisted con fondos en vault
- [ ] Plan de contingencia para fondos irrecuperables

### Vector 6: Front-running / MEV

**Archivos a revisar:**
- `contracts/src/CryptoDuelsVault.sol` — cancelDuel, resolveGame ordering

**Checklist:**
- [ ] `cancelDuel()` solo callable por participantes del duelo
- [ ] Timelock post-VRF-request (no cancelar mientras VRF pending)
- [ ] Ronin L2 FIFO ordering mitiga MEV

### Vector 7: WebSocket attacks

**Archivos a revisar:**
- `apps/worker/src/*/ws*.ts` — WS server setup
- `apps/worker/src/*/auth*.ts` — SIWE auth
- `apps/worker/src/*/rate-limit*.ts` — rate limiting

**Checklist:**
- [ ] Origin header validado en HTTP upgrade handshake
- [ ] SIWE auth obligatoria como primer mensaje post-connect
- [ ] Rate limiting: per-IP + per-player + per-message-type
- [ ] Message size limit (max 4KB)
- [ ] Zod validation en TODOS los mensajes entrantes
- [ ] Heartbeat ping/pong cada 30s
- [ ] TLS obligatorio (wss://)
- [ ] Custom close codes para errores de auth

### Vector 8: Sybil matchmaking

**Archivos a revisar:**
- `apps/worker/src/*/matchmaking*.ts` — queue logic

**Checklist:**
- [ ] FIFO matching (no skill-based)
- [ ] Monitoreo: misma IP con múltiples wallets
- [ ] Cooldown entre duelos para misma wallet
- [ ] `inDuel` on-chain lock previene double-join

### Vector 9-12: Verificación rápida

**Flash loan (9):**
- [ ] ReentrancyGuard en deposit/withdraw
- [ ] No hay funciones que dependan de `balanceOf()` sin accounting

**Replay cross-chain (10):**
- [ ] ChainId en SIWE messages
- [ ] EIP-712 domain separator con chainId

**Game manipulation (11):**
- [ ] Server-authoritative para juegos de habilidad
- [ ] Commit-reveal para juegos con elección

**Tier arbitrage (12):**
- [ ] Fórmula de fees fija, no configurable per-duel
- [ ] Tiers predefinidos con amounts exactos

## Parte 3: Backend + Frontend manual review

### OWASP ASVS 5.0 (lanzado mayo 2025)

ASVS 5.0 es el estándar aplicable a la capa backend/frontend. Reducen requisitos mínimos del nivel L1 para facilitar adopción. Capítulos relevantes para CryptoDuels:

- [ ] **V2 Authentication**: SIWE satisface el requisito de autenticación criptográfica (equivale a L2 WebAuthn-class). Verificar nonce único, domain binding, expiración.
- [ ] **V3 Session Management**: JWT HttpOnly, TTL corto, rotación post-autenticación, no reutilización de tokens.
- [ ] **V4 Access Control**: `onlyOperator`/`onlyOwner` con tests de revert desde address no autorizada.
- [ ] **V5 Validation/Sanitization**: Zod schemas en todos los mensajes WS y endpoints HTTP. No `eval()`, no `dangerouslySetInnerHTML`.
- [ ] **V6 Cryptography**: Solo VRF para aleatoriedad on-chain. No `block.timestamp`/`blockhash` como fuente de random.
- [ ] **V9 Communication**: TLS obligatorio (wss://). HSTS configurado.
- [ ] **V10 Malicious Code**: pnpm audit + Socket.dev + TruffleHog en CI (800+ detectors).

Referencia completa: https://owasp.org/www-project-application-security-verification-standard/

### SIWE Authentication

- [ ] Nonce: aleatorio, un solo uso (Redis GETDEL), TTL < 5min
- [ ] Domain binding: verificar que el domain en el SIWE message coincide
- [ ] Replay protection: nonce consumido atómicamente
- [ ] Expiration: SIWE message tiene timestamp, rechazar si > 5min
- [ ] Address checksum: verificar case-sensitivity

### WebSocket security

- [ ] Origin allowlist (solo dominios de CryptoDuels)
- [ ] No wildcard CORS
- [ ] Rate limiting por conexión Y por player
- [ ] Mensajes sin auth → rechazar y cerrar conexión
- [ ] Backpressure handling (slow clients)

### CSP Headers

- [ ] `script-src` no tiene `unsafe-inline` ni `unsafe-eval`
- [ ] Nonce-based CSP configurado en proxy.ts
- [ ] `frame-ancestors 'none'` (clickjacking protection)
- [ ] `object-src 'none'`
- [ ] Validar con https://csp-evaluator.withgoogle.com/

### Input validation (frontend)

- [ ] No `dangerouslySetInnerHTML` sin sanitización
- [ ] Redirect URLs validadas contra allow-list
- [ ] No eval() ni new Function()
- [ ] No hex literals — todo via design tokens

## Parte 4: Testing dinámico

### OWASP ZAP baseline

```bash
# Scan baseline contra staging
docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://staging.cryptoduels.gg

# Scan con WebSocket fuzzing
# 1. Iniciar ZAP como proxy
docker run -u zap -p 8080:8080 ghcr.io/zaproxy/zaproxy:stable zap.sh -daemon -port 8080
# 2. Configurar WebSocket target en ZAP UI
# 3. Ejecutar fuzzer contra mensajes WS
```

### Tests manuales de WebSocket

```bash
# Test 1: Conectar sin autenticar, enviar comando
npx wscat -c wss://ws.cryptoduels.gg
> {"type":"join-queue","gameType":"coin-flip","tier":1}
# Esperado: error de auth, conexión cerrada

# Test 2: Enviar mensaje oversized
npx wscat -c wss://ws.cryptoduels.gg
> {"type":"auth","message":"... (>4KB) ..."}
# Esperado: conexión cerrada por size limit

# Test 3: Flood de mensajes
# Script que envía 100 mensajes/segundo
# Esperado: rate limiting kicks in, conexión cerrada

# Test 4: Origin inválido (cross-site WS hijacking)
# Modificar Origin header en la conexión WS
# Esperado: conexión rechazada en handshake
```

### Tests manuales de flujo completo

- [ ] 2 clientes WS simultáneos, flujo completo hasta resultado
- [ ] Desconectar durante duelo activo → reconectar → verificar estado
- [ ] Depositar, unirse a cola, intentar retirar → debe fallar si está en matchmaking
- [ ] Intentar crear duelo con balance insuficiente

## Reporte de revisión manual

```markdown
# Manual Review Report — CryptoDuels v{version}
Fecha: {fecha}

## OWASP SC Top 10
| # | Categoría | Estado | Notas |
|---|-----------|--------|-------|
| SC01 | Access Control | PASS/FAIL | ... |
| SC02 | Business Logic | PASS/FAIL | ... |
...

## Vectores de ataque
| # | Vector | Estado | Gaps encontrados |
|---|--------|--------|-----------------|
| 1 | Operator wallet | PASS/PARTIAL/FAIL | ... |
...

## Findings
| # | Severidad | Componente | Descripción | Recomendación |
|---|-----------|-----------|-------------|---------------|
| 1 | CRITICAL | ... | ... | ... |

## Siguiente paso
Proceder a Fase 6: Seguridad continua
```
