# CryptoDuels — Arquitectura

> **Status: normative** · Versión **2.0** · 2026-10-26 · Owner: director técnico
>
> Este documento responde **cómo se despliega el sistema y cómo se organiza el código por dentro**.
> Son dos mitades del mismo asunto y viven juntas a propósito: una decisión de organización del código
> que ignore cómo se despliega el sistema es una decisión a medias.
>
> **Regla obligatoria de este documento (decisión del director, 2026-10-26):** toda decisión de
> arquitectura declara **su coste**, no solo su elección. Una fila sin trade-off está incompleta y no
> se acepta. El índice de §«Índice de trade-offs» es la puerta de entrada a esas declaraciones.
>
> Ronin L2 (OP Stack desde 2026-05-12). Términos de dominio en [`CONTEXT.md`](../../CONTEXT.md).
>
> **v2.0** añade la mitad que faltaba: la organización interna del código (§«Arquitectura de código»),
> con la decisión de aplicar arquitectura hexagonal a todo el proyecto. Retira Rock-Paper-Scissors del
> sistema y alinea la sección de seguridad con la regla de sin empates (ADR-0029).

---

# Parte I — El sistema desplegado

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
│  ├─ settleSkillDuel                                               │
│  ├─ cancelDuel / expireDuel                                       │
│  └─ fee collection                                                │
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
│                                   └─ Pong                       │
└──────────────────────────────────────────────────────────────────┘

  Frontend ◄──WS──► Worker ◄──wss/getLogs──► Contracts ──► VRF Oracle
```

**Catálogo de juegos: cinco.** Tres de azar (CoinFlip, Dice, HigherLower) y dos de habilidad (Chess,
Pong). Rock-Paper-Scissors (gameType 5) está **retirado del producto** (ADR-0029) y sigue en el código
como deuda: retirarlo de `packages/shared` y `GameResolver` es tarea pendiente.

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

**Estado objetivo del flujo (ADR-0022):** el duelo lo crean los jugadores en dos fases
(`createDuelIntent` + `joinDuel`), no el worker con `createDuel`. El diagrama de arriba es el flujo que
corre **hoy**; el objetivo está en §«Gas, VRF y account abstraction».

## Gas, VRF y account abstraction (estado objetivo — ADR-0022)

**Estado actual (v1, todavía en producción):** el operator envía `createDuel` y paga gas y VRF. Coste
medido el 2026-10-20: **0,2190 RON por duelo de azar** (0,2043 de VRF + 0,0147 de gas), es decir
**~$0,0127** con RON a $0,0579. Las cifras anteriores de este documento (~0,10 USD/duelo) estaban mal
en dos ejes: el service charge del VRF faltaba y la conversión a dólares asumía un RON a $4,00.
Desglose y errata: [`ECONOMY.md`](ECONOMY.md) → «Coste marginal por duelo» y
[ADR-0022](../adr/0022-player-funded-gas-and-account-abstraction.md).

**Estado objetivo:** el jugador paga todo lo que consume y la plataforma no aporta cripto en ningún
flujo. `createDuelIntent` y `joinDuel` ya existen en
`contracts/contracts/CryptoDuelsVaultIntents.sol`, pero **ningún cliente de `apps/` ni de `packages/`
los llama todavía** (checklist A20): falta el cableado de las dos fases.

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

**Sobre el bundler de ERC-4337 en Ronin, medido 2026-10-25.** Los EntryPoints v0.6 y v0.7 **están
desplegados** en Ronin mainnet (verificado contra el RPC), pero el contador de transacciones del v0.6
es **1**: desplegado una vez, nunca usado. No hay bundler ni paymaster en producción. Es decir: la
infraestructura base existe y el servicio no. Planificar sobre un bundler que nadie ha operado es un
riesgo declarado, no una capacidad disponible.

- Resolución de skill duels sin operator: **ADR-0024**. El contrato ya implementa `settleSkillDuel`
  con atestación pre-autorizada; falta el cliente y el worker (checklist A22).

## Componentes Clave

| Componente | Rol | Ref |
|---|---|---|
| **Vault** | Escrow USDC, VRF, fees, pausable | [VAULT-CONSTITUTION.md](../constitutions/VAULT-CONSTITUTION.md) |
| **GameResolver** | Seed → winner (stateless) | [RESOLVER-CONSTITUTION.md](../constitutions/RESOLVER-CONSTITUTION.md) |
| **Skill duels (Chess, Pong)** | El worker aplica las reglas del juego y el Vault liquida on-chain vía `resolveSkillDuel` (replayHash registrado) | [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md), `apps/worker/src/games/` |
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

## Seguridad

- Backend **NO** puede mover fondos ni alterar resultados de **juegos de azar** (resolución 100 %
  on-chain).
- En **juegos de habilidad** (Chess, Pong) el worker **arbitra**: aplica las reglas del juego y
  registra un hash del replay. El resultado es **arbitrado, no demostrado**, mientras el replay no sea
  verificable por el jugador. Flujo de disputa: deuda declarada ([`SECURITY.md`](SECURITY.md)).
- Backend **PUEDE** emparejar y notificar vía WS.
- **Si el backend cae:** los duelos de azar activos se resuelven igualmente (VRF + resolver on-chain).
  Los duelos de habilidad no: el worker es quien aplica las reglas, así que la partida espera a que
  vuelva o **expira con reembolso** (`expireDuel`, permissionless). No queda estancada y **no termina
  en empate** (ADR-0029): si llega a la expiración, el reembolso es proporcional y nadie gana ni
  pierde por el fallo técnico.
- Jugadores siempre pueden retirar directamente del contrato.

---

# Parte II — Arquitectura de código

Esta mitad no existía en la v1.0 y es la decisión más costosa del documento.

## Los dos patrones que gobiernan el código

| Patrón | Qué exige | Estado medido (2026-10-26) |
|---|---|---|
| **Screaming architecture** | La estructura de carpetas debe gritar el dominio, no la técnica | **Ya cumplido** |
| **Arquitectura hexagonal** | El dominio no conoce la cadena, la base de datos ni el reloj; los adaptadores sí | **No implementado** |

### Screaming architecture — ya cumplida

```
apps/worker/src/   duels/  chess/  matchmaking/  games/  vrf/  operator/  events/  ws/
apps/web/src/      lobby/  duels/  games/  wallet/  history/  practice/  matchmaking/
packages/shared/src/  games/  types/  schemas/  constants/  validation/
```

No hay `controllers/`, `services/` ni `repositories/`. Alguien que abra el repositorio ve «duelos,
juegos, emparejamiento», no «capa de servicios». **Este patrón no se toca: ya es el correcto.**

### Arquitectura hexagonal — decisión: se aplica a todo el proyecto

**Decisión del director (2026-10-26):** hexagonal en **todo** el proyecto, no solo en los módulos
donde el dominio es rico. Se acepta el coste a cambio de coherencia: una regla que se aplica a medias
deja de ser una regla y se convierte en una preferencia.

**Qué significa en concreto.** Cada módulo de dominio se organiza en cuatro capas:

| Capa | Contiene | Regla dura |
|---|---|---|
| `domain/` | Entidades, reglas del juego, invariantes, máquinas de estado | **Cero imports** de `viem`, `ioredis`, `ws`, `next`, `express` ni del reloj del sistema. Funciones puras siempre que se pueda |
| `application/` | Casos de uso: crear duelo, resolver, expirar | Orquesta el dominio y llama a puertos. No habla con la cadena directamente |
| `ports/` | Interfaces: `VaultPort`, `RandomnessPort`, `ClockPort`, `QueuePort`, `NotifierPort` | Solo tipos e interfaces. Cero implementación |
| `adapters/` | Implementaciones: `ViemVaultAdapter`, `RedisQueueAdapter`, `SystemClock` | Es el **único** sitio que importa `viem`, `ioredis` o `ws` |

**El estado actual, medido.** Hoy las cuatro capas no existen y el acoplamiento es real:

| Medición | Resultado |
|---|---|
| Carpetas `domain`/`application`/`ports`/`adapters` en el monorepo | **0** |
| Archivos en `apps/worker/src/duels/` que importan `viem` o `ioredis` directamente | **20 de 26** |
| Ejemplo del acoplamiento | `creator.ts` (lógica de creación) y `duel-operator.ts` (envío de transacciones) conviven en la misma carpeta, y el primero importa `viem` |

**El coste, dicho sin adornos.** La migración toca rutas de importación en decenas de archivos. Los
3060 tests del worker dependen de la estructura actual en sus imports. No es un refactor de fin de
semana: es un trabajo que se hace por módulos, con la suite verde en cada paso, y que puede ocupar más
que cualquier feature del producto.

**El beneficio, también sin adornos.** Hoy probar la lógica de un duelo exige montar mocks de viem y de
Redis. Con puertos, el dominio se prueba con funciones puras y sin dobles. Eso reduce el coste de cada
test futuro y hace que un fallo de reglas se detecte sin infraestructura.

**Lo que esta decisión NO cambia.** El comportamiento del sistema. Es una reorganización, no un
rediseño: los mismos flujos, los mismos tests, los mismos resultados. Si una migración cambia el
comportamiento, es un bug de la migración, no un efecto deseado.

**Cómo se ejecuta, y cuándo.** No pertenece a ninguna fase de producto
([`PHASES.md`](PHASES.md) §«Tareas de arquitectura pendientes»). Se hace por módulos, en orden de
acoplamiento: primero `duels/` (20 de 26 archivos acoplados), después `matchmaking/`, `chess/`, `events/`, y
el frontend al final. Cada módulo migrado tiene su propio PR con la suite completa en verde.

**Por qué el frontend también.** La misma lógica aplica, aunque hoy el acoplamiento es menor: en
`apps/web/src/games/pong/` solo un archivo de mock (`PongGameMock.tsx`) importa Wagmi o Next. El coste
de migrar el frontend es más bajo que en el worker, y el beneficio es el mismo: que la lógica del juego
se pueda probar sin montar una wallet.

## Reglas de dependencia entre capas

```
        ┌─────────────┐
        │   domain    │  ← no importa nada de fuera de sí mismo
        └──────┬──────┘
               │
        ┌──────▼──────┐
        │ application │  ← importa domain y ports
        └──────┬──────┘
               │
        ┌──────▼──────┐
        │    ports    │  ← solo interfaces; importa domain
        └──────▲──────┘
               │
        ┌──────┴──────┐
        │  adapters   │  ← importa ports y domain; es el único que toca el exterior
        └─────────────┘
```

**La regla que se puede verificar con un test:** ningún archivo bajo `domain/` importa `viem`,
`ioredis`, `ws`, `next` ni `express`. Eso es comprobable con un test de imports y debe existir antes de
declarar un módulo migrado. Sin ese test, la arquitectura es una intención, no una garantía.

## Índice de trade-offs

Cada decisión de este proyecto paga un coste. Este índice lleva a la fila que lo declara; el detalle
vive en el artefacto, no aquí.

| Eje | Posición | Dónde se declara |
|---|---|---|
| Latencia | Se acepta latencia extra cuando compra atomicidad o corrección | `MATCHMAKING-CONSTITUTION.md` → "Redis sorted set + Lua" (~1-3 ms por op, aceptable) · `PROCESSOR-CONSTITUTION.md` → "VRF tracking via `publicClient.readContract` post-evento" (un round-trip RPC por `DuelCreated`, aceptado) |
| Disponibilidad | Se sacrifica ante riesgo de fondos (fail-closed) | [`adr/0008-redis-fail-closed.md`](../adr/0008-redis-fail-closed.md) |
| Consistencia | Convergencia antes que exactly-once; nunca notificar antes de la confirmación on-chain | [`adr/0008-redis-fail-closed.md`](../adr/0008-redis-fail-closed.md) · `PROCESSOR-CONSTITUTION.md` → "Marcar como procesado ANTES del handler" |
| Fiabilidad | El fallo de un componente no debe bloquear el flujo completo | `VAULT-CONSTITUTION.md` → "Pull pattern para fees" · `NONCE-QUEUE-CONSTITUTION.md` → "Retry SOLO en errores nonce" |
| Mantenibilidad | Contratos reemplazables y gates propios antes que dependencias abandonadas | `RESOLVER-CONSTITUTION.md` → "Deploy-and-replace via `vault.setGameResolver`" · `VAULT-CONSTITUTION.md` → "Storage layout gate custom (no plugin)" |
| Simplicidad | Mecanismos simples y single-instance hasta que la carga real exija más | `NONCE-QUEUE-CONSTITUTION.md` → "In-memory queue (no Redis)" · `PROCESSOR-CONSTITUTION.md` → "`DeliveryManager`" (Kafka descartado por complejidad operacional) |
| Coste | Se paga gas o RPC extra antes que un upgrade de contrato o un riesgo de bloqueo | `PROCESSOR-CONSTITUTION.md` → "VRF tracking via `publicClient.readContract` post-evento" · `NONCE-QUEUE-CONSTITUTION.md` → "Retry SOLO en errores nonce" · [`adr/0010-tgrep-code-search.md`](../adr/0010-tgrep-code-search.md) |
| **Coherencia de código** | Se paga una migración cara antes que una regla aplicada a medias | **§«Arquitectura hexagonal»**: hexagonal en todo el proyecto. Coste medido: **20 de 26** archivos de `duels/` acoplados a `viem`/`ioredis`, y 3060 tests del worker cuyos imports dependen de la estructura actual |
| **Testabilidad** | Se paga una capa de puertos antes que depender de mocks de infraestructura | **§«Arquitectura hexagonal»**: hoy probar la lógica de un duelo exige montar mocks de `viem` y `ioredis`; con puertos, funciones puras |

Once de las diecisiete constituciones cierran sus decisiones con la tabla `| Decisión | Alternativas
descartadas | Por qué |`. Las seis restantes (AUTH-LOBBY-SHARED, CHESS, DUEL-GAMES, INFRA,
MATCHMAKING-WS, WALLET) usan otras formas o no declaran trade-offs: ahí no hay posición escrita que
indexar. **Deuda declarada:** esas seis deberían alinearse con la regla obligatoria de este documento.

## Docs Relacionadas

- [CONVENTIONS.md](CONVENTIONS.md) — Estándares de código
- [SECURITY.md](SECURITY.md) — Invariantes y modelo de amenaza
- [STACK.md](STACK.md) — Stack detallado con versiones
- [ECONOMY.md](ECONOMY.md) — Dinero, comisión y coste por duelo
- [PHASES.md](PHASES.md) — Fases y criterios de salida
- `AGENTS.md` en `contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/` — Skills por zona

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-05 | Sistema desplegado: contratos, worker, WebSocket, frontend, flujos, gas/VRF, componentes e índice de trade-offs. |
| 2.0 | 2026-10-26 | Añade la **Parte II: arquitectura de código**, con la decisión de aplicar **hexagonal a todo el proyecto** y el estado real medido (screaming architecture ya cumplida; cero capas hexagonales; 20 de 26 archivos de `duels/` importan `viem`/`ioredis`). Declara obligatorio el trade-off en toda decisión futura. Retira Rock-Paper-Scissors del sistema (ADR-0029) y lo registra como deuda de código. Alinea la sección de Seguridad con la regla de sin empates: un duelo con el backend caído expira con reembolso, no queda estancado ni empata. Añade la medición del EntryPoint de ERC-4337 en Ronin: desplegado, nunca usado, sin bundler ni paymaster en producción. |
