# CryptoDuels — Arquitectura

> **Status: normative** · **Clase N** · Versión **2.2** · Aprobado 2026-11-18 · Owner: director técnico
>
> Este documento responde **cómo DEBE ser** el sistema por dentro y **cómo DEBE desplegarse**. Son
dos mitades del mismo asunto y viven juntas a propósito: una decisión de organización del código que
ignore cómo se despliega el sistema es una decisión a medias.
>
> **Qué NO contiene este documento.** Ni versiones, ni direcciones de contratos, ni conteos de
> archivos, ni cuánto falta para cumplir cada regla. Un documento de arquitectura que lleva dentro un
> contador de archivos acoplados es una frase que en seis meses ya no se sabe si creer. El estado
> medido, con su fecha, vive en [`CODE-STATE.md`](CODE-STATE.md) (clase F).
>
> **Regla obligatoria de este documento (decisión del director, 2026-10-26):** toda decisión de
> arquitectura declara **su coste**, no solo su elección. Una fila sin trade-off está incompleta y no
> se acepta. El índice de §«Índice de trade-offs» es la puerta de entrada a esas declaraciones.
>
> Ronin L2 (OP Stack desde 2026-05-12). Términos de dominio en [`CONTEXT.md`](../../CONTEXT.md).
>
> **v2.1** separa la norma del estado. Todo dato medido (capas creadas, acoplamiento, conteo de
tests, estado del EntryPoint de ERC-4337) sale de aquí y pasa a `CODE-STATE.md`. Este documento se
queda con la regla y el porqué, que no caducan.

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
   │── enterQueue (firma, paga stake) ────────────►│                  │
   │── WS: join-queue ─────►│                       │                  │
   │                        │  Player B entra con su firma...           │
   │                        │                       │                  │
   │                        │── match (Redis) ──────│                  │
   │                        │   + notify: commit   │                  │
   │                        │     required         │                  │
   │── createDuelFromQueue ───────────────────────►│                  │
   │   (la firma UN jugador;│                       │── requestVRF ──►│
   │    lleva el msg.value  │                       │   (~6-10 s)     │
   │    del VRF)            │                       │◄── fulfill ─────│
   │                        │                       │── resolve()     │
   │                        │                       │── credit winner │
   │                        │                       │── emit Resolved │
   │                        │◄── DuelResolved ──────│                  │
   │◄── WS: result ────────│                       │                  │
```

**Estado del flujo (ADR-0036, vigente en cadena):** el jugador firma su entrada en la cola con su
stake, y cuando el emparejador une a dos jugadores, **cualquiera de los dos** firma la creación
(`createDuelFromQueue`), pagando el gas y el `msg.value` del VRF. El worker **no firma nada** del
flujo de duelo: solo decide el emparejamiento y notifica. El que llega tarde a firmar encuentra la
pareja ya consumida y revierte — no hay doble creación.

**Historia del modelo de gas:** el estado «v1» (operator envía `createDuel` y paga VRF) quedó
**cerrado** con ADR-0036: el operator dejó de crear duelos en el camino de azar. La única firma que
hoy adelanta la plataforma es la liquidación de habilidad (`settleSkillDuel`, permisionless por
diseño pero presentada por el worker — ver [
ECONOMY.md](ECONOMY.md) §Quién paga qué).

## Gas, VRF y quién firma (estado ADR-0036, vigente)

**El jugador paga todo lo que consume y la plataforma no aporta cripto en ningún flujo.** El coste
medido por duelo de azar es **0,2190 RON ≈ $0,0127** (RON a $0,0579, medido 2026-10-20): lo paga
quien firma la creación, con `msg.value` para el VRF. Desglose y errata de las cifras anteriores:
[`ECONOMY.md`](ECONOMY.md) → «Coste marginal por duelo».

- El vault custodia **solo USDC**; nunca RON ni gas propio (invariante, ADR-0022).
- `OPERATOR_ROLE` queda para break-glass (`emergencyCancel`), la liquidación de habilidad
  (mientras no la firme otra cuenta) y administración.
- Sin paymaster y sin bundler: el gas sale de la wallet del jugador, transacción normal firmada por
  su wallet de Ronin. El estado medido del EntryPoint ERC-4337 está en [`CODE-STATE.md`](CODE-STATE.md)
  §5; con la decisión de VISION §5 (solo wallet de firma propia), la abstracción de cuenta dejó de
  ser parte del camino del MVP.
- Resolución de skill duels: **ADR-0024** — `settleSkillDuel` con atestación pre-autorizada,
  permisionless por diseño; hoy la presenta el worker.
- **Aleatoriedad: coordinador VRF propio (ADR-0034).** El proyecto opera su propio coordinador ECVRF
  en Saigon, con el verificador de Chainlink VRF v2.0.0: un solo dueño de la cola de liquidación
  (ADR-0033), fee de fallback calibrada al coste real y alertas de latencia y fallo. La regla de
  arquitectura: **la fuente de azar es el VRF verificado por el contrato, y el proyecto es dueño de
  su operación** — sin dependencia de un oráculo de terceros cuyo calendario no controlamos.

## Componentes Clave

| Componente | Rol | Ref |
|---|---|---|
| **Vault** | Escrow USDC, VRF, fees, pausable | [VAULT-CONSTITUTION.md](../constitutions/VAULT-CONSTITUTION.md) |
| **GameResolver** | Seed → winner (stateless) | [RESOLVER-CONSTITUTION.md](../constitutions/RESOLVER-CONSTITUTION.md) |
| **Skill duels (Chess, Pong)** | El worker aplica las reglas del juego y el Vault liquida on-chain vía `resolveSkillDuel` (replayHash registrado) | [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md), `apps/worker/src/games/` |
| **Matchmaking** | Cola por jugador con stake en escrow (`enterQueue` → `createDuelFromQueue`, ADR-0036) y colas Redis por juego y tier con pairing FIFO; el worker decide quién, los jugadores firman | [MATCHMAKING-CONSTITUTION.md](../constitutions/MATCHMAKING-CONSTITUTION.md) |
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
| Randomness | **Coordinador VRF propio (ADR-0034)** sobre el verificador Chainlink v2.0.0 | Verificable, operado por nosotros, ~0,2043 RON/duelo (medido 2026-10-20); sin calendario de terceros |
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

| Patrón | Qué exige | ¿Cumplido?
|---|---|---|
| **Screaming architecture** | La estructura de carpetas debe gritar el dominio, no la técnica | **Sí, y no se toca** |
| **Arquitectura hexagonal** | El dominio no conoce la cadena, la base de datos ni el reloj; los adaptadores sí | **No. Es la deuda de arquitectura más grande del proyecto** |

> **Dónde se mide el cumplimiento:** en [`CODE-STATE.md`](CODE-STATE.md) (clase F, con fecha). Este
documento dice **qué** exige el patrón y **por qué**; la ficha dice **cuánto falta**. Los números
viven allí para que este documento no caduque cuando el código cambie.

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

**Cuánto falta hoy.** Medido y fechado en [`CODE-STATE.md`](CODE-STATE.md) §2: cero capas creadas y
la mayoría de archivos de `duels/` acoplados a `viem`/`ioredis`. Los números no se copian aquí a
propósito — un documento de arquitectura con un contador de archivos dentro es exactamente el tipo
de frase que en seis meses ya no se sabe si creer.

**Qué se ve en el código, y seguirá siendo cierto aunque cambien los números.** En `duels/` conviven
dos cosas que deberían estar separadas: la lógica de creación de un duelo y el envío de
transacciones. Una es una regla del negocio; la otra es fontanería. Que compartan carpeta es el
síntoma, y por eso el primero de los dos importa `viem`.

**El coste, dicho sin adornos.** La migración toca rutas de importación en decenas de archivos, y la
suite completa del worker depende de esas rutas. No es un refactor de fin de semana: se hace por
módulos, con la suite verde en cada paso, y puede ocupar más que cualquier feature del producto.

**El beneficio, también sin adornos.** Hoy probar la lógica de un duelo exige montar mocks de viem y de
Redis. Con puertos, el dominio se prueba con funciones puras y sin dobles. Eso reduce el coste de cada
test futuro y hace que un fallo de reglas se detecte sin infraestructura.

**Lo que esta decisión NO cambia.** El comportamiento del sistema. Es una reorganización, no un
rediseño: los mismos flujos, los mismos tests, los mismos resultados. Si una migración cambia el
comportamiento, es un bug de la migración, no un efecto deseado.

**Cómo se ejecuta, y cuándo.** No pertenece a ninguna fase de producto
([`PHASES.md`](PHASES.md) §«Tareas de arquitectura pendientes»). Se hace por módulos, en orden de
**mayor acoplamiento primero**: `duels/`, después `matchmaking/`, `chess/`, `events/`, y el frontend
al final. Cada módulo migrado tiene su propio PR con la suite completa en verde.

**Por qué ese orden y no otro.** Se empieza por donde el acoplamiento está más concentrado, porque
es donde la regla gana más y donde el patrón queda demostrado con el caso difícil. El frontend va al
final porque su acoplamiento es mucho menor: hoy la lógica de juego se prueba casi sin infraestructura.

**Por qué el frontend también.** La misma lógica aplica, y su coste es hoy más bajo que en el
worker. El beneficio es el mismo: que la lógica del juego se pueda probar sin montar una wallet.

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
| **Coherencia de código** | Se paga una migración cara antes que una regla aplicada a medias | **§«Arquitectura hexagonal»**: hexagonal en todo el proyecto. El coste real está medido y fechado en [`CODE-STATE.md`](CODE-STATE.md) |
| **Testabilidad** | Se paga una capa de puertos antes que depender de mocks de infraestructura | **§«Arquitectura hexagonal»**: hoy probar la lógica de un duelo exige montar mocks de `viem` y `ioredis`; con puertos, funciones puras |

Once de las diecisiete constituciones cierran sus decisiones con la tabla `| Decisión | Alternativas
descartadas | Por qué |`. Las seis restantes (AUTH-LOBBY-SHARED, CHESS, DUEL-GAMES, INFRA,
MATCHMAKING-WS, WALLET) usan otras formas o no declaran trade-offs: ahí no hay posición escrita que
indexar. **Deuda declarada:** esas seis deberían alinearse con la regla obligatoria de este documento.

## Docs Relacionadas

- [**CODE-STATE.md**](CODE-STATE.md) — **Clase F.** Dónde está el código hoy, medido y fechado. Es el
  complemento de este documento: aquí la meta, allí la distancia
- [CONVENTIONS.md](CONVENTIONS.md) — Clase N. Estándares de código
- [SECURITY.md](SECURITY.md) — Clase N. Invariantes y modelo de amenaza
- [STACK.md](STACK.md) — Clase F. Stack detallado con versiones
- [ECONOMY.md](ECONOMY.md) — Clase N. Dinero, comisión y coste por duelo
- [PHASES.md](PHASES.md) — Clase N. Fases y criterios de salida
- `AGENTS.md` en `contracts/`, `apps/web/`, `apps/worker/`, `packages/shared/` — Skills por zona

La clasificación (N / F / R / D) está definida en [`docs/README.md`](../README.md).

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-05 | Sistema desplegado: contratos, worker, WebSocket, frontend, flujos, gas/VRF, componentes e índice de trade-offs. |
| 2.1 | 2026-10-26 | **Separa la norma del estado medido.** Todo dato de hoy (capas hexagonales creadas, acoplamiento de `duels/`, conteo de tests, estado del EntryPoint de ERC-4337) sale de este documento y pasa a `CODE-STATE.md`, clase F, con fecha y comandos reproducibles. El motivo es concreto: dos documentos de este árbol ya declaraban datos «verificados contra el código» y presentaban como norma lo que era una foto. Este documento se queda con la regla y el porqué, que no caducan cuando cambia el código. |
| 2.0 | 2026-10-26 | Añade la **Parte II: arquitectura de código**, con la decisión de aplicar **hexagonal a todo el proyecto** y el estado real medido (screaming architecture ya cumplida; cero capas hexagonales; 20 de 26 archivos de `duels/` importan `viem`/`ioredis`). Declara obligatorio el trade-off en toda decisión futura. Retira Rock-Paper-Scissors del sistema (ADR-0029) y lo registra como deuda de código. Alinea la sección de Seguridad con la regla de sin empates: un duelo con el backend caído expira con reembolso, no queda estancado ni empata. Añade la medición del EntryPoint de ERC-4337 en Ronin: desplegado, nunca usado, sin bundler ni paymaster en producción. |
| 2.2 | 2026-11-18 | Alineación con el estado real (entrevista de docs): el flujo de duelo se redibuja al modelo ADR-0036 — el jugador firma `enterQueue` con su stake y cualquiera de los dos firma `createDuelFromQueue` con el `msg.value` del VRF; el worker no firma nada del flujo de duelo. La sección de gas/VRF pierde el estado objetivo ERC-4337 (la wallet de firma propia de VISION §5 lo saca del camino del MVP) y gana el **coordinador VRF propio (ADR-0034)** como regla de arquitectura. La tabla de matchmaking describe la cola por jugador. **Hexagonal reconfirmada por el director como norma vigente** (2026-11-18): sigue siendo la deuda de arquitectura más grande y la decisión sigue en pie. |
