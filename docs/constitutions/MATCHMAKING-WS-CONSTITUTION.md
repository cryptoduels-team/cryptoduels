# MATCHMAKING-WS-CONSTITUTION — `web/matchmaking + web/ws` (cliente)

> Currency: verified against codebase 2026-09-16 (4 SUTs paths confirmed; reducer SUT row corrected to `ws/state/game-reducer.ts`).

> Spec ejecutable de los 4 SUTs colaborativos del cliente que orquestan el ciclo de vida de matchmaking + WebSocket. Mirror de `DUEL-GAMES-CONSTITUTION.md` (P4.3) y `WALLET-CONSTITUTION.md` (P4.2).

**Versión:** 1.0
**Fecha:** 2026-05-06
**Patrón aplicado:** REWRITE-mirror (9º consecutivo).
**Rama:** `chore/web-matchmaking-ws-grade-up-p4-4`
**SUTs cubiertos:** GameReducer, WsBackoff, WsMessageQueue, UseCountdown.

---

## §1 — Identidad

`web/matchmaking + web/ws cliente` es el **front-end del ciclo de vida del duelo** desde el punto de vista del jugador:

1. Buscar oponente (`queue:joined → match:pending → match:found`).
2. Mantener la conexión WS resiliente (reconnect con backoff, queue de mensajes durante cortes, autenticación SIWE).
3. Cruzar el resultado WS contra el evento on-chain (verificado por `web/duel` — P4.3).

**No custodia fondos directamente** — los fondos están en `contracts/vault`. El cliente sólo orquesta UI y reproduce la verdad de cadena. Pero **es fund-flow-adjacent**: una regresión en el reducer que mostrara "ganaste" en una fase incorrecta, o una pérdida silenciosa de mensajes en el queue durante reconnect, llevaría al usuario a tomar decisiones financieras sobre estado falso.

## §2 — Glosario

| Término | Definición |
|---|---|
| **MatchPhase** | Estado del state machine cliente: `idle → searching → pending → matched → resolving → resolved`. |
| **Stale message** | Mensaje WS que llega tras un cambio de fase que lo invalida (ej. `match:found` después de un `RESET`). El reducer DEBE absorberlo (`return state` por referencia). |
| **Reset path** | Las cinco transiciones que pueden regresar la fase: `RESET`, `RESET_MATCH`, `duel:cancelled`, `duel:force_cancelled`, `error` durante `searching`. |
| **Play-again path** | `queue:joined` desde `resolved` — el jugador termina un duelo y rejoin sin pasar por `idle` explícito. |
| **Backoff cap** | `MAX_DELAY_MS = 30_000` ms — tope duro al exponencial; previene `2^∞ → Infinity`. |
| **Jitter** | Aditivo, bounded por `BASE_DELAY_MS`. Anti-thundering-herd. |
| **TTL absoluto** | `expiresAt` en wall-clock millis (no relativo). Una sola comparación contra `Date.now()` evict. |
| **Pure queue function** | `enqueue` / `evictExpired` / `prepareFlush` retornan nueva cola; el side effect (`ws.send`) vive en el hook. |

## §3 — Diagrama — `gameReducer` state machine

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> searching: queue:joined
  searching --> idle: error / queue:left / RESET / RESET_MATCH
  searching --> pending: match:pending
  pending --> matched: match:found
  matched --> resolving: duel:resolving
  resolving --> resolved: duel:resolved
  resolved --> searching: queue:joined (play-again)
  matched --> idle: duel:cancelled / duel:force_cancelled
  resolving --> idle: duel:cancelled / duel:force_cancelled
  resolved --> idle: RESET / RESET_MATCH

  note right of resolving
    match:found stale
    aquí es ABSORBIDO
    (P4.4 fix — INV-MonotonicMatchPhase)
  end note
```

## §4 — Invariantes ejecutables

### §4.1 — `WsBackoff` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-WsBackoffBounds** | `delay` finito y en `[exp, exp + BASE_DELAY_MS]` para todo `attempt ≥ 1` y todo RNG en `[0,1)`. | Si `delay` fuera NaN/Infinity, `setTimeout` dispararía inmediato (DDoS al servidor) o nunca (reconnect dead-loop). |
| **INV-WsBackoffMonotonicUpToCap** | A jitter constante, `delay(n+1) ≥ delay(n)` para todo `n`, saturando en `MAX_DELAY_MS`. | Anti-regression contra usar `2 * attempt` en lugar de `2 ** attempt`. |
| **INV-WsBackoffJitterBounded** | El spread máximo del jitter para el mismo attempt es `≤ BASE_DELAY_MS`. | Spread fijo evita que clientes con altos `attempt` sufran varianza absurda. |

### §4.2 — `WsMessageQueue` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-WsQueueRespectsMaxSize** | `enqueue` retorna `accepted=false` cuando `queue.length ≥ maxSize`, `accepted=true` con `length+1` en otro caso. | Backpressure como contrato; previene leak de memoria durante disconnect largo. |
| **INV-WsQueueEvictRemovesOnlyExpired** | Tras `evictExpired(queue, now)`, los entries restantes son exactamente los con `expiresAt > now` (estricto). | El borde `expiresAt === now` se trata como expirado — alinea con `Date.now()` semantics. |
| **INV-WsQueueFlushPartitionsByTtl** | `prepareFlush` particiona la cola en `(fresh, expired)` lossless con `fresh.length + expired.length === queue.length`, FIFO preservado en cada slice. | Una partición lossy enviaría mensajes expirados (replay) o droppearía silenciosamente (callers no detectan). |

### §4.3 — `gameReducer` (5 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-StaleAbsorbing** | Para todo estado alcanzable y todo mensaje stale para esa fase, `gameReducer(state, msg)` retorna **la misma referencia**. | Performance (no re-render innecesario) + prueba semántica de "absorbido". |
| **INV-Idempotence** | Aplicar el mismo `match:found` o `duel:resolved` dos veces con mismo payload retorna la misma referencia en la 2ª aplicación. | El `DeliveryManager` del worker reintenta hasta el ack — el cliente DEBE tolerar duplicados. |
| **INV-ResetIsTotalClear** | `gameReducer(any, RESET)` deep-equals `INITIAL_GAME_STATE` para todo estado de entrada. | Recovery contract — UI confía en limpieza atómica tras wallet disconnect. |
| **INV-NoUndefinedFields** | Tras cualquier reduce, todas las keys de `GameState` están definidas (no `undefined`). `null` está permitido. | Previene crashes en componentes UI ("cannot read property of undefined"). |
| **INV-MonotonicMatchPhase** | La fase sólo regresa via los 5 reset paths o el play-again path. Cualquier otra regresión es bug. | **Cazó un bug pre-existente**: `match:found` durante `resolving`/`resolved` regresaba la fase. P4.4 lo arregla. |

### §4.4 — `useCountdown` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-CountdownMonotonicDecrement** | Cada tick de 1000ms decrece el valor exactamente en 1 hasta llegar a 1 (entonces `onComplete` y stop). | Anti-regression de UX: countdown no salta ni se queda atascado. |
| **INV-CountdownOnCompleteExactlyOnce** | Tras `from*1000` ms, `onComplete` ha disparado **exactamente** 1 vez. Avanzar más NO lo dispara de nuevo. | Forgetting `clearInterval` dispararía `onComplete` cada segundo para siempre. |
| **INV-CountdownResetOnPropChange** | Cuando `from` cambia, el valor mostrado se resetea al nuevo `from` en el siguiente render. | Fund-flow-adjacent: en play-again el usuario espera que el countdown se reinicie por cada match. |

## §5 — Decision log

| # | Fecha | Decisión | Razón |
|---|---|---|---|
| 1 | 2026-05-06 | 9º REWRITE-mirror sobre `web/matchmaking + web/ws cliente`. | Patrón estable cross-stack confirmed P3.1→P4.3. |
| 2 | 2026-05-06 | 4 SUTs colaborativos, no monolíticos. | Mirror de P4.3 (4 SUTs) y P4.2 (3 SUTs). |
| 3 | 2026-05-06 | SUT4 = `useCountdown` (no `matchmaking-data.ts`). | `matchmaking-data` con `getTierById` + `formatElapsedTime` es trivialmente correcto; property tests serían performativos. `useCountdown` tiene invariantes reales (monotonic decrement, onComplete-exactly-once, reset-on-prop). Decisión validada por advisor. |
| 4 | 2026-05-06 | `backoffDelay` con RNG inyectable (`UnitRng = () => number`). | Permite property tests deterministas sin acoplar a `globalThis.crypto`. Default = `crypto.getRandomValues`. |
| 5 | 2026-05-06 | Pure functions retornan cola; `ws.send` se queda en el hook. | Lección P4.3 R1: side effects en pure functions = trampa. Aquí no hay setState pero la regla es la misma. |
| 6 | 2026-05-06 | `expiresAt === now` se trata como **expirado** (boundary estricto). | Alinea con `Date.now()` semantics: alcanzar el deadline = expirado. Documentado en INV-WsQueueEvictRemovesOnlyExpired. |
| 7 | 2026-05-06 | `enqueue` cuando overflow retorna **misma referencia** del queue. | Allocation savings + facilita asserts de "no cambió la cola". |
| 8 | 2026-05-06 | INV-WsBackoffBounds inclusive en upper bound (`≤`). | Producción usa `Uint32 / 2^32 < 1` exacto; el arbitrario `fc.double({maxExcluded: true})` puede emitir un `u` muy cerca de 1 que multiplica a `BASE_DELAY_MS` por floating-point rounding. La realidad es estricta; el test tolera. |
| 9 | 2026-05-06 | Property test del reducer **AÑADE** sobre los 36 example tests, no duplica. | Las 5 INV-X cubren propiedades de clase (referential equality, idempotence, total-clear, no-undefined, monotonicity). Los example tests cubren scenarios concretos. Suma, no overlap. |
| 10 | 2026-05-06 | **Bug pre-existente cazado**: `match:found` durante `resolving`/`resolved` regresaba la fase. | `INV-MonotonicMatchPhase` falló inicialmente con seed específica. Fix: añadir guard `if (state.matchPhase === 'resolving' || 'resolved') return state;` mirroring las guardias existentes para `match:pending` y `duel:resolving`. |
| 11 | 2026-05-06 | `queue:joined` desde `resolved` es **regresión legítima** (play-again path). | Usuario termina duelo, presiona play-again, el server emite `queue:joined` → fase regresa de `resolved` (5) a `searching` (1). Es UX intencional, NO bug. INV-MonotonicMatchPhase incluye este caso. |
| 12 | 2026-05-06 | `arbReachableState` se construye como reducción de actions sobre `INITIAL_GAME_STATE`, no `fc.record` arbitrario. | Generar GameStates inválidos vía `fc.record` produciría falsos positivos. Reachable states son los que el reducer realmente puede producir. |
| 13 | 2026-05-06 | Test stability: 3 reruns confirmados pre-merge. | Property tests con seeds aleatorias pueden flakear. La estabilidad se valida explícitamente como gate previo al ship. |
| 14 | 2026-05-06 | `numRuns` por property elegido por costo: 100 para puras (backoff, queue, reducer); 15-20 para hooks renderHook. | Hook tests son ~10x más caros que pure tests por el `act()`. 15-20 runs cubren el espacio de inputs sin hacer la suite lenta. |
| 15 | 2026-05-06 (R1) | **Reducer extraído** a `apps/web/src/ws/state/game-reducer.ts`. | `WebSocketProvider.tsx` excedía 400 LoC (425 → 431 con P4.4 baseline). Extracción reduce a 220 LoC + da home estable al property test. Re-export de tipos preserva imports existentes. |
| 16 | 2026-05-06 (R1) | **`duel:resolved` guard tightened** (Sonnet-F1, fund-display divergence). | El guard original aceptaba `duel:resolved` desde `searching`/`pending` (sin `activeDuelId`) — pondría `duelResult` para un duelId nunca trackeado. Fix: aceptar sólo desde `matched` o `resolving`. Mismo patrón de `match:found` arreglado en baseline. |
| 17 | 2026-05-06 (R1) | **Silent failures con structured logging** en `useWebSocket.ts` (C1, H1-H4, M1). | Empty catch en `JSON.parse`, `enqueue.accepted=false` ignorado, `bufferedAmount > 64KB` drop sin log, `ws.onerror` opaco, `prepareFlush.expired` discarded silenciosamente. Todos cazados por silent-failure-hunter R1. Fixes son logging puro — no cambian comportamiento, sólo añaden observabilidad. |
| 18 | 2026-05-06 (R1) | **`evictExpired` antes de `enqueue` en send path** (H2 — comportamiento). | Sin esta evicción, una desconexión larga (TTL expira todos) deja la cola "llena de fantasmas" — un nuevo mensaje fresco se rechaza. Fix: `evictExpired(queue, now)` antes de chequear capacidad. Ahora messages frescos siempre tienen sitio si hay expirados. |
| 19 | 2026-05-06 (R1) | **`arbServerMessage` ampliado** con `error`, `duel:force_cancelled`, `chess:game_start` (L1). | INV-MonotonicMatchPhase prometía cubrir "every action" pero el arbitrary omitía 3 de los tipos que el reducer maneja. Sin esto el property NO podía cazar regresiones en los reset paths de `error` o `duel:force_cancelled`. |
| 20 | 2026-05-06 (R1) | **INV-Idempotence — sub-property B para `duel:resolved`** (Sonnet-F2) + `fc.pre` en sub-property A (Sonnet-F3). | El test name prometía cobertura de `duel:resolved` pero el body sólo ejercitaba `match:found`. Sub-property B usa `fc.constantFrom<MatchPhase>('matched','resolving')` directamente para evitar el skip-budget blow-up de `fc.pre` sobre `arbReachableState` (`matched`/`resolving` se alcanza ~3% del tiempo). |
| 21 | 2026-05-06 (R1) | **`defaultUnitRng` strict-bound test** (Sonnet-F5). | INV-WsBackoffBounds se relajó a `≤` por floating-point del arbitrary, pero el RNG de producción (`Uint32 / 2^32`) ES estrictamente `< 1`. Test directo de 1000 iteraciones para cazar regresiones que cambien el divisor a `0xFFFFFFFF` (off-by-one que dejaría el max Uint32 producir exactamente 1.0). |
| 22 | 2026-05-06 (R1) | **R.38, R.39, R.40, R.41 example tests** añadidos. | Fixes baseline (match:found stale resolving/resolved) y R1 (duel:resolved stale searching/pending) eran cubiertos sólo por property tests. Example tests documentan el intent y aceleran debugging — un fallo R.40 apunta directo al bug en lugar de requerir leer el shrunk counter-example de fast-check. |
| 23 | 2026-05-06 (R1) | **`useCountdown` from ≥ 1 documentado en JSDoc** (Sonnet-F4). | `from = 0` no está soportado: el interval ticktea a `-1`, `-2`... y `onComplete` nunca dispara (predicado de termination `count <= 0` se hits inmediato si `from = 0`, NO al pasar). Caller responsable de upstream guard. |
| 24 | 2026-05-06 (R1) | **`numRuns` 15 → 25** en INV-CountdownResetOnPropChange. | El `fc.pre(from1 !== from2)` filtra ~10%; 25 raw runs ≈ 22-23 efectivos. Trade-off velocidad vs cobertura aceptable. |
| 25 | 2026-05-06 (R2) | **`duel:resolved` duelId guard** (Sonnet R2-1). | F1 cerró la dimensión de fase pero dejó la dimensión de duelId abierta. Reconnect-replay durante play-again podía entregar `duel:resolved` para duel anterior mientras cliente está `matched` para duel nuevo, sobrescribiendo `duelResult` con winner viejo. Mismo patrón fund-display divergence, diferente trigger path. |
| 26 | 2026-05-06 (R2) | **`chess:game_start` phase + duelId guard** (Sonnet R2-5). | Pre-existing — sin guard cualquier fase aceptaba el mensaje, polluting `pendingGameStart` con datos del duel anterior durante play-again. Ahora requiere `matched` + `activeDuelId === payload.duelId`. |
| 27 | 2026-05-06 (R2) | **Single `Date.now()` snapshot en `send`** (Sonnet R2-6). | Doble llamada permitía `now2 < now1` bajo NTP backward correction; entrada recién encolada podía expirar antes de ser flushed. Ahora monotonic. |
| 28 | 2026-05-06 (R2) | **Deterministic mock-RNG strict-bound test** (Sonnet R2-4). | El test 1000-iter empírico tenía P ≈ 0.000023% de cazar la regresión `0x100000000 → 0xFFFFFFFF` (off-by-one en divisor). Inyección directa de `0xFFFFFFFF` vía `vi.spyOn(crypto, 'getRandomValues')` lo hace deterministic. |
| 29 | 2026-05-06 (R2) | **`connectRef.current = connect` envuelto en `useEffect`** (GGA hook). | Mutación durante render — mismo patrón cazado como CRITICAL en P4.3 R2 (sobre `terminalRef`). Bajo React 19 + Next.js 16 StrictMode, doble render dispararía la asignación dos veces en dev. |
| 30 | 2026-05-06 (R2) | **No payload preview en logs WS** (GGA hook). | `event.data.slice(0, 80)` podía incluir nonce / firma SIWE parcial. Reemplazado por `payloadLength` + `actualType` — sin bytes del payload. |
| 31 | 2026-05-06 (R3) | **`wsLog(action, fields)` helper extraído**. | 9 sitios duplicaban `console.error(JSON.stringify({ action, ...fields }))`. Centralizar evita drift hacia logs no-estructurados y documenta el contrato "no payload spread, sólo discrete fields". |
| 32 | 2026-05-06 (R3) | **Re-exports pruned** en WebSocketProvider — solo `DuelResolvedPayload` y `MatchPhase` quedan. | Verificado por grep: 7 de 9 re-exports tenían 0 consumidores externos. Tests imports redirigidos a `@/ws/state/game-reducer` directo. Source of truth más claro. |
| 33 | 2026-05-06 (R3) | **`buildResolvedSourceState` helper** en property test + **`Object.freeze(INITIAL_GAME_STATE)`** + **`readonly` fields en GameState**. | DRY en sub-properties B y C de INV-Idempotence. Object.freeze mirror al patrón `ERROR_DESCRIPTIONS`. `readonly` fields cierran el contrato de inmutabilidad del reducer a nivel de tipos. |

## §6 — Traceability matrix

| INV-X | Test file | SUT file | Línea inicial |
|---|---|---|---|
| WsBackoffBounds | `apps/web/src/ws/lib/ws-backoff.property.test.ts` | `apps/web/src/ws/lib/ws-backoff.ts` | INV-WsBackoffBounds |
| WsBackoffMonotonicUpToCap | ↑ | ↑ | INV-WsBackoffMonotonicUpToCap |
| WsBackoffJitterBounded | ↑ | ↑ | INV-WsBackoffJitterBounded |
| WsQueueRespectsMaxSize | `apps/web/src/ws/lib/ws-message-queue.property.test.ts` | `apps/web/src/ws/lib/ws-message-queue.ts` | INV-WsQueueRespectsMaxSize |
| WsQueueEvictRemovesOnlyExpired | ↑ | ↑ | INV-WsQueueEvictRemovesOnlyExpired |
| WsQueueFlushPartitionsByTtl | ↑ | ↑ | INV-WsQueueFlushPartitionsByTtl |
| StaleAbsorbing | `apps/web/src/ws/__tests__/reducer.property.test.ts` | `apps/web/src/ws/state/game-reducer.ts#gameReducer` (extraído del provider per Decision §5.15) | INV-StaleAbsorbing |
| Idempotence | ↑ | ↑ | INV-Idempotence |
| ResetIsTotalClear | ↑ | ↑ | INV-ResetIsTotalClear |
| NoUndefinedFields | ↑ | ↑ | INV-NoUndefinedFields |
| MonotonicMatchPhase | ↑ | ↑ | INV-MonotonicMatchPhase |
| CountdownMonotonicDecrement | `apps/web/src/matchmaking/hooks/__tests__/useCountdown.property.test.ts` | `apps/web/src/matchmaking/hooks/useCountdown.ts` | INV-CountdownMonotonicDecrement |
| CountdownOnCompleteExactlyOnce | ↑ | ↑ | INV-CountdownOnCompleteExactlyOnce |
| CountdownResetOnPropChange | ↑ | ↑ | INV-CountdownResetOnPropChange |

## §7 — Cobertura

- **Tests existentes pre-P4.4**: 36 example tests del reducer + 5 example tests de useCountdown + 11 example tests del hook useWebSocket = 52 example tests.
- **Tests P4.4 nuevos**: 14 INV-X / 14 it() + 0 example tests modificados.
- **Total tests apps/web post-P4.4**: 431 (+14 sobre baseline 417).
- **Property test stability**: 3 reruns consecutivos sin flakes pre-merge.

## §8 — Out-of-scope (consciente)

- **Mutation testing del cliente**: diferido a P5+ — Vitest 4.1 + Stryker tienen integración pero el coste de runtime es 10-20x. Se considerará tras cerrar P5 (`web/auth + web/lobby + web/shared/lib`).
- **Integration tests del flujo WS completo**: cubierto separadamente por `useWebSocket.test.ts` (11 tests con MockWebSocket). El P4.4 grade-up cubre las **piezas puras** del flujo, no el extremo-a-extremo.
- **`useWebSocket` hook completo**: el hook se modifica para usar las libs puras, pero NO se vuelve un SUT con INV-X dedicados — su comportamiento depende de I/O (WebSocket, wagmi hooks) que no se property-testea sin un harness de integration.

## §9 — Anti-patrones detectados (para `update-skills`)

1. **Side effects en pure functions extraídas** — la trampa P4.3 R1 (error tracking dentro de setState updater, registro histórico de review) tiene un eco aquí: si extraes `WsMessageQueue.flush()` y le pasas el WebSocket, ya no es pure. Mantener el side effect en el hook es la frontera correcta.
2. **`fc.hexaString` removed en fast-check 4.7** — usar `fc.uint8Array().map(...)` para construir strings hex. Documentar en skill `property-based-testing`.
3. **`fc.double({maxExcluded: true})` no garantiza estricto** — bajo floating-point puede emitir un `u` que multiplica a exactamente el máximo. Tests con cotas estrictas deben relajarse a `≤` o usar BigInt/integer arbitraries.
4. **Property tests con `arbReachableState` > `fc.record`** — para state machines, generar estados como reducción de actions desde `INITIAL_STATE` evita falsos positivos por estados imposibles.

## §10 — Próximos pasos

- **P5** — `web/auth + web/lobby + web/shared/lib`. Última fila del TDD-ROADMAP.
- **Opcional**: cubrir `useWebSocket` con integration tests adicionales si emerge un caso real de regresión en el campo.

## §11 — Cierre

P4.4 cierra la fila P4 del TDD-ROADMAP y deja `web/matchmaking + web/ws cliente` en **A** (matchmaking-grade). 9º REWRITE-mirror consecutivo. Tercer grade-up frontend (P4.2 wallet → P4.3 duel+games → P4.4 matchmaking+ws).

**Bug genuino cazado**: `match:found` stale durante `resolving`/`resolved` regresaba la fase. Fix shipped con esta rama. INV-MonotonicMatchPhase es el regression guard.
