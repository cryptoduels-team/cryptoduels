# Threat Model Template — CryptoDuels

## Cuándo usar

Fase 1 de la auditoría. Completar ANTES de ejecutar herramientas automáticas.
Tiempo estimado: ~2 horas.

## 1. Activos (qué protegemos)

| Activo | Tipo | Ubicación | Valor |
|---|---|---|---|
| Fondos USDC en Vault | Financiero | On-chain (CryptoDuelsVault) | Todo el TVL |
| Balances de jugadores | Financiero | On-chain (mapping playerBalances) | Suma de depósitos |
| Escrows activos | Financiero | On-chain (mapping duelEscrows) | Fondos en duelos activos |
| Fees acumulados | Financiero | On-chain (accumulatedFees) | Revenue del protocolo |
| Operator private key | Credencial | Railway env (sealed) | Control de duelos |
| Owner/Deployer key | Credencial | Local / KMS | Control total del contrato |
| Sesiones de jugadores | Identidad | Backend (JWT + Redis) | Autenticación |
| Resultados VRF | Integridad | On-chain (Ronin VRF) | Fairness de juegos |
| Estado de matchmaking | Operacional | Backend (Redis queues) | Experiencia de juego |

## 2. Actores

| Actor | Tipo | Privilegios | Superficie |
|---|---|---|---|
| **Jugador** | Externo | deposit, withdraw, join-queue, leave-queue | Frontend + WS |
| **Operator** (hot wallet) | Interno | createDuel, resolveGame | Backend worker → on-chain |
| **Owner** (deployer) | Interno | upgrade, pause, unpause, setOperator, setTier, withdrawFees | Multisig / direct |
| **Ronin VRF Coordinator** | Externo (trusted) | fulfillRandomSeed callback | On-chain |
| **Atacante externo** | Adversario | WS connection, on-chain calls | Todo lo público |
| **Validador/Sequencer Ronin** | Externo (trusted) | Ordenar transacciones, censurar | Mempool |
| **Circle (USDC issuer)** | Externo (trusted) | Blacklist addresses, pause USDC | USDC contract |

## 3. Trust Boundaries

```
┌─────────────────────────────────────────────┐
│                 USUARIO                      │
│  Browser + Wallet (Ronin Wallet / Waypoint) │
└──────────────┬──────────────────────────────┘
               │ HTTPS / WSS
               │ ← Trust boundary 1: user input
┌──────────────▼──────────────────────────────┐
│              FRONTEND (Vercel)               │
│  Next.js App Router, CSP, CORS              │
└──────────────┬──────────────────────────────┘
               │ WSS (authenticated)
               │ ← Trust boundary 2: SIWE auth
┌──────────────▼──────────────────────────────┐
│           BACKEND WORKER (Railway)           │
│  Matchmaking, WS, Operator wallet           │
└──────────────┬──────────────────────────────┘
               │ RPC (HTTP/WS)
               │ ← Trust boundary 3: blockchain
┌──────────────▼──────────────────────────────┐
│           RONIN BLOCKCHAIN                   │
│  CryptoDuelsVault, GameResolvers, VRF       │
└─────────────────────────────────────────────┘
```

## 4. Flujo de fondos (critical path)

```
1. Jugador → approve USDC → Vault
2. Jugador → deposit(amount) → Vault registra playerBalances[player] += amount
3. Matchmaking (off-chain) → Operator → createDuel(p1, p2, amount, gameType)
   → Vault mueve playerBalances[p1] -= amount, playerBalances[p2] -= amount
   → Vault registra duelEscrows[duelId] = 2 * amount
   → Vault solicita VRF
4. VRF Coordinator → fulfillRandomSeed(requestId, randomSeed)
   → Vault calcula fee, acredita ganador
   → playerBalances[winner] += (2 * amount - fee)
   → accumulatedFees += fee
   → duelEscrows[duelId] = 0
5. Jugador → withdraw(amount) → Vault transfiere USDC al jugador
```

**Invariante en cada paso:** `sum(playerBalances) + sum(duelEscrows) + accumulatedFees == USDC.balanceOf(vault)`

## 5. STRIDE Analysis

### S — Spoofing (suplantación de identidad)

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Suplantación de jugador en WS | Backend | SIWE auth post-connect | Nonce aleatorio, replay protection, domain binding |
| Suplantación del operator | On-chain | `onlyOperator` modifier | Solo 1 address autorizada |
| Replay de firma SIWE | Backend | Nonce de un solo uso (Redis GETDEL) | TTL en nonces, no reutilizables |

### T — Tampering (manipulación)

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Manipulación de mensajes WS | Backend | Zod schema validation en todos los mensajes | Schemas completos, no parciales |
| Manipulación de resultados de juego | On-chain | VRF determinístico desde seed | Verificar seed → resultado en frontend |
| Alteración de balances | On-chain | Solo funciones autorizadas modifican mappings | Invariante de solvencia |

### R — Repudiation (negación)

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Jugador niega haber jugado | On-chain | Eventos DuelCreated, DuelResolved | Logs inmutables |
| Disputa de resultado | On-chain | VRF proof verificable | Verificación on-chain del seed |

### I — Information Disclosure

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Leak de operator key | Backend | Railway sealed env vars | No logs, no error messages con key |
| Leak de sesión JWT | Backend/Frontend | HttpOnly cookies, short TTL | Token rotation, secure flag |
| Leak de IPs de jugadores | Backend | No logging de IPs en producción | Rate limiting sin persistir IPs |

### D — Denial of Service

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Flood de conexiones WS | Backend | Rate limiting per-IP, max connections | Redis sliding window |
| Flood de mensajes WS | Backend | Rate limiting per-player per-message-type | Configuración por tipo |
| Gas griefing en contratos | On-chain | No loops unbounded, gas limits en tests | Gas report < block limit |
| VRF no responde | On-chain | Timeout + cancelDuel | Devolver fondos a jugadores |

### E — Elevation of Privilege

| Amenaza | Componente | Mitigación | Verificar |
|---|---|---|---|
| Jugador llama funciones de operator | On-chain | `onlyOperator` modifier | Test: revert desde address no autorizada |
| Jugador llama funciones de owner | On-chain | `onlyOwner` modifier | Test: revert desde address no autorizada |
| Re-initialize proxy | On-chain | `initializer` modifier (OZ) | Test: segunda llamada revierte |
| WS sin autenticar envía comandos | Backend | Auth check antes de procesar | Test: mensaje pre-auth rechazado |

## 6. Output esperado

Al completar este template, generar:

```markdown
# Threat Model — CryptoDuels v{version}
Fecha: {fecha}
Auditor: {nombre}

## Resumen ejecutivo
- {N} activos identificados
- {N} actores modelados
- {N} amenazas STRIDE documentadas
- {N} mitigaciones verificadas
- {N} gaps encontrados

## Gaps identificados
| # | Amenaza | Severidad | Mitigación faltante | Prioridad |
|---|---------|-----------|---------------------|-----------|
| 1 | ... | CRÍTICO | ... | P0 |

## Siguiente paso
Proceder a Fase 2: Análisis estático automatizado
```
