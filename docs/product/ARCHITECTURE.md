# CryptoDuels — Arquitectura

> Ronin L2 (OP Stack desde 2026-05-12). Ver [CONTEXT.md](../../CONTEXT.md) para términos de dominio.

> Currency: verified against codebase 2026-10-05 (Effect-TS resiliency, Rock-Paper-Scissors gameType 5, contract set).

## High-Level

```
┌──────────────────────────────────────────────────────────────────┐
│  SMART CONTRACTS (Ronin L2)                                      │
│                                                                  │
│  CryptoDuelsVault          GameResolver                           │
│  ├─ deposit/withdraw       ├─ resolve(seed)                      │
│  ├─ createDuel             ├─ CoinFlip                           │
│  ├─ VRF request            ├─ Dice                               │
│  ├─ resolveSkillDuel       ├─ HigherLower                        │
│  └─ fee collection           └─ Rock-Paper-Scissors (gameType 5)  │
│  ├─ cancelDuel                                                    │
├──────────────────────────────────────────────────────────────────┤
│  WORKER (Node.js)                                                │
│                                                                  │
│  Matchmaking ──► EventListener ──► Processor ──► NonceQueue      │
│     │               │                  │              │           │
│  Redis queues    getLogs/wss        resolve/emit   gas+retry    │
│     │                    │                               │       │
│     └─ RPC resilience (effect) ─► Operator wallet ◄──────┘       │
│     Resilience: circuitBreaker, schedule retry, timeout, abort  │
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
│                                   ├─ Pong                       │
│                                   └─ Rock-Paper-Scissors       │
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

## Gas, VRF y account abstraction (estado objetivo — ADR-0022)

**Estado actual (v1, todavía en producción):** el operator envía `createDuel` y
paga gas y VRF. Coste medido el 2026-10-20: **0,2190 RON por duelo de azar**
(0,2043 de VRF + 0,0147 de gas), es decir **~$0,0127** con RON a $0,0579.
Las cifras anteriores de este documento (~0,10 USD/duelo) estaban mal en dos
ejes: el service charge del VRF faltaba y la conversión a dólares asumía un RON
a $4,00. Desglose y errata: `ECONOMY.md` → «Coste marginal por duelo» y
[ADR-0022](../adr/0022-player-funded-gas-and-account-abstraction.md).

**Estado objetivo:** el jugador paga todo lo que consume y la plataforma no
aporta cripto en ningún flujo. `createDuelIntent` y `joinDuel` ya existen en
`contracts/contracts/CryptoDuelsVaultIntents.sol`, pero **ningún cliente de
`apps/` ni de `packages/` los llama todavía** (checklist A20): falta AA +
cableado de las dos fases.

```
Jugador (smart account, RON propio)
   │  session key con permisos (tope/duelo, tope diario, tiers, caducidad)
   ▼
Bundler (ERC-4337)  ──►  EntryPoint  ──►  CryptoDuelsVault
                                           ├─ createDuelIntent  (escrow p1)
                                           ├─ joinDuel          (escrow p2 + msg.value RON → VRF)
                                           ├─ resolve()         (callback VRF)
                                           └─ retiro            (firma del jugador)
```

- El vault custodia **solo USDC**; nunca RON ni gas propio (invariante).
- `OPERATOR_ROLE` queda para break-glass (`emergencyCancel`) y administración.
- Sin paymaster: el gas sale de la cuenta del jugador. Detalle y alternativas:
  [ADR-0022](../adr/0022-player-funded-gas-and-account-abstraction.md).
- Resolución de skill duels sin operator: **ADR-0024** (ADR-0023 fue superseded). El contrato ya implementa `settleSkillDuel` con atestación pre-autorizada; falta el cliente y el worker (checklist A22).

## Componentes Clave

| Componente | Rol | Ref |
|---|---|---|
| **Vault** | Escrow USDC, VRF, fees, pausable | [VAULT-CONSTITUTION.md](../constitutions/VAULT-CONSTITUTION.md) |
| **GameResolver** | Seed → winner (stateless) | [RESOLVER-CONSTITUTION.md](../constitutions/RESOLVER-CONSTITUTION.md) |
| **Skill duels (Chess, Pong)** | Worker determina resultado, Vault lo liquid on-chain via `resolveSkillDuel` (replayHash auditável) | [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md), `apps/worker/src/games/` |
| **Matchmaking** | Colas Redis por tier, pairing FIFO | [MATCHMAKING-CONSTITUTION.md](../constitutions/MATCHMAKING-CONSTITUTION.md) |
| **EventListener** | Subscripción eventos on-chain | [LISTENER-CONSTITUTION.md](../constitutions/LISTENER-CONSTITUTION.md) |
| **Processor** | Procesa DuelResolved, actualiza estado | [PROCESSOR-CONSTITUTION.md](../constitutions/PROCESSOR-CONSTITUTION.md) |
| **NonceQueue** | Cola serializada para operator tx | [NONCE-QUEUE-CONSTITUTION.md](../constitutions/NONCE-QUEUE-CONSTITUTION.md) |
| Operator | Hot wallet, gas EIP-1559, retry · **solo break-glass desde ADR-0022** | [INFRA-CONSTITUTION.md](../constitutions/INFRA-CONSTITUTION.md) |
| **SIWE Auth** | Autenticación EIP-4361 | [SIWE-CONSTITUTION.md](../constitutions/SIWE-CONSTITUTION.md) |
| **SessionManager** | Mapa playerId → WebSocket | [WS-SERVER-CONSTITUTION.md](../constitutions/WS-SERVER-CONSTITUTION.md) |

## Decisiones de Diseño

| Decisión | Elección | Razón |
|---|---|---|
| Matchmaking | Off-chain (Redis) | Sin gas por join/leave |
| Fondos | On-chain (Vault) | Custodia transparente, trustless |
| Randomness | VRF Ronin | Verificable, ~0,2043 RON/duelo (medido 2026-10-20) |
| Resolución | On-chain (GameResolver) | Determinista, auditable |
| Comunicación | WebSocket | Real-time para matchmaking |
| Upgrades | UUPS Proxy | Sin migrar fondos |

### Índice de trade-offs

Cada decisión de este proyecto paga un coste. Este índice lleva a la fila que lo declara; el detalle vive en el artefacto, no aquí.

| Eje | Posición | Dónde se declara |
|---|---|---|
| Latencia | Se acepta latencia extra cuando compra atomicidad o corrección | `MATCHMAKING-CONSTITUTION.md` → "Redis sorted set + Lua" (~1-3 ms por op, aceptable) · `PROCESSOR-CONSTITUTION.md` → "VRF tracking via `publicClient.readContract` post-evento" (un round-trip RPC por `DuelCreated`, aceptado) |
| Disponibilidad | Se sacrifica ante riesgo de fondos (fail-closed) | [`adr/0008-redis-fail-closed.md`](../adr/0008-redis-fail-closed.md) |
| Consistencia | Convergencia antes que exactly-once; nunca notificar antes de la confirmación on-chain | [`adr/0008-redis-fail-closed.md`](../adr/0008-redis-fail-closed.md) · `PROCESSOR-CONSTITUTION.md` → "Marcar como procesado ANTES del handler" |
| Fiabilidad | El fallo de un componente no debe bloquear el flujo completo | `VAULT-CONSTITUTION.md` → "Pull pattern para fees" · `NONCE-QUEUE-CONSTITUTION.md` → "Retry SOLO en errores nonce" |
| Mantenibilidad | Contratos reemplazables y gates propios antes que dependencias abandonadas | `RESOLVER-CONSTITUTION.md` → "Deploy-and-replace via `vault.setGameResolver`" · `VAULT-CONSTITUTION.md` → "Storage layout gate custom (no plugin)" |
| Simplicidad | Mecanismos simples y single-instance hasta que la carga real exija más | `NONCE-QUEUE-CONSTITUTION.md` → "In-memory queue (no Redis)" · `PROCESSOR-CONSTITUTION.md` → "`DeliveryManager`" (Kafka descartado por complejidad operacional) |
| Coste | Se paga gas o RPC extra antes que un upgrade de contrato o un riesgo de bloqueo | `PROCESSOR-CONSTITUTION.md` → "VRF tracking via `publicClient.readContract` post-evento" · `NONCE-QUEUE-CONSTITUTION.md` → "Retry SOLO en errores nonce" · [`adr/0010-tgrep-code-search.md`](../adr/0010-tgrep-code-search.md) |

Once de las diecisiete constituciones cierran sus decisiones con la tabla `| Decisión | Alternativas descartadas | Por qué |`. Las seis restantes (AUTH-LOBBY-SHARED, CHESS, DUEL-GAMES, INFRA, MATCHMAKING-WS, WALLET) usan otras formas o no declaran trade-offs: ahí no hay posición escrita que indexar.

## Seguridad

- Backend **NO** puede mover fondos ni alterar resultados de **juegos VRF** (resolution 100% on-chain)
- En **skill games** (Chess, Pong) el worker sí determina el resultado — pagado on-chain y auditable vía `replayHash`; flujo disputable post-MVP (SECURITY.md)
- Backend **PUEDE** emparejar y notificar via WS
- Si el backend cae: los duelos de azar activos se resuelven igualmente (VRF + resolver on-chain). Los duelos de habilidad NO: el worker es la fuente del resultado y la partida espera a que vuelva o expira.
- Jugadores siempre pueden retirar directamente del contrato

## Docs Relacionadas

- [CONVENTIONS.md](CONVENTIONS.md) — Coding standards
- [SECURITY.md](SECURITY.md) — Threat model
- [STACK.md](STACK.md) — Tech stack detallado
- [ECONOMY.md](ECONOMY.md) — Tokenomics y fees
- AGENTS.md en `contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/` — Skills por zona
