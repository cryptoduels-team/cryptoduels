# CryptoDuels — Especificación del Proyecto

> **Actualizado**: 2026-08-31 · Ronin L2 (OP Stack desde 2026-05-12, block 55,577,490) · Currency: verified against codebase 2026-08-31

## Qué es CryptoDuels

Plataforma web de duelos 1v1 P2P en la blockchain Ronin donde dos usuarios compiten en juegos simples e instantáneos (Cara o Cruz, Dados, Higher/Lower) y de habilidad (Ajedrez, Pong) con entrada USDC. La plataforma actúa como **intermediario P2P**, no como casa de apuestas.

- **Equipo**: 1 desarrollador + IA (parte técnica) + 1 socia (Web3/Ronin, teoría y documentación).
- **Posicionamiento**: "duel", "challenge", "entry fee", "prize pool" — nunca "bet", "gamble", "wager". La plataforma no es la banca; facilita enfrentamientos entre pares.

### Flujo del Usuario

1. Conectar Ronin Wallet (o Waypoint keyless) via Tanto Widget
2. Depositar USDC en el smart contract (balance on-chain)
3. Seleccionar juego y tier (cuota de entrada)
4. Entrar en cola de matchmaking automático
5. Sistema empareja con otro jugador del mismo juego+tier
6. VRF on-chain genera resultado verificable (~6 segundos)
7. Ganador recibe el bote (2x entry − fee) acreditado en su balance
8. Retirar USDC del contrato cuando quiera (sin depender del backend)

---

## Arquitectura: Híbrido Pragmático

- **On-chain**: Fondos, aleatoriedad (VRF), resolución de juegos, fees — todo verificable
- **Off-chain**: Matchmaking en tiempo real, notificaciones WebSocket, UX

### Modelo de resolución de dos caminos

| Camino | Dónde se calcula el resultado | Confianza | Juegos |
|--------|-------------------------------|-----------|--------|
| **VRF** (`resolutionMode: 'vrf'`) | On-chain, en `GameResolver.resolve()` durante callback VRF | **Trustless** — el backend solo observa | CoinFlip, Dice, HigherLower |
| **Skill** (`resolutionMode: 'skill'`) | Worker tras verificar replay, publica `replayHash` on-chain | **Trusted** pero auditable y disputable | Chess, Pong |

### Flujo técnico de un duelo

```
Player A                  Worker                  Contract           VRF
   │                        │                       │                  │
   │── deposit USDC ──────────────────────────────►│                  │
   │── WS: joinQueue ──────►│                       │                  │
   │                        │── match (Redis)       │                  │
   │         Player B joins queue...                │                  │
   │                        │── createDuel() ──────►│                  │
   │                        │                       │── requestVRF ──►│
   │                        │                       │   (~6s)         │
   │                        │                       │◄── fulfill ─────│
   │                        │                       │── resolve()     │
   │                        │                       │── credit winner │
   │                        │◄── DuelResolved ──────│                  │
   │◄── WS: result ────────│                       │                  │
```

### Componentes principales

| Componente | Rol | Detalle |
|---|---|---|
| **CryptoDuelsVault** | Escrow USDC, VRF, fees, cancel | [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) |
| **GameResolver** | Seed → winner (stateless) | [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md) |
| **Matchmaking** | Colas Redis por tier, pairing FIFO | [MATCHMAKING-CONSTITUTION.md](MATCHMAKING-CONSTITUTION.md) |
| **EventListener** | Subscripción eventos on-chain | [LISTENER-CONSTITUTION.md](LISTENER-CONSTITUTION.md) |
| **Processor** | Procesa DuelResolved, actualiza estado | [PROCESSOR-CONSTITUTION.md](PROCESSOR-CONSTITUTION.md) |
| **NonceQueue** | Cola serializada para operator tx | [NONCE-QUEUE-CONSTITUTION.md](NONCE-QUEUE-CONSTITUTION.md) |
| **Operator Wallet** | Hot wallet, gas EIP-1559, retry | [INFRA-CONSTITUTION.md](INFRA-CONSTITUTION.md) |
| **SIWE Auth** | Autenticación EIP-4361 | [SIWE-CONSTITUTION.md](SIWE-CONSTITUTION.md) |
| **WebSocket Server** | SessionManager, heartbeat, rate limit | [WS-SERVER-CONSTITUTION.md](WS-SERVER-CONSTITUTION.md) |

### Decisiones de diseño

| Decisión | Elección | Razón |
|---|---|---|
| Matchmaking | Off-chain (Redis) | Sin gas por join/leave |
| Fondos | On-chain (Vault) | Custodia transparente, trustless |
| Randomness | VRF Ronin | Verificable, ~$0.08/request |
| Resolución | On-chain (GameResolver) | Determinista, auditable |
| Comunicación | WebSocket | Real-time para matchmaking |
| Upgrades | UUPS Proxy | Sin migrar fondos |

---

## Smart Contracts

- **CryptoDuelsVault.sol**: UUPS proxy, deposit/withdraw, createDuel (solo operator), VRF callback, fees, cancel. Owner = Gnosis Safe multisig. Ver [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) para las 8 propiedades no negociables.
- **GameResolver.sol**: Funciones puras (sin estado). `resolve(gameType, seed)` → winner. Extensible via `setGameResolver()`. Ver [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md).
- **Ronin-specific**: Solo UUPS (TransparentProxy + OZ v5 rompe). `hardhat-deploy` (NO `openzeppelin-upgrades`). VRF sin subscription — `msg.value` directo.

### Seguridad (resumen)

- Backend **NO** puede mover fondos ni alterar resultados VRF
- `withdraw()` y `cancelDuel()` **NUNCA** se pausan
- Balance re-check atómico en `createDuel()` previene race conditions
- `inDuel` mapping previene participación en dos duelos simultáneos
- Ver [SECURITY.md](SECURITY.md) para threat model completo, edge cases, invariantes formales, y checklist de auditoría.

---

## Economía

| Tier | Monto | Fee | Fee por duelo | Bote ganador |
|------|-------|-----|---------------|-------------|
| 1 | 1 USDC | 5% | 0.10 USDC | 1.90 USDC |
| 2 | 5 USDC | 4% | 0.40 USDC | 9.60 USDC |
| 3 | 10 USDC | 3.5% | 0.70 USDC | 19.30 USDC |
| 4 | 25 USDC | 3% | 1.50 USDC | 48.50 USDC |
| 5 | 50 USDC | 2.5% | 2.50 USDC | 97.50 USDC |
| 6 | 100 USDC | 2% | 4.00 USDC | 196.00 USDC |

**Fee formula**: `fee = (2 × entry × feeBps) / 10000` · Fee distribution: 20% RON (gobernanza) / 20% Treasury / 60% Operaciones.

Ver [ECONOMY.md](ECONOMY.md) para fórmulas detalladas, coste operacional, proyecciones, y patrón de balance/escrow.

---

## Stack Tecnológico

| Capa | Tecnología |
|------|------------|
| **Blockchain** | Ronin L2 (OP Stack, chain ID 2020) |
| **Smart Contracts** | Solidity 0.8.28, Hardhat 3, OpenZeppelin UUPS, Ronin VRF |
| **Frontend** | Next.js 16.3 (App Router), React 19, TypeScript, Tailwind v4, shadcn/ui |
| **Animaciones** | Motion (juegos), GSAP (landing) |
| **Wallet** | Tanto Widget (Wagmi v2 + viem) — Ronin Wallet + Waypoint keyless |
| **Backend** | Node.js worker (Railway), WebSocket (ws), Redis (ioredis) |
| **Auth** | SIWE (EIP-4361) + Waypoint JWT |
| **Testing** | Hardhat 3 (contratos), Vitest (frontend + worker) |
| **Monorepo** | Turborepo, Biome |

Ver [STACK.md](STACK.md) para dependency list completa por workspace, estructura del monorepo, y versiones exactas.

---

## Juegos

### MVP (instantáneos, VRF)

Los tres juegos comparten una **única cola de matchmaking** — el servidor asigna el juego aleatoriamente tras el emparejamiento.

| Juego | Game Type | Resolución | Duración |
|-------|-----------|------------|----------|
| Cara o Cruz | `0` | `seed % 2` | ~8s |
| Dados | `1` | `(seed % 6)+1` vs `((seed>>8)%6)+1`, mayor gana | ~9s |
| Higher/Lower | `2` | `(seed % 100)+1` vs `((seed>>8)%100)+1`, mayor gana | ~8s |

### Skill Games

| Juego | Game Type | Resolución | Cola |
|-------|-----------|------------|------|
| Ajedrez | `3` | Worker verifica jugadas via `resolveSkillDuel()` | Separada |
| Pong | `4` | Worker autoritativo (loop 60 Hz) via `resolveSkillDuel()` | Separada |

Ver [GAMES.md](GAMES.md) para lógica de resolución detallada, estructura de plugins, sistema de anti-cheat (ajedrez), y juegos futuros.

---

## Ronin (post-L2)

Ronin migró a **OP Stack L2** el 2026-05-12 (block 55,577,490). Chain ID mainnet se mantiene en 2020.

- **Gas**: EIP-1559 OP Stack — `priority_fee` floor 20 gwei + `base_fee` dinámico desde 1 gwei
- **Block time**: ~2s (era ~3s pre-hardfork)
- **VRF Coordinator**: `0x16a62a921e7fec5bf867ff5c805b662db757b778` (sin cambio)
- **USDC**: `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc` (CCIP bridged, 6 decimales)
- **Skynet RPC**: SUNSET — migrar a third-party (Alchemy/Chainstack/dRPC)

Ver [RONIN.md](RONIN.md) para RPC endpoints, SDKs, Gas Sponsoring, Fiat On-Ramp, Sourcify verification, Gold Standard checklist, y referencia completa del ecosistema.

---

## Roadmap

### Post-MVP (corto plazo)
- Más juegos instantáneos (Piedra/Papel/Tijera con commit-reveal)
- Trivia/Quiz (multi-turno rápido)
- Leaderboard (eventos on-chain)
- PWA para mobile

### Post-MVP (medio/largo plazo)
- Token propio del proyecto
- App nativa (React Native + Ronin Wallet mobile)
- Indexador (The Graph / SubQuery)
- Geo-blocking (si regulación lo requiere)
- Torneos y brackets

Ver [PHASES.md](PHASES.md) para checklist detallado de implementación por fase.

---

## Documentación Relacionada

| Documento | Contenido |
|-----------|-----------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrama high-level, flujo de duelo, componentes, decisiones |
| [STACK.md](STACK.md) | Tech stack completo, dependencias, monorepo, Next.js 16 features |
| [ECONOMY.md](ECONOMY.md) | Tiers, fees, distribución, coste operacional, proyecciones |
| [GAMES.md](GAMES.md) | Juegos MVP, skill games, plugin system, resolver logic |
| [SECURITY.md](SECURITY.md) | Threat model, edge cases, invariantes formales, auditoría |
| [RONIN.md](RONIN.md) | Ecosistema Ronin completo, SDKs, RPC, Gas, grants |
| [PHASES.md](PHASES.md) | Fases de implementación, roadmap, checklist |
| [CONVENTIONS.md](CONVENTIONS.md) | Coding standards |
| [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) | 8 propiedades no negociables del vault |
| [MATCHMAKING-CONSTITUTION.md](MATCHMAKING-CONSTITUTION.md) | 8 propiedades del matchmaking |
| [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md) | GameResolver: resolución determinista |
| [SIWE-CONSTITUTION.md](SIWE-CONSTITUTION.md) | Autenticación EIP-4361 |
| [WS-SERVER-CONSTITUTION.md](WS-SERVER-CONSTITUTION.md) | WebSocket server y sesiones |
| [LISTENER-CONSTITUTION.md](LISTENER-CONSTITUTION.md) | Eventos on-chain |
| [PROCESSOR-CONSTITUTION.md](PROCESSOR-CONSTITUTION.md) | Procesamiento de DuelResolved |
| [NONCE-QUEUE-CONSTITUTION.md](NONCE-QUEUE-CONSTITUTION.md) | Cola de operator transactions |
| [INFRA-CONSTITUTION.md](INFRA-CONSTITUTION.md) | Operator wallet, infraestructura |
| [CHESS-CONSTITUTION.md](CHESS-CONSTITUTION.md) | Ajedrez: invariantes, anti-cheat, orphan handling |
| [DUEL-GAMES-CONSTITUTION.md](DUEL-GAMES-CONSTITUTION.md) | Duelos multi-juego |
