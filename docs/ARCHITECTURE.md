# CryptoDuels — Arquitectura

> Ronin L2 (OP Stack desde 2026-05-12). Ver [../CONTEXT.md](../CONTEXT.md) para términos de dominio.

> Currency: verified against codebase 2026-08-31 (skill resolution path, game registry, contract set).

## High-Level

```
┌──────────────────────────────────────────────────────────────────┐
│  SMART CONTRACTS (Ronin L2)                                      │
│                                                                  │
│  CryptoDuelsVault          GameResolver                           │
│  ├─ deposit/withdraw       ├─ resolve(seed)                      │
│  ├─ createDuel             ├─ CoinFlip                           │
│  ├─ VRF request            ├─ Dice                               │
│  ├─ resolveSkillDuel       └─ HigherLower                        │
│  ├─ fee collection                                                │
│  └─ cancelDuel                                                    │
├──────────────────────────────────────────────────────────────────┤
│  WORKER (Node.js)                                                │
│                                                                  │
│  Matchmaking ──► EventListener ──► Processor ──► NonceQueue      │
│     │               │                  │              │           │
│  Redis queues    getLogs/wss        resolve/emit   gas+retry    │
│     │                                              │             │
│     └──────────────── Operator wallet ◄────────────┘             │
├──────────────────────────────────────────────────────────────────┤
│  WEBSOCKET SERVER                                                │
│                                                                  │
│  SIWE Auth ──► SessionManager ──► Heartbeat ──► RateLimit       │
│     │               │                │              │            │
│  nonce+verify   playerId→WS map   30s ping/pong   per-conn     │
├──────────────────────────────────────────────────────────────────┤
│  FRONTEND (Next.js 16 · Vercel)                                  │
│                                                                  │
│  Next.js App    Wallet (Tanto)    Games (plugin)    Lobby        │
│  ├─ RSC         ├─ USDC deposit   ├─ CoinFlip       ├─ queue    │
│  ├─ metadata    ├─ USDC withdraw  ├─ Dice           ├─ tiers    │
│  └─ proxy.ts    ├─ approve        ├─ HigherLower    └─ match    │
│                 └─ RNS display    ├─ Chess                      │
│                                   └─ Pong                       │
└──────────────────────────────────────────────────────────────────┘

  Frontend ◄──WS──► Worker ◄──wss/getLogs──► Contracts ──► VRF Oracle
```

## Flujo de un Duelo

```
Player A                  Worker                  Contract           VRF
   │                        │                       │                  │
   │── deposit USDC ──────────────────────────────►│                  │
   │── WS: joinQueue ──────►│                       │                  │
   │                        │── match (Redis)       │                  │
   │                        │                       │                  │
   │         Player B joins queue...                │                  │
   │                        │                       │                  │
   │                        │── createDuel() ──────►│                  │
   │                        │                       │── requestVRF ──►│
   │                        │                       │   (~6s)         │
   │                        │                       │◄── fulfill ─────│
   │                        │                       │── resolve()     │
   │                        │                       │── credit winner │
   │                        │                       │── emit Resolved │
   │                        │◄── DuelResolved ──────│                  │
   │◄── WS: result ────────│                       │                  │
```

## Componentes Clave

| Componente | Rol | Ref |
|---|---|---|
| **Vault** | Escrow USDC, VRF, fees, pausable | [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) |
| **GameResolver** | Seed → winner (stateless) | [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md) |
| **Skill duels (Chess, Pong)** | Worker determina resultado, Vault lo liquid on-chain via `resolveSkillDuel` (replayHash auditável) | [CHESS-CONSTITUTION.md](CHESS-CONSTITUTION.md), `apps/worker/src/games/` |
| **Matchmaking** | Colas Redis por tier, pairing FIFO | [MATCHMAKING-CONSTITUTION.md](MATCHMAKING-CONSTITUTION.md) |
| **EventListener** | Subscripción eventos on-chain | [LISTENER-CONSTITUTION.md](LISTENER-CONSTITUTION.md) |
| **Processor** | Procesa DuelResolved, actualiza estado | [PROCESSOR-CONSTITUTION.md](PROCESSOR-CONSTITUTION.md) |
| **NonceQueue** | Cola serializada para operator tx | [NONCE-QUEUE-CONSTITUTION.md](NONCE-QUEUE-CONSTITUTION.md) |
| **Operator** | Hot wallet, gas EIP-1559, retry | [INFRA-CONSTITUTION.md](INFRA-CONSTITUTION.md) |
| **SIWE Auth** | Autenticación EIP-4361 | [SIWE-CONSTITUTION.md](SIWE-CONSTITUTION.md) |
| **SessionManager** | Mapa playerId → WebSocket | [WS-SERVER-CONSTITUTION.md](WS-SERVER-CONSTITUTION.md) |

## Decisiones de Diseno

| Decision | Eleccion | Razon |
|---|---|---|
| Matchmaking | Off-chain (Redis) | Sin gas por join/leave |
| Fondos | On-chain (Vault) | Custodia transparente, trustless |
| Randomness | VRF Ronin | Verificable, ~$0.08 |
| Resolucion | On-chain (GameResolver) | Determinista, auditable |
| Comunicacion | WebSocket | Real-time para matchmaking |
| Upgrades | UUPS Proxy | Sin migrar fondos |

## Seguridad

- Backend **NO** puede mover fondos ni alterar resultados de **juegos VRF** (resolution 100% on-chain)
- En **skill games** (Chess, Pong) el worker sí determina el resultado — pagado on-chain y auditable vía `replayHash`; flujo disputable post-MVP (SECURITY.md)
- Backend **PUEDE** emparejar y notificar via WS
- Si el backend cae: duelos activos se resuelven por VRF independientemente
- Jugadores siempre pueden retirar directamente del contrato

## Docs Relacionadas

- [CONVENTIONS.md](CONVENTIONS.md) — Coding standards
- [SECURITY.md](SECURITY.md) — Threat model
- [STACK.md](STACK.md) — Tech stack detallado
- [ECONOMY.md](ECONOMY.md) — Tokenomics y fees
- AGENTS.md en `contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/` — Skills por zona
