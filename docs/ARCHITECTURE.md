# CryptoDuels — Arquitectura Técnica

## Enfoque: Híbrido Pragmático

### Principio
- **On-chain**: Fondos, aleatoriedad (VRF), resolución de juegos
- **Off-chain**: Matchmaking en tiempo real, notificaciones, UX

### Diagrama de Componentes

```
┌─────────────────────────────────────────────────────────┐
│                    FRONTEND (Next.js / Vercel)           │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐             │
│  │ Lobby    │  │ Game UI  │  │ Wallet    │             │
│  │ (colas)  │  │ (anim.)  │  │ (deposit/ │             │
│  │          │  │          │  │  withdraw)│             │
│  └────┬─────┘  └────┬─────┘  └─────┬─────┘             │
│       │              │              │                    │
│       │ WebSocket    │ Events       │ Direct tx          │
└───────┼──────────────┼──────────────┼────────────────────┘
        │              │              │
        ▼              │              ▼
┌───────────────┐      │    ┌──────────────────────────┐
│ BACKEND       │      │    │ RONIN BLOCKCHAIN          │
│ (Worker)      │      │    │                           │
│               │      │    │  ┌─────────────────────┐  │
│ • Colas en    │──────┼───▶│  │ CryptoDuelsVault.sol│  │
│   memoria     │ createDuel │  │ • deposit/withdraw  │  │
│ • WebSocket   │      │    │  │ • createDuel        │  │
│   server      │      │    │  │ • VRF integration   │  │
│ • Operator    │      │    │  │ • fee distribution  │  │
│   wallet      │◀─────┼────│  │ • cancelDuel        │  │
│               │  Events   │  └─────────┬───────────┘  │
└───────────────┘      │    │            │               │
                       │    │  ┌─────────▼───────────┐  │
                       │    │  │ GameResolver.sol     │  │
                       │    │  │ • resolve(type,seed) │  │
                       │    │  │ • CoinFlip, Dice,    │  │
                       │    │  │   HigherLower        │  │
                       │    │  └─────────────────────┘  │
                       │    │                           │
                       │    │  ┌─────────────────────┐  │
                       │    │  │ Ronin VRF Oracle     │  │
                       │    │  │ (nativo del chain)   │  │
                       │    │  └─────────────────────┘  │
                       │    └──────────────────────────┘
                       │
                       └── El frontend escucha eventos on-chain
                           para mostrar resultados
```

### Flujo Técnico de un Duelo

```
Jugador A                Backend               Contrato              VRF Oracle
    │                       │                      │                      │
    │── deposit(USDC) ─────────────────────────────▶│                      │
    │                       │                      │                      │
    │── WS: joinQueue ─────▶│                      │                      │
    │                       │── verify signature   │                      │
    │                       │── verify balance ────▶│                      │
    │                       │◀─ balance OK ────────│                      │
    │                       │── add to queue       │                      │
    │                       │                      │                      │
    │  (Jugador B hace lo mismo)                   │                      │
    │                       │                      │                      │
    │                       │── MATCH FOUND!       │                      │
    │                       │                      │                      │
    │                       │── createDuel(A,B) ──▶│                      │
    │                       │                      │── requestVRF ───────▶│
    │                       │                      │                      │
    │                       │                      │   (~6 segundos)      │
    │                       │                      │                      │
    │                       │                      │◀─ fulfillRandom ─────│
    │                       │                      │── resolve(seed)      │
    │                       │                      │── credit winner      │
    │                       │                      │── collect fee        │
    │                       │                      │── emit DuelResolved  │
    │                       │                      │                      │
    │                       │◀─ DuelResolved event │                      │
    │◀─ WS: result ────────│                      │                      │
    │                       │                      │                      │
    │── withdraw(USDC) ────────────────────────────▶│                      │
```

### Screaming Architecture — Estructura por Dominio

> La estructura grita "plataforma de duelos P2P", no "proyecto Next.js con Express".
> Carpetas nombradas por DOMINIO DE NEGOCIO, no por capa técnica.

#### Monorepo (Turborepo)

```
cryptoduels/
├── contracts/                    ← Smart Contracts (Solidity)
│   ├── contracts/
│   │   ├── CryptoDuelsVault.sol  ← Escrow, VRF, fees, pausable
│   │   ├── GameResolver.sol      ← Seed → winner (sin storage)
│   │   └── interfaces/
│   ├── deploy/
│   ├── test/
│   └── hardhat.config.ts
│
├── apps/
│   ├── web/                      ← Frontend (Next.js 16.2)
│   │   └── src/
│   │       ├── app/              ← Next.js routing (minimal)
│   │       │   ├── (lobby)/      ← Route group: lobby/matchmaking
│   │       │   ├── (games)/      ← Route group: game animations
│   │       │   ├── (wallet)/     ← Route group: deposit/withdraw
│   │       │   └── layout.tsx
│   │       │
│   │       ├── duels/            ← DOMINIO: ciclo de vida del duelo
│   │       │   ├── components/   ← DuelCard, DuelResult, DuelHistory
│   │       │   ├── hooks/        ← useDuelStatus, useDuelHistory
│   │       │   └── types.ts
│   │       │
│   │       ├── games/            ← DOMINIO: juegos P2P
│   │       │   ├── coin-flip/    ← Plugin CoinFlip (animación + lógica)
│   │       │   ├── dice/         ← Plugin Dice
│   │       │   ├── higher-lower/ ← Plugin HigherLower
│   │       │   ├── registry.ts   ← Registro de plugins
│   │       │   └── types.ts      ← GamePlugin interface
│   │       │
│   │       ├── wallet/           ← DOMINIO: operaciones financieras
│   │       │   ├── deposit/      ← DepositFlow, ApprovalStep
│   │       │   ├── withdraw/     ← WithdrawFlow
│   │       │   ├── balance/      ← BalanceDisplay, EscrowInfo
│   │       │   └── hooks/        ← useBalance, useDeposit, useWithdraw
│   │       │
│   │       ├── lobby/            ← DOMINIO: matchmaking
│   │       │   ├── queue/        ← QueueStatus, QueueTimer
│   │       │   ├── tier-select/  ← TierSelector, TierCard
│   │       │   └── hooks/        ← useQueue, useMatchmaking
│   │       │
│   │       ├── auth/             ← DOMINIO: autenticación SIWE
│   │       │   ├── siwe/         ← SIWEProvider, SignMessage
│   │       │   └── hooks/        ← useAuth, useSession
│   │       │
│   │       └── shared/           ← Utilidades realmente compartidas
│   │           ├── ui/           ← Componentes base (shadcn wrappers)
│   │           ├── hooks/        ← useWebSocket, useOnChainEvent
│   │           └── lib/          ← cn(), formatUSDC(), constants
│   │
│   └── worker/                   ← Backend (Node.js Worker)
│       └── src/
│           ├── matchmaking/      ← DOMINIO: emparejar jugadores
│           │   ├── queue.ts      ← Cola por juego+tier
│           │   ├── matcher.ts    ← Algoritmo de match
│           │   └── types.ts
│           │
│           ├── duels/            ← DOMINIO: gestión de duelos
│           │   ├── creator.ts    ← Enviar createDuel al contrato
│           │   ├── resolver.ts   ← Escuchar DuelResolved
│           │   ├── canceller.ts  ← Cancelar duelos expirados
│           │   └── state.ts      ← DuelStateMachine
│           │
│           ├── operator/         ← DOMINIO: wallet operador
│           │   ├── signer.ts     ← Gestión de nonce + firma
│           │   ├── gas.ts        ← Estimación EIP-1559
│           │   └── retry.ts      ← Reintento de transacciones
│           │
│           ├── events/           ← DOMINIO: eventos on-chain
│           │   ├── listener.ts   ← Suscripción a eventos
│           │   ├── processor.ts  ← Procesar DuelResolved, etc.
│           │   └── recovery.ts   ← Reconstruir estado al arrancar
│           │
│           ├── auth/             ← DOMINIO: SIWE verification
│           │   └── siwe.ts
│           │
│           └── ws/               ← DOMINIO: WebSocket server
│               ├── server.ts     ← Setup ws + heartbeat
│               ├── handlers.ts   ← Message routing
│               └── sessions.ts   ← Player session map
│
└── packages/
    └── shared/                   ← Tipos + constantes cross-app
        ├── types/                ← Duel, GameType, TierConfig, DuelStatus
        ├── constants/            ← Addresses, chainIds, tiers
        └── validation/           ← Schemas Zod compartidos
```

#### Reglas de Screaming Architecture

1. **Carpetas = dominios de negocio** — `duels/`, `games/`, `wallet/`, `lobby/`, `matchmaking/`
2. **NO carpetas técnicas genéricas** — Nunca `components/`, `services/`, `utils/` en la raíz
3. **`shared/` solo para lo verdaderamente transversal** — Si algo solo lo usa un dominio, va dentro de ese dominio
4. **Cada dominio es autocontenido** — Tiene sus propios `components/`, `hooks/`, `types.ts`
5. **App Router routing ≠ dominio** — `app/` tiene route groups mínimos que importan de los dominios
6. **Test junto al código** — `duels/__tests__/` o `duels/hooks/useDuelStatus.test.ts`

### Decisiones de Diseño

| Decisión | Elección | Razón |
|----------|----------|-------|
| Matchmaking | Off-chain (backend) | Evita gas por cada join/leave de cola |
| Cola de juegos instantaneos | Cola unica por tier (sin gameType) | Los 3 juegos son 50/50 — cola unica maximiza velocidad de emparejamiento. El servidor asigna el juego aleatoriamente tras el match. |
| Fondos | On-chain (contrato) | Seguridad, transparencia, sin custodia |
| Aleatoriedad | VRF nativo Ronin | Verificable, barato (~$0.08), nativo del ecosistema |
| Resolución | On-chain (GameResolver) | Determinista, auditable, trustless |
| Comunicación | WebSocket | Tiempo real para matchmaking y resultados |
| Balance | Escrow en contrato | Depositar 1 vez, jugar N veces, retirar cuando quiera |
| Upgradeable | UUPS Proxy | Agregar juegos y ajustar parámetros sin migrar fondos |

### Confianza y Seguridad

**Lo que el backend PUEDE hacer:**
- Emparejar jugadores (matchmaking)
- Enviar `createDuel()` al contrato (con operator wallet)
- Notificar resultados via WebSocket

**Lo que el backend NO puede hacer:**
- Mover fondos de un jugador
- Alterar resultados (VRF + resolución on-chain)
- Impedir retiros (withdraw es directo al contrato)

**Si el backend se cae:**
- No se crean nuevos duelos (matchmaking offline)
- Duelos en progreso se resuelven normalmente (VRF es independiente)
- Los jugadores siempre pueden retirar fondos directamente del contrato
- Al reiniciar: el backend reconstruye estado de duelos activos consultando on-chain

---

## Decisiones Pendientes (a decidir durante implementación)

| Decisión | Opciones | Recomendación |
|----------|----------|---------------|
| Hosting backend | Railway vs Fly.io | Evaluar WebSocket support y pricing |
| UUPS timelock | 24h timelock vs solo multisig (MVP) | Solo multisig para MVP, timelock post-MVP |
| Operator wallet storage | Env var vs KMS/HSM | Env var para MVP, KMS para producción |

## Recuperación del Backend

Al reiniciar, el backend debe:
1. Consultar duelos activos on-chain (`status == ACTIVE`)
2. Suscribirse a eventos desde el último bloque conocido
3. Las colas de matchmaking se vacían (jugadores deben re-join via WebSocket)
4. No hay fondos en riesgo — los duelos activos se resuelven por VRF independientemente

## Seguridad de Red

El backend WebSocket debe estar detrás de un reverse proxy (Nginx/Cloudflare) con:
- TLS (`wss://` en producción, no `ws://`)
- CORS / origin validation
- Rate limiting por IP
- Autenticación SIWE por conexión
