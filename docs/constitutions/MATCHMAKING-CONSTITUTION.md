# Matchmaking — Constitución del dominio

> **Status**: Active · **Versión**: 3.0 · **Última actualización**: 2026-10-21 · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del módulo de emparejamiento.
> **Currency**: verified 2026-11-18 against the codebase. §2 fase [3] actualizada al flujo ADR-0036 (enterQueue con stake + createDuelFromQueue firmado por cualquiera de los dos jugadores); el historial v3.0 (operator-signed `createDuel` → dos firmas de jugador, ADR-0022/0026) queda superseded, no borrado. Las ocho propiedades de §1 siguen vigentes — en particular #1 (FIFO estricto) y #7 (`DuelCreated` on-chain canónico), ambas preservadas por el flujo de cola.
> **Naturaleza**: invariantes permanentes del módulo de emparejamiento.
> **Currency**: partially verified 2026-09-16. ✅ All SUTs exist at stated paths: queue.ts, bot.ts, redis-queue.ts, Lua scripts (atomic-pair.lua), all test files referenced in §9/§11. Redis sorted set + Lua atomicity structure verified. ❌ Corrected: §11.A INV-Consent path (matchmaking-invariants.property.test.ts → matchmaking-invariants-isolation.property.test.ts). Removed claim of 4 it.todo markers (only comment heading exists). All property test traceability not checked.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 8 reglas) → §11 (cómo verificarlas).

## 0. Identidad

El matchmaking es el **árbitro neutral** que coordina dos jugadores que quieren duelarse, garantiza que estén ambos listos económicamente, los empareja sin sesgo y los pasa a la fase on-chain donde el contrato toma el relevo.

**NO produce el resultado del juego** — eso lo hace VRF o el motor de skill. Solo decide *quién contra quién*.

> *"Árbitro neutral" es la clave filosófica. Si el matchmaking no es neutral, todo el proyecto miente.*

## 1. Las 8 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **Justicia (FIFO estricto)** | Quien llegó primero a la cola se empareja primero. Sin tiebreakers ocultos | Sesgo silencioso, estafa de confianza |
| 2 | **Atomicidad del emparejamiento** | Sacar dos jugadores de la cola es UNA operación. O salen los dos a la vez, o ninguno | Race condition: el mismo jugador en dos duelos, doble escrow |
| 3 | **Unicidad por jugador** | Un jugador en a lo sumo UNA cola y UN duelo activo. Nunca dos simultáneos | Doble compromiso de fondos |
| 4 | **Recuperabilidad ante fallo** | Si el worker cae, la red se corta o el operator no firma, el sistema vuelve a estado consistente. **Nunca limbo** | Fondos bloqueados sin recurso |
| 5 | **Honestidad observable** | El sistema dice la verdad: cuántos esperan, cuánto se tarda en media, si va a ser bot. Sin números inflados ni "presencia falsa" | El proyecto se convierte en casino |
| 6 | **Liveness (sin esperas eternas)** | Nadie espera indefinidamente. Cada cola con timeout claro y salida explícita: cancelar o aceptar bot | Usuario atrapado, churn |
| 7 | **Autoridad on-chain** | El emparejamiento en Redis **NO es definitivo**. Lo definitivo es `createDuel` confirmado on-chain. Hasta entonces, todo es revertible | Si Redis y blockchain divergen, gana blockchain SIEMPRE |
| 8 | **Consentimiento del bot** | Un humano NUNCA es emparejado contra un bot sin haberlo aceptado explícitamente. El bot se OFRECE (mensaje propuesto: `queue:bot_offered`), el cliente DECIDE (`queue:bot_accepted` o `queue:leave`), y solo entonces se procede. Los nombres concretos del protocolo se establecerán al implementar — la propiedad es la separación oferta → decisión → match | El proyecto se convierte en casino: el árbitro inyecta jugadores artificiales sin consentimiento |

## 2. Flujo conceptual en 5 fases

> **v3.0 (2026-10-21)**: las fases [3]-[5] describen el flujo vigente tras ADR-0022/ADR-0026.
> El operador ya no firma: firman los dos jugadores. La cola (fases [1]-[2]) **no cambia**:
> sigue siendo Redis, FIFO estricto, y nunca contiene un `intentId` porque el intent aún no existe.

```
[1] ENCOLAR              jugador pide entrar; sistema valida (balance,
                         no en otro duelo, no en otra cola); ZADD con timestamp.
                         SIN TRANSACCIÓN: no hay gas por esperar.

[2] EMPAREJAR            bucle constante busca parejas compatibles
                         (mismo gameType + mismo tier); pop atómico de los dos

[3] COMPROMETER ON-CHAIN tras ADR-0036: cada jugador ya bloqueó su stake al
                         firmar `enterQueue`; el emparejador notifica a ambos
                         (match:commit_required) y CUALQUIERA de los dos firma
                         `createDuelFromQueue` (lleva el gas y el msg.value del
                         VRF). El segundo en llegar revierte: la pareja se
                         consume atómicamente, sin doble creación. AUTO-COMMIT
                         (2026-12-06, odd/tasks/auto-commit-flow.md): el cliente
                         dispara esa firma automáticamente — sin botón ni
                         cuenta atrás visible; el jugador confirma en su wallet.
                         La propiedad del flujo no cambia: quien firma paga su
                         gas + VRF (ADR-0022); cualquiera-de-los-dos sigue
                         presente (si el auto-commit falla, el rival puede
                         crear el duelo con la misma transacción).

[4] CONFIRMAR            al minarse el join, el contrato emite `DuelCreated`
                         → ahí (y solo ahí) los dos jugadores reciben
                           "estás en duelo"

[5] RECUPERAR (si falla) antes de [4]: el intent expira (TTL 60 s) y el escrow
                         vuelve íntegro a quien lo puso; ambos vuelven a la cola,
                         el creador al frente. Después de [4]: manda el contrato
                           (cancelDuel, expireDuel, emergency, etc.)
```

**La frontera entre [3] y [4] es el momento crítico del sistema.**
Antes, todo es revertible en Redis. Después, manda blockchain.

**Por qué la cola no va on-chain (ADR-0026)**: el contrato expone
`getOpenIntentCount(address)` y `readDuelIntent(intentId)`, pero **no enumera**.
No existe forma de preguntar "dame todos los intents abiertos". Un cliente que
buscara rival leyendo la cadena tendría que escanear cada `DuelIntentCreated`, lo
que a miles de concurrentes es inviable. La cadena guarda el dinero; la cola
guarda la intención.

### Diagrama de capas

```mermaid
flowchart LR
    Client[Cliente WS] -->|queue:join| Queue[MatchmakingQueue<br/>queue.ts]
    Queue -->|pair FIFO atómico| Pairer[Pairer<br/>designa creador = más antiguo]
    Pairer -->|match:pending| Client
    Client -->|createDuelIntent| Vault[CryptoDuelsVault<br/>on-chain]
    Client -->|joinDuel| Vault
    Vault -->|emit DuelCreated| Listener[Event Listener<br/>listener.ts]
    Listener --> Processor[Event Processor<br/>processor.ts]
    Processor -->|match:found| Client
    Processor -->|clearDuel on resolved| Queue
    Reaper[DuelReaper<br/>duel-reaper.ts] -.->|cleanup orphans| Queue
    Reaper -.->|expireDuel| Vault
```

**Lectura rápida**: el cliente entra por la izquierda y viaja por queue → pairing →
su propia transacción → contrato. La verdad final emerge del contrato
(`DuelCreated`) y rebota hacia el cliente vía processor. El queue **no envía
notificaciones de match confirmado** — eso es responsabilidad del processor sobre
eventos on-chain (clave de la propiedad #7); solo emite `match:pending`, que es
una propuesta, no una confirmación. El reaper limpia estados zombie.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| No self-match (#3) | Validación al encolar (rechazo si ya está) | `ZPOPMIN 2` saca dos miembros distintos por construcción | Contrato revierte si `player1 == player2` |
| No doble duelo (#3) | Mutex Redis por jugador | Single-queue invariant | Mapping `inDuel` on-chain |
| Atomicidad del pop (#2) | Lua/`ZPOPMIN` nativo | Mutex en ambos antes de `createDuel` | `inDuel` check on-chain antes de firmar |
| Justicia FIFO (#1) | Sorted set ordenado por `joinedAt` | Tiebreak por `Date.now()` | Tiebreak final por orden de llamada (`INV-Q10`) |
| Recuperabilidad (#4) | Grace period en reconnect | Replay de eventos al arrancar el worker | `emergencyCancel` on-chain tras timeout configurable |
| Honestidad observable (#5) | Counters derivados de tamaños reales (`Map.size`) | Property tests (INV-5) verifican exactitud | Audit log estructurado (`wideLogger`) cross-checkable |
| Liveness (#6) | Per-player `queueTimeout` configurable | Bot match offer (post-consent) tras timeout | `DuelReaper` periódico para duelos huérfanos |
| Bot dev-only (#8 REVOCADA — bot-dev-autoplay) | `resolveBotEnabled` sólo permite Saigon (202601) | `botEnabled` config gate + recovery self-heal | En mainnet el bot es imposible por configuración, no por consentimiento |

> *Si una capa cae por bug, la siguiente atrapa. Nunca confiar en una sola defensa cuando hay dinero.*

## 4. Diferencia con un casino (alma del proyecto)

Lo que un casino hace y CryptoDuels **NO** hace:

| Casino | CryptoDuels |
|---|---|
| "47 jugadores buscando partida" (mentira para retener) | Cifra real, o "0 jugadores" si lo hay |
| Empareja contra bot sin avisar | Si va a ser bot, **se dice antes** y se acepta explícitamente |
| Latencia artificial "competitiva" | Mínima latencia posible, transparente |
| Algoritmo opaco que decide rivales | FIFO simple, auditable, sin preferencias |
| Retiene fondos en disputas | `withdraw()` y `cancelDuel()` siempre disponibles, nunca pausados |
| "Estás cerca de ganar" — fake feedback | Resultado VRF determinista, on-chain verificable |

> *Si algún feature roza la columna izquierda, se descarta sin discusión.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 8 con **test que falle** si se viola, en caso adversarial (no happy path). La #8 (consentimiento del bot) fue REVOCADA como decisión de producto (bot-dev-autoplay, 2026-12-05): el bot es dev/testnet-only y empareja como jugador regular — los mensajes `queue:bot_offered` / `queue:bot_accepted` NO EXISTEN en el protocolo. La barrera de seguridad es `resolveBotEnabled` (bot-network-gate, permit-list de Saigon) + `botEnabled`. No reintroduzcas el flujo de consentimiento.
- Flujo observable: log estructurado por paso con `playerA`, `playerB`, `gameType`, `tier`, `phase`, `latencyMs`
- Crash a mitad del flujo testeado explícitamente (matar el worker entre [3] y [4] y verificar recovery)
- Autoridad on-chain claramente delimitada: nadie en el código asume que Redis dice la verdad final

**Rechazan sin pestañear:**
- "Funciona el 99% del tiempo" — con dinero real, o es determinista o no shippea
- Optimizaciones de latencia que sacrifiquen atomicidad
- Comentarios "esto debería funcionar" — o se demuestra o no existe
- Tests que solo cubran happy path. **El happy path no es donde se rompe nada**
- Mockear Redis en tests de integración (los mocks divergen del comportamiento real bajo carga)

## 6. Las 11 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de implementar:

1. ¿Qué pasa si A pulsa "buscar partida" dos veces en 50 ms?
2. ¿Qué pasa si A se desconecta entre encolar y emparejar?
3. ¿Qué pasa si el balance de A baja por debajo del entry fee mientras está en cola?
4. ¿Qué pasa si el operator se queda sin RON para gas justo en `[3]`?
5. ¿Qué pasa si `createDuel` revierte on-chain (B inició otro duelo en otro flujo)?
6. ¿Qué pasa si el worker se reinicia entre `[3]` y `[4]`?
7. ¿Qué pasa si dos workers corren a la vez (escalado horizontal)?
8. ¿Qué pasa si la cola tiene un solo jugador durante 5 minutos?
9. ¿Qué pasa si el VRF callback nunca llega tras `createDuel`?
10. ¿Qué pasa si A y B se encolaron simultáneamente con el mismo timestamp?
11. ¿Qué pasa si `match:found` se enviase ANTES de que `DuelCreated` se confirme on-chain?

Si la suite TDD no tiene un test rojo por cada una **antes** de implementar, no es TDD del matchmaking ideal. (Ver §10 para preguntas que se rechazan conscientemente en el queue layer y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **cuatro vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` en `apps/worker/src/matchmaking/` | Cada propiedad de §1 verificada contra inputs aleatorios |
| **Tests adversariales narrativos** | Tests específicos por escenario | Las 11 preguntas de §6, una por test (o rechazo consciente en §10) |
| **Specs de change concretos** | Artefactos SDD (`sdd/<change>/spec`) | Requirements de cambios específicos, GIVEN/WHEN/THEN testeable |
| **Defensa en código** | Mutex, Lua, `inDuel`, etc. | §3, una capa por archivo, comentada con su rol |

**Regla de oro**: cualquier change futuro de matchmaking se rechaza si rompe alguno de los ocho invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/matchmaking-philosophy` (#922)
- Skill: `.pi/skills/matchmaking-engine/SKILL.md` (implementación táctica)
- Specs SDD activos: `sdd/matchmaking-tdd-enterprise/spec` (#686), `/design` (#687)
- Contrato: `contracts/contracts/CryptoDuelsVault.sol` — autoridad final
- Constitución hermana: `docs/constitutions/PROCESSOR-CONSTITUTION.md` — el processor traduce los eventos on-chain del contrato a estado del worker (qué pasa después de que `createDuel` confirma)
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD (cómo se construye la spec ejecutable)

La constitución se traduce a tests en **cuatro capas**, cada una con un propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Invariantes property-based** | `matchmaking-invariants.property.test.ts` | observable post-secuencia | Cada propiedad de §1 se cumple para inputs aleatorios |
| **Model-based lockstep** | `matchmaking-model.property.test.ts` | observable por comando | El estado real coincide con un modelo abstracto tras CADA operación |
| **Multi-instance** | `matchmaking-multi-worker.property.test.ts` | dos workers, mismo Redis | Estado coherente entre instancias, sin matches duplicados |
| **Mutation testing** | `stryker.config.json` + `*-mutation-coverage.test.ts` | mutaciones que sobreviven | Los tests detectan faults reales, no sólo cubren líneas |

Adicional para escenarios concretos: `matchmaking-adversarial*.test.ts` (Q1-Q10 narrativos), `queue-timeout.test.ts` (liveness), `restart-recovery.test.ts` (Q6), `reconnect.test.ts` (Q2), `redis-concurrency.wire.test.ts` (Memurai real para Lua atomicity).

## 10. Properties FUERA DE SCOPE en la capa queue (rechazos conscientes)

La capa de tests del queue **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del queue — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope del queue | Dónde sí se testea |
|---|---|---|---|
| §1.7 | Autoridad on-chain (Redis vs blockchain divergence) | El queue es Redis-only. La divergencia se produce en la frontera saga → contrato | `matchmaking-adversarial-2.test.ts` E.1-5 (lifecycle Redis ↔ on-chain) + `bot-saga.test.ts` C1.1-6 (compensación) + invariante on-chain `sum(balances)+sum(escrows)==USDC.balanceOf(contract)` |
| Q3 | Balance drain post-encolado (jugador encola con balance OK, balance baja antes de match) | El queue no observa balances. La validación está en el saga al firmar `createDuel` | Cubierto pre-encolado en `reconnect.test.ts` S7.1-4. Post-encolado se cubrirá cuando exista UI de withdraw concurrente |
| Q4 | Operator sin RON al firmar `createDuel` | Es estado del operator wallet, no del queue | `operator-wallet-management` skill + `nonce-queue-mutation-coverage.test.ts` cubren la cola del operator |
| Q9 | VRF callback nunca llega | VRF es servicio externo. El queue ya no es dueño del estado tras `[3] EJECUTAR ON-CHAIN` | `duel-reaper-mutation-coverage.test.ts` (timeout de duelos huérfanos) + `matchmaking-adversarial-2.test.ts` E.5 (VRF timeout → cancel + requeue) |
| Q11 | `match:found` puede preceder a `DuelCreated` on-chain | Cross-cutting: la queue propone, el saga firma, el processor reacciona al evento. La queue NO debe poseer la decisión de notificar. La arquitectura garantiza el orden: listener → processor.handleDuelCreated → fire `match:found` | Garantía estructural: `processor.test.ts` prueba que `handleDuelCreated` ES quien dispara `match:found` (10+ assertions sobre el handler); `bot-saga.test.ts` C1.* prueba que cuando `createDuel` falla el saga compensa sin emitir el evento → processor nunca se invoca → `match:found` nunca se dispara. Property cross-stack pura belongs en E2E |
| **Sybil** | mismo humano se empareja consigo mismo via dos addresses | **Aceptado por diseño**: cada address paga su entry fee on-chain. El humano gana de un lado, pierde del otro, neto cero menos la protocol fee. Sin exploit económico. La arquitectura no conoce identidades humanas, sólo addresses | (sin test — by design. Un test que "previniera" Sybil rompería UX legítima de wallets compartidos) |

> *Estos seis rechazos no son "no testeable" — son "testeable en otro layer" o "no debe testearse, by design". El que escribe un test del queue para Q4 está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | Justicia FIFO | `matchmaking-invariants.property.test.ts::INV-1` (insertion order) + `INV-Q10` (timestamp collision tie-break) |
| 2 | Atomicidad del emparejamiento | `matchmaking-invariants.property.test.ts::INV-2` (conservation + concurrent non-overlap) + `matchmaking-multi-worker.property.test.ts::INV-Q7` (multi-instance) + `matchmaking-adversarial.test.ts::S4.1-S4.2` (race guardrail) |
| 3 | Unicidad por jugador | `matchmaking-invariants.property.test.ts::INV-3` (random-ops invariant + double-add reject + pair release) + `matchmaking-adversarial.test.ts::F.3` |
| 4 | Recuperabilidad | `restart-recovery.test.ts::G3.1-G3.4` (worker restart) + `reconnect.test.ts::G2.1-G2.5` (grace period) + `matchmaking-invariants.property.test.ts::INV-Cancel` (pre-match cancellation) |
| 5 | Honestidad observable | `matchmaking-invariants.property.test.ts::INV-5` (3 properties: depth exact + sum-of-buckets + duel count) |
| 6 | Liveness | `queue-timeout.test.ts::QT.1-QT.5` + `QT.H1-H5` (re-arm + cleanup) + `bot.test.ts` (bot match path) |
| 7 | Autoridad on-chain | **Fuera de scope queue layer** — ver §10. Garantizado por arquitectura |
| 8 | Consentimiento del bot | `matchmaking-invariants-isolation.property.test.ts::INV-Consent` (comment heading only — `it.todo` blocks not yet implemented; flow lock is structural) |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | A pulsa "buscar" 2 veces en 50 ms | `matchmaking-invariants.property.test.ts::INV-3` (single-queue invariant) + `matchmaking-adversarial.test.ts::F.3` (rapid double-join) |
| 2 | A se desconecta entre encolar y emparejar | `reconnect.test.ts::G2.1-G2.5` (grace period + restoration) |
| 3 | Balance drain post-queue | **Fuera de scope queue** — ver §10 |
| 4 | Operator sin RON | **Fuera de scope queue** — ver §10 |
| 5 | `createDuel` revierte (B en otro flujo) | `matchmaking-adversarial-2.test.ts::E.1` (compensation + requeue) |
| 6 | Worker se reinicia entre `[3]` y `[4]` | `restart-recovery.test.ts::G3.1-G3.4` |
| 7 | Dos workers concurrentes | `matchmaking-multi-worker.property.test.ts::INV-Q7` (3 properties) + `redis-concurrency.wire.test.ts` (Memurai real) |
| 8 | 1 jugador en cola 5 min | `queue-timeout.test.ts::QT.1` (callback fires) + `bot.test.ts` (bot match path) |
| 9 | VRF callback nunca llega | **Fuera de scope queue** — ver §10. Cubierto post-`[3]` en duel-reaper |
| 10 | Mismo timestamp | `matchmaking-invariants.property.test.ts::INV-Q10` (fake-timer collision) |
| 11 | `match:found` puede preceder a `DuelCreated` on-chain | **Fuera de scope queue** — ver §10. Garantizado por arquitectura |

> *Si añades una propiedad nueva (#9+) o pregunta nueva (Q12+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Metodología transversal: ver [METHODOLOGY-counterexample-pinning.md](METHODOLOGY-counterexample-pinning.md).

## 13. Decision log — por qué estos algoritmos y no otros

Las decisiones arquitecturales del matchmaking no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **FIFO estricto** (no skill-based) | ELO matching, MMR, lobbies privados | El proyecto vende "duelos P2P deterministas con dinero real". Un sistema que ajusta oponente por skill cambia el contrato económico (un buen jugador apuesta más esperando ganar más → casino-flavor). FIFO es auditable, neutral, y respeta la propiedad #5 (honestidad). |
| **Bucket por `(tier, gameType)`** | Single global queue + filtrado al match, o bucket por sólo tier | Filtrar al match es O(n) por intento → no escala. Bucket sólo por tier mezclaría tipos de juego incompatibles. La clave compuesta hace la búsqueda O(1) y mantiene la atomicidad del pop. |
| **Redis sorted set + Lua** (no in-memory map) | Map en memoria del worker | Worker se reinicia → estado se pierde. Redis sobrevive restart, soporta multi-instance horizontal scale (propiedad #7), y `ZPOPMIN`+Lua dan atomicidad cross-process. Trade-off: latencia de red ~1-3ms por op. Aceptable. |
| **Operator hot wallet** (no auto-firma cliente-side) | Cliente firma `createDuel` directamente | Cliente firmando = el cliente decide cuándo se mueve dinero, sin que el matchmaker pueda ofrecer atomicidad. El operator centraliza la decisión de firma post-match, manteniendo la frontera [3]→[4] limpia. Trade-off: operator es punto de centralización (mitigado por nonce queue + emergencyCancel). |
| **Notificación post-confirmación** (`match:found` después de `DuelCreated`) | Notificación optimista al match en Redis | Optimista = miente: el cliente ve "¡emparejado!" pero el dinero podría no estar comprometido aún. Si `createDuel` falla, hay que des-notificar (UX rota). Esperar confirmación on-chain es la propiedad #7 hecha visible. |
| ~~Bot consent explícito~~ → **REVERTIDO (bot-dev-autoplay, 2026-12-05)**: auto-match con bot tras BOT_MATCH_DELAY_MS (5s) | Oferta explícita de consentimiento (queue:bot_offered) | El consent window bloqueaba las pruebas de emparejamiento del director (30s de espera + el modal fallaba) y podía quedar colgado. El bot es herramienta DEV de testnet con wallet propia: el gate de red (`resolveBotEnabled`, sólo Saigon 202601) es lo que lo excluye de mainnet, no el consentimiento. La propiedad #8 queda RECHAZADA conscientemente en §10; en mainnet no hay bot (fondos reales). |
| **Grace period en disconnect** (no immediate remove) | Remover al primer disconnect | Las redes móviles tienen micro-disconnects (~3-5s) constantes. Remover de inmediato = el jugador legítimo pierde su sitio en la cola. Grace period configurable mitiga sin abrir loophole de "reconnect infinito". |

**Cuándo revisitar**: si alguna alternativa descartada se vuelve viable (ej. cliente firma directo cuando account abstraction esté maduro en Ronin), revisar la fila correspondiente y actualizar el "Por qué".

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Address** | Dirección Ethereum/Ronin (`0x...`). Identidad blockchain del jugador |
| **Tier** | Nivel económico del duelo (1, 2, 3 → entry fee creciente en USDC) |
| **Game type** | Tipo de juego (`coin-flip`, `dice`, `RPS`, `chess`, etc.) — define mecánica de resolución |
| **Bucket** | Agrupación `(tier, gameType)`. Sólo jugadores en el mismo bucket pueden emparejarse |
| **Entry fee** | USDC que cada jugador escrows on-chain al confirmarse el duelo |
| **inDuel** | Estado de un jugador "actualmente en duelo activo" (Set en Redis + mapping en contrato) |
| **`createDuel`** | Función del contrato `CryptoDuelsVault` que crea el duelo on-chain (fija jugadores, escrows, gameType) |
| **`DuelCreated`** | Evento emitido por el contrato cuando `createDuel` confirma. Es la SEÑAL canónica de que el duelo existe |
| **`match:found`** | Mensaje WS que notifica a los dos jugadores que su duelo está confirmado. Se envía SÓLO tras `DuelCreated` |
| **Operator** | Hot wallet del backend que firma `createDuel` (su clave vive en el server, no en el cliente) |
| **Saga** | Orquestador de un flujo multi-paso con compensación. `create-duel-saga.ts` coordina match → firma → confirmación |
| **Processor** | Módulo que traduce eventos on-chain a estado del worker + notificaciones (ver `docs/constitutions/PROCESSOR-CONSTITUTION.md`) |
| **Reaper** | Proceso periódico que detecta y limpia duelos huérfanos (timeouts, estados zombie) |
| **VRF** | Verifiable Random Function — servicio Ronin que provee aleatoriedad on-chain auditable para juegos instantáneos |
| **`ZPOPMIN`** | Comando Redis: extrae atómicamente el miembro con menor score de un sorted set. Base de la propiedad #2 |
| **Lua** | Lenguaje de scripting embebido en Redis. Garantiza atomicidad cross-comando dentro de un script |
| **Memurai** | Implementación de Redis para Windows. Usada en `*.wire.test.ts` para validar Lua atomicity real |
| **Stryker** | Framework de mutation testing. Mide si los tests detectan faults reales |
| **fast-check** | Framework de property-based testing. Genera inputs aleatorios y reduce counterexamples |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-1`) |
| **Model-based test** | Test que ejecuta los mismos comandos en una implementación real y un modelo abstracto, asegurando que coinciden tras cada paso |
| **`it.todo`** | Marca de Vitest que declara un test pendiente sin ejecutarlo. Usado para lockear contratos de spec antes de que el código exista |
