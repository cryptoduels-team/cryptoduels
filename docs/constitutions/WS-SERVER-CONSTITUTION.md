# WebSocket Server — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05 · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del subsistema de **transporte y entrega WebSocket**
> **Currency**: verified against codebase 2026-09-16. ✅ All 3 SUTs exist: sessions.ts (148 LoC), delivery-manager.ts (165 LoC), heartbeat.ts (69 LoC). Key constants verified: HEARTBEAT_INTERVAL=30s, DEFAULT_ACK_TIMEOUT_MS=5000, DEFAULT_MAX_RETRIES=3, CLOSE_CODES.SESSION_REPLACED=4002, SERVER_SHUTDOWN=4009, BACKPRESSURE_THRESHOLD=64KB. All property test files exist with correct INV-X. Fixed: auth timeout 45s → 10s, line counts updated, backpressure game-specific override noted. del worker. Tres SUT colaborativos: `apps/worker/src/ws/sessions.ts` (90 LoC, `SessionManager`), `apps/worker/src/ws/delivery-manager.ts` (165 LoC, `DeliveryManager`) y `apps/worker/src/ws/heartbeat.ts` (57 LoC, `Heartbeat`). El cuarto archivo, `server.ts`, es el integrador (auth/upgrade/lifecycle handlers); su contrato se cubre via tests integrados en `server-session.test.ts` / `server-disconnect.test.ts` / `server-mutation-coverage.test.ts`.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro de la capa de transporte WS debe respetar.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

El subsistema ws-server es la **frontera de transporte** entre el cliente browser y el dominio del worker. Es el único punto donde:

- Los **mensajes** del worker (eventos de matchmaking, resoluciones de duelo, balance updates) llegan al cliente correcto y vivo.
- Los **clientes desconectados** (FIN limpio o zombie black-hole) son detectados y purgados antes de que su estado lingere y bloquee reconexiones del mismo wallet.
- Una **segunda conexión** del mismo wallet desplaza a la primera con close `4002 SESSION_REPLACED`, no coexisten.
- Los **mensajes críticos** (`match:found`, `duel:resolved`, `duel:cancelled`) son **at-least-once** vía retry con ACK; el cliente garantiza exactly-once por `correlationId`.

Tres responsabilidades complementarias, **una constitución** (porque las invariantes se cruzan entre las tres clases):

- **`SessionManager`** — `Map<address, AuthenticatedWebSocket>`. 1 sesión por address; replace cierra la previa con 4002. `notifyPlayer` respeta backpressure (>64KB → skip). `closeAll` drena el map en shutdown.
- **`DeliveryManager`** — Track de mensajes críticos pendientes de ACK. Idempotente por `correlationId`. Retry hasta `maxRetries` (default 3) con `ackTimeoutMs` (default 5s). Distingue offline (delete pending) vs backpressure (reschedule contando attempt).
- **`Heartbeat`** — `setInterval` cada 30s. En cada tick: dead → `terminate()` + `sessions.remove()`; alive → `ping()` + `isAlive:=false`. `unref()` para no bloquear shutdown.

> *La capa de transporte es disciplina sobre la consistencia entre la realidad del socket (estado del kernel TCP) y nuestro Map de sesiones. El navegador puede cerrar limpiamente, puede entrar en black-hole por NAT, puede reconectar con misma wallet, puede saturar su buffer de salida. Para cada caso hay una invariante.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **INV-SessionUniqueness — ≤1 OPEN session por address** | Para toda secuencia de `register(addr_i, ws_i)`, post-llamada: cada address resuelve a su última `ws` registrada; cada socket replazado y previamente OPEN recibió `close(SESSION_REPLACED, 'New session opened')`; `onlineCount === |unique addresses|` | Dos clientes del mismo wallet coexistirían: `notifyPlayer` carrearía sobre el último, pero `cancelQueueTimeout`/`removePlayer` en `server.ts:156-188` (cleanup en `'close'`) afectaría a la sesión activa al cerrar la stale. UI corrupta + queue racing |
| 2 | **INV-NotifyBackpressureSafety — send sólo si OPEN y buffer ≤ 64KB** | Para todo `notifyPlayer(addr, payload)`: returns `true` y llama `ws.send(JSON.stringify(payload))` ssi `ws.readyState === OPEN` AND `ws.bufferedAmount <= 64KB`. En cualquier otro caso (CLOSED, CLOSING, OPEN+over-threshold), returns `false` y `ws.send` no es invocado | Sin guard de backpressure: crecimiento ilimitado del buffer kernel-side bajo cliente lento → OOM del worker. Sin guard de readyState: `send` sobre socket cerrado lanza, propaga al caller (matchmaking, duel resolution) y deja estado inconsistente |
| 3 | **INV-DeliveryAckCancelsRetry — ack cancela timer + 0 retries posteriores** | Para todo correlationId C registrado vía `trackCritical`: `acknowledge(C)` retorna `true`, hace `clearTimeout` de su timer, hace `pending.delete(C)`. Cualquier avance posterior de timers (incluso ackTimeoutMs * N) NO produce un nuevo `notifyPlayer` para C | Sin cancel: el cliente ack el mensaje pero el server retransmite igual hasta exhaustión. Doble entrega de `match:found` → UI muestra duelos fantasma; doble `duel:resolved` → balance update se procesa dos veces en cliente |
| 4 | **INV-DeliveryRetryBound — attempts ≤ maxRetries; exhaustión purga + log** | Para cliente que NUNCA acked y que sigue online: total de `notifyPlayer` calls (initial + retries) está bounded por `maxRetries`. Tras `maxRetries` ticks de `ackTimeoutMs`: `pendingCount === 0` y se logueó `'delivery:exhausted'` exactamente una vez | Sin bound: cliente wedged (browser tab paused, browser zombie) recibe retries eternos → memory leak de `pending` Map + log spam. La cota es la única protección contra el caso "cliente vivo a TCP-level pero no procesa mensajes" |
| 5 | **INV-DeliveryIdempotentTrack — N tracks de mismo C → 1 send + 1 pending** | Para todo correlationId C, N llamadas `trackCritical(addr, msg{correlationId: C})` (N≥1) producen exactamente 1 `notifyPlayer` y 1 entrada en `pending`. La 2da..N-ésima son short-circuited por `pending.has(C)` early-return | Sin idempotencia: la saga (P1.4 retry path) o `tryRedeliver` re-emite el mismo `match:found` bajo retry pressure → cliente recibe N copias antes del ack → UI muestra N duelos fantasma o procesa N veces el balance update |
| 6 | **INV-HeartbeatTermination — dead → terminate+remove; alive → ping+isAlive:=false** | Cada tick (`HEARTBEAT_INTERVAL_MS=30s`): para cada `ws` en `sessions.values()`, si `ws.isAlive === false` entonces `ws.terminate()` + `sessions.remove(ws.address)` + ws NO recibe `ping`; si `ws.isAlive === true` entonces `ws.ping()` + `ws.isAlive := false` + ws NO recibe `terminate`. Mutuamente exclusivos | Sin esto: zombies (sin FIN, sin RST, ruta black-hole) lingerían eternamente → wallet bloqueado para reconectar (el SessionManager guard `currentSession === ws` impediría cleanup en server.ts:156-158); o pingear dead sockets propagaría errores → spam de logs |
| 7 | **INV-CloseAllDrains — closeAll cierra todo OPEN + onlineCount = 0** | Para todo `closeAll(code, reason)`: cada socket previamente OPEN recibió `close(code, reason)` exactamente una vez; sockets CLOSED/CLOSING NO fueron tocados; `sessions.size === 0` post-llamada | Sin esto: graceful shutdown (drainingSeconds=30) dejaría sockets vivos → process.exit() bloqueado por handles → SIGKILL del orchestrator → pérdida de buffer in-flight + reconexiones fallidas masivas (cliente recibe close 1006 abnormal en lugar de 4009 SERVER_SHUTDOWN) |

## 2. Flujo conceptual en 4 fases

```
[1] CONNECT             upgrade origin+IP gate  →  WsServer.setupConnectionHandler
                        ├─ ws.authenticated = false
                        ├─ ws.isAlive = true
                        ├─ authTimeout = setTimeout(10s → close(AUTH_FAILED))
                        └─ send {type:'nonce', nonce: nonceManager.generate()}

[2] AUTH                handleAuthMessage (SIWE)  →  ws.authenticated = true
                        SessionManager.register(address, ws)
                        ├─ if existing OPEN: existing.close(SESSION_REPLACED)
                        └─ sessions.set(address, ws)                       — INV-SessionUniqueness

[3] OPERATE             [3a] Outbound: notifyPlayer(addr, payload)
                              └─ guard readyState OPEN + buffered ≤ 64KB    — INV-NotifyBackpressureSafety
                              └─ ws.send(JSON.stringify(payload))

                        [3b] Critical outbound: DeliveryManager.trackCritical
                              ├─ pending.has(correlationId) ? early-return  — INV-DeliveryIdempotentTrack
                              ├─ sessions.notifyPlayer (immediate send)
                              └─ setTimeout(retry, ackTimeoutMs).unref()

                        [3c] Inbound ack: DeliveryManager.acknowledge(C)
                              ├─ clearTimeout + pending.delete              — INV-DeliveryAckCancelsRetry
                              └─ return true

                        [3d] Heartbeat tick (every 30s):
                              ├─ for ws in sessions.values():
                              ├─   if !isAlive: terminate + remove          — INV-HeartbeatTermination
                              └─   else: ping + isAlive:=false

                        [3e] Retry tick: DeliveryManager.retry(C)
                              ├─ attempts >= maxRetries? log + delete       — INV-DeliveryRetryBound
                              ├─ attempts++; sent = notifyPlayer
                              └─ if !sent && session exists: backpressure-reschedule

[4] DRAIN               server.close() + sessions.closeAll(SERVER_SHUTDOWN)  — INV-CloseAllDrains
                        └─ heartbeat.stop()  (timer.unref already lets exit)
                        └─ deliveryManager.clear() (cancel all pending timers)
```

**La frontera entre [3a] y [3b] es la diferencia entre at-most-once optimista y at-least-once garantizado.** `notifyPlayer` es fire-and-forget; `trackCritical` es ack-tracked. Mensajes que mueven dinero (match:found, duel:resolved, balance:updated) USAN [3b]; pings de progreso (duel:resolving) usan [3a].

### Diagrama de capas

```mermaid
flowchart TB
    Connect[upgrade: origin+IP gate] --> ConnHandler[setupConnectionHandler]
    ConnHandler --> Auth{handleAuthMessage<br/>SIWE verify}
    Auth -->|fail| AuthFail[close AUTH_FAILED]
    Auth -->|ok| Register[SessionManager.register]
    Register --> Existing{existing OPEN?}
    Existing -->|yes| Replace[existing.close SESSION_REPLACED]
    Existing -->|no| Set[sessions.set addr,ws]
    Replace --> Set
    Set --> Operate[OPERATE phase]
    Operate --> Notify[notifyPlayer]
    Operate --> Track[trackCritical]
    Operate --> Heartbeat[Heartbeat tick every 30s]
    Notify --> Guard{readyState OPEN<br/>AND buffer<=64KB?}
    Guard -->|yes| Send[ws.send JSON]
    Guard -->|no| SkipFalse[return false]
    Track --> Idem{pending has C?}
    Idem -->|yes| EarlyReturn[idempotent early-return]
    Idem -->|no| Send2[notifyPlayer + pending.set]
    Heartbeat --> Iter[for ws in sessions.values]
    Iter --> Alive{ws.isAlive?}
    Alive -->|false| Term[terminate + remove]
    Alive -->|true| Ping[ping + isAlive:=false]
    Operate --> Drain[shutdown: closeAll + heartbeat.stop + dm.clear]
```

**Lectura rápida**: arriba = ingreso y registro de sesión. Centro-superior = entrega outbound con dos modalidades (fire-and-forget vs ack-tracked). Centro-inferior = guardia de zombies. Abajo = drenado.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| SessionUniqueness (#1) | `register` chequea `existing.readyState === OPEN` antes de `close(SESSION_REPLACED)` | `server.ts:156-158` — cleanup en `'close'` event sólo limpia si `currentSession === ws` (evita que la cerrada con 4002 pise el cleanup de la nueva) | Property test: `fc.array` de operaciones register sobre pool de addresses verifica unicidad post-batch |
| NotifyBackpressureSafety (#2) | `if (ws.readyState !== OPEN) return false` antes de leer `bufferedAmount` | `if (bufferedAmount > BACKPRESSURE_THRESHOLD) { logger.warn('ws:backpressure'); return false }` con threshold en constante nombrada | Property test con 3-rama oneof (CLOSED, CLOSING, OPEN+over-threshold) verifica branch coverage; positive path con `fc.integer({min:0, max:64KB})` cubre todo el dominio válido |
| DeliveryAckCancelsRetry (#3) | `clearTimeout(delivery.timer)` antes de `pending.delete` (orden: cancel timer ANTES de invalidar la entry) | `pending.delete` short-circuita futuras retries vía `if (!delivery) return` al inicio de `retry(C)` | Property test: ack + advance timers `ackTimeoutMs * N` (N=1..10) verifica `notifyPlayer.callCount === 1` post-ack |
| DeliveryRetryBound (#4) | `if (attempts >= maxRetries) { delete + log; return }` ANTES del increment | `attempts++` se hace ANTES del re-send; el next-tick check usa el incrementado | Property test: arbitrary `maxRetries ∈ [1,5]` y `ackTimeoutMs ∈ [100,2000]` ms; advance `maxRetries * ackTimeoutMs` y verifica `pendingCount=0` + `delivery:exhausted` log único |
| DeliveryIdempotentTrack (#5) | `if (this.pending.has(correlationId)) return;` PRIMERA línea de `trackCritical` (antes de cualquier side-effect) | El send + pending.set son atómicos (sincrónicos sin awaits intermedios) — no hay ventana de race entre check y set | Property test: arbitrary N ∈ [2,6] tracks consecutivos del mismo correlationId verifica `notifyPlayer.callCount === 1` y `pendingCount === 1` |
| HeartbeatTermination (#6) | Branch `if (!ws.isAlive) { terminate; remove; continue }` con `continue` explícito (evita doble side-effect) | El else-branch hace `ws.isAlive = false` ANTES del ping (post-condición para el próximo tick) | Property test con arbitrary force-mixed (`fc.tuple(fc.array(constant(true)), fc.array(constant(false))).map(...)`) garantiza ≥1 alive AND ≥1 dead por iteración: dead → terminate+remove+no-ping, alive → ping+isAlive=false+no-terminate |
| CloseAllDrains (#7) | `for-of` itera entries; cada socket `if (readyState === OPEN) close(code, reason)` | `sessions.clear()` después del loop garantiza Map vacío incluso si algún `close()` fallara silenciosamente | Property test: arbitrary 3-way oneof OPEN/CLOSED/CLOSING verifica `close` exactamente una vez por OPEN socket con (code, reason); CLOSED y CLOSING NO tocados; `onlineCount === 0` post-call |

> *Si una capa cae por bug, la siguiente atrapa. La frontera de transporte WS es la diferencia entre "el dominio computó el resultado" y "el cliente lo recibió". Cualquier crack aquí compromete UX y estado del cliente.*

## 4. Diferencia con un orquestador ad-hoc (alma del módulo)

Lo que un orquestador ad-hoc (handlers inline, sin SessionManager+DeliveryManager+Heartbeat) hace y el ws-server **NO** hace:

| WS ad-hoc | WsServer domain |
|---|---|
| `Map<address, ws>` ad-hoc; reconexiones del mismo wallet coexisten | `SessionManager.register` cierra la previa con `SESSION_REPLACED` antes de set |
| `ws.send(JSON.stringify(...))` sin guard de readyState ni bufferedAmount | `notifyPlayer` con dos guards: OPEN+ ≤ 64KB; sino `return false` + warn log |
| Mensajes críticos como fire-and-forget; cliente nunca acked | `DeliveryManager.trackCritical` con retry hasta `maxRetries` + log de exhausted |
| Track de pendientes sin idempotencia: re-track del mismo correlationId duplica sends | `pending.has(correlationId) ? return` first-line — N tracks → 1 send |
| `setInterval` de heartbeat sin `unref()` → bloquea exit | `setInterval(...).unref()` permite graceful exit |
| Heartbeat que pinga TODO sin distinguir alive/dead → spam y errores en sockets dead | Branch `if (!isAlive) terminate+remove; else ping+isAlive:=false` mutuamente exclusivos por socket por tick |
| Backpressure undetected: send eterno hasta OOM | `bufferedAmount > BACKPRESSURE_THRESHOLD` → skip + warn |
| Offline vs backpressure conflated en retry — ambos eternizan o ambos abortan | DeliveryManager distingue: session exists → reschedule; offline → delete pending |
| Shutdown sin drain → 1006 abnormal en lugar de 4009 SERVER_SHUTDOWN | `closeAll(SERVER_SHUTDOWN, ...)` itera y cierra; cliente se reconecta con backoff explícito |

> *Si algún feature roza la columna izquierda, se rechaza. La capa WS es disciplina sobre el contrato cliente↔worker — no flexibilidad de implementación.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test property-based** que cubre el espacio (addresses arbitrarios, `readyState ∈ {OPEN, CLOSED, CLOSING}`, `bufferedAmount` cubierto en ambas ramas, mix de aliveFlags, N tracks idempotentes)
- `BACKPRESSURE_THRESHOLD = 64 * 1024` constante nombrada con motivación inline
- `HEARTBEAT_INTERVAL_MS = 30_000` constante con `unref()` documentado
- `pending.has(correlationId) ? return` como primera línea de `trackCritical` (idempotencia obvia)
- `clearTimeout` antes de `pending.delete` en `acknowledge` (orden importa: cancel ANTES de invalidar)
- `if (currentSession === ws)` guard en `server.ts:156-158` para evitar que el SESSION_REPLACED pise el cleanup del nuevo

**Rechazan sin pestañear:**
- `ws.send` sin guard de `readyState !== OPEN` — propaga excepción que crashea handler
- Backpressure undetected — OOM bajo cliente lento
- Heartbeat que pinga sockets dead — log spam + errores propagados al timer callback
- DeliveryManager sin retry o sin maxRetries — pérdida silenciosa O loop eterno
- Shutdown sin closeAll — clientes ven 1006 abnormal en lugar de 4009 SERVER_SHUTDOWN
- Tests que sólo cubren happy path. **El ws-server vive y muere en backpressure, zombie detection, y reconnect race**
- Cualquier approach que silencie errores de send sin loguear ni delete pending

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si el mismo wallet abre 2 conexiones simultáneas (ej. dos pestañas)?
2. ¿Qué pasa si `ws.send` sobre un socket CLOSING lanza?
3. ¿Qué pasa si el cliente para de procesar mensajes (browser tab paused) y `bufferedAmount` crece > 64KB?
4. ¿Qué pasa si el cliente ack-ea un correlationId que ya expiró por timeout?
5. ¿Qué pasa si `trackCritical` se llama 5 veces seguidas con mismo correlationId (saga retry)?
6. ¿Qué pasa si un socket entra en black-hole (NAT timeout sin FIN ni RST)?
7. ¿Qué pasa si un cliente se desconecta mientras hay 3 mensajes pendientes de ack?
8. ¿Qué pasa si `closeAll` se llama sobre un Map mixto OPEN/CLOSED?
9. ¿Qué pasa si maxRetries=1 (caso edge: sólo el send inicial, primer timeout es exhaust)?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del dominio ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `sessions.property.test.ts` (3 INV-X / 4 it()), `delivery-manager.property.test.ts` (3 INV-X / 3 it()), `heartbeat.property.test.ts` (1 INV-X / 1 it()) | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `sessions.test.ts` (8 tests SS.1-SS.8), `delivery-manager.test.ts` (15 tests DM.* + H6.* + H7.* + L4.*), `heartbeat.test.ts` (4 tests), `server-session.test.ts`, `server-disconnect.test.ts`, `server-mutation-coverage.test.ts` | Casos canónicos con nombres + boundary cases explícitos |
| **Defensa en código** | Constantes nombradas (`BACKPRESSURE_THRESHOLD`, `HEARTBEAT_INTERVAL_MS`, `DEFAULT_ACK_TIMEOUT_MS=5000`, `DEFAULT_MAX_RETRIES=3`), `unref()` en timers, `if (pending.has(C)) return` first-line, `if (currentSession === ws)` guard en server.ts | §3, una capa por sección |

**Regla de oro**: cualquier change futuro de `sessions.ts`, `delivery-manager.ts`, `heartbeat.ts` o el handler de `'connection'` en `server.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/ws-server-grade-up-p3-3` (esta sesión)
- Constitución hermana: `docs/constitutions/WS-SAGA-CONSTITUTION.md` — saga consumidora de DeliveryManager (envía match:found, duel:resolved tracked)
- Constitución hermana: `docs/constitutions/LISTENER-CONSTITUTION.md` — fuente upstream de eventos que la saga procesa
- Constitución hermana: `docs/constitutions/PROCESSOR-CONSTITUTION.md` — routing de eventos a DeliveryManager
- Skill: `.pi/skills/ws-protocol/SKILL.md` — patrones de heartbeat, backpressure, RFC 6455
- Skill: `.pi/skills/resilience-patterns/SKILL.md` — drainingSeconds, graceful shutdown
- Skill: `.pi/skills/idempotency-patterns/SKILL.md` — correlationId-based dedup
- Skill: `.pi/skills/test-driven-development/SKILL.md` — property-based testing fundamentals
- `docs/ARCHITECTURE.md` — relación processor → saga → DeliveryManager → cliente
- RFC 6455 §5.5.2 — protocol-level Ping/Pong (browsers respond automatically)

## 9. Layers del TDD

La constitución se traduce a tests en **cuatro capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Property-based** | `sessions.property.test.ts` (4 it() / 3 INV-X), `delivery-manager.property.test.ts` (3 it() / 3 INV-X), `heartbeat.property.test.ts` (1 it() / 1 INV-X) | observable post-llamada a la API pública | Las 7 INV-X de §1, con `fast-check` 4.7 numRuns 20-25 |
| **Adversariales narrativos** | `sessions.test.ts`, `delivery-manager.test.ts`, `heartbeat.test.ts`, `server-session.test.ts`, `server-disconnect.test.ts` | escenario nombrado | Casos canónicos del happy path + samples de backpressure, offline, mid-retry-ack, multi-message tracking |
| **Mutation coverage** | `server-mutation-coverage.test.ts` | mutation kill | Aseguran que el suite mate Stryker mutations específicas (existente desde antes de P3.3) |
| **Saga integration** | `saga/create-duel-saga.test.ts`, `saga/saga-circuit-breaker.test.ts` | integración cross-componente | DeliveryManager + saga retry path + circuit breaker (cubre Q5: track repetido bajo retry pressure) |

## 10. Properties FUERA DE SCOPE en este dominio (rechazos conscientes)

El ws-server **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del dominio — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope | Dónde sí se testea |
|---|---|---|---|
| 1 | SIWE signature verification | Auth layer separada (`apps/worker/src/auth/siwe.ts`, P2.1) | `siwe.property.test.ts` (4 INV-X) |
| 2 | Origin/IP rate-limit en upgrade | Capa de gateway (server.ts:48-72), security-hardening, no transport core | `server-mutation-coverage.test.ts` + `rate-limiter.test.ts` |
| 3 | Schema validation de mensajes inbound | Capa de schemas (P2.3) | `schemas.property.test.ts` (5 INV-X) |
| 4 | Saga compensación si fallo on-chain post-match:found | Capa saga (P1.4) | `create-duel-saga.property.test.ts` (4 INV-X: Atomicity, Compensation, NoCrash, NotifyOrdering) + `create-duel-saga.resilience.property.test.ts` (3 INV-X: CircuitFastFail, CompensationCB, RetryEscalation) — 7 INV-X total |
| 5 | Order de delivery de N mensajes a un cliente | El SUT no garantiza orden FIFO inter-correlationId; el cliente debe ordenar por su propia lógica si lo necesita | Diseño aceptado: cada mensaje crítico es independiente (correlationId distinto) |
| 6 | Persistencia de pending acks across worker restart | Pending `Map` es in-memory; restart pierde tracks. Compensación delegada a saga.recover() | Diseño aceptado: trade-off latencia vs durabilidad. La saga reescribe el flow tras recovery |
| 7 | Replay de mensajes críticos al reconnectar mismo wallet | El nuevo socket NO recibe automáticamente los pendings del anterior; SESSION_REPLACED cierra al previo y los timers expiran. Cliente debe re-suscribirse vía REST | Cubierto en design por arquitectura: WS optimista, REST canónico para estado al reconnect |
Auth timeout (10s) cubre el caso; `setupConnectionHandler` añade `pong` listener desde el primer momento | `server-session.test.ts` cubre auth timeout |
| 9 | DDoS por flooding de mensajes válidos | Capa de rate-limiter (`rate-limiter.ts`) — INV diferente | `rate-limiter.test.ts` |

> *Estos nueve rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test de ws-server para SIWE verification está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-SessionUniqueness | `sessions.property.test.ts::INV-SessionUniqueness` (1 it() con arbitrary register sequences sobre pool de 1-5 addresses, hasta 12 ops) + `sessions.test.ts::SS.2` |
| 2 | INV-NotifyBackpressureSafety | `sessions.property.test.ts::INV-NotifyBackpressureSafety — OPEN + buffer<=64KB → send + true` AND `sessions.property.test.ts::INV-NotifyBackpressureSafety — !OPEN OR buffer>64KB → no send + false` (split branch coverage) + `sessions.test.ts::SS.4`, `SS.5` |
| 3 | INV-DeliveryAckCancelsRetry | `delivery-manager.property.test.ts::INV-DeliveryAckCancelsRetry` (1 it() con post-ack tick advance arbitrario) + `delivery-manager.test.ts::DM.3`, `H7.1` |
| 4 | INV-DeliveryRetryBound | `delivery-manager.property.test.ts::INV-DeliveryRetryBound` (1 it() con arbitrary maxRetries ∈ [1,5] y ackTimeoutMs ∈ [100,2000]) + `delivery-manager.test.ts::DM.7`, `H7.3` |
| 5 | INV-DeliveryIdempotentTrack | `delivery-manager.property.test.ts::INV-DeliveryIdempotentTrack` (1 it() con N ∈ [2,6] duplicate tracks) + `delivery-manager.test.ts::DM.2` |
| 6 | INV-HeartbeatTermination | `heartbeat.property.test.ts::INV-HeartbeatTermination` (1 it() con arbitrary force-mixed `fc.tuple(fc.array(constant(true)), fc.array(constant(false))).map(...)` — garantiza ≥1 alive AND ≥1 dead por iteración para forzar branch coverage de ambas ramas) + `heartbeat.test.ts` (4 tests) + `sessions.test.ts::SS.8` |
| 7 | INV-CloseAllDrains | `sessions.property.test.ts::INV-CloseAllDrains` (1 it() con arbitrary 3-way oneof OPEN/CLOSED/CLOSING + arbitrary close code) + `sessions.test.ts::SS.7` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | 2 conexiones del mismo wallet | `sessions.property.test.ts::INV-SessionUniqueness` + `sessions.test.ts::SS.2` |
| 2 | `ws.send` sobre CLOSING lanza | `sessions.property.test.ts::INV-NotifyBackpressureSafety — !OPEN` (CLOSING branch incluido en oneof) + `sessions.test.ts::SS.4` |
| 3 | bufferedAmount > 64KB (browser tab paused) | `sessions.property.test.ts::INV-NotifyBackpressureSafety — !OPEN OR buffer>64KB → no send + false` (over-threshold branch) + `sessions.test.ts::SS.5` |
| 4 | ack de correlationId expirado | `delivery-manager.test.ts::H7.2` (ACK unknown returns false) + cubierto por DeliveryManager.acknowledge return false |
| 5 | trackCritical 5x del mismo correlationId | `delivery-manager.property.test.ts::INV-DeliveryIdempotentTrack` (N ∈ [2,6]) + `delivery-manager.test.ts::DM.2` |
| 6 | Socket black-hole (NAT timeout) | `heartbeat.property.test.ts::INV-HeartbeatTermination` (dead branch) + `heartbeat.test.ts` |
| 7 | Disconnect mid-flight con 3 acks pendientes | `delivery-manager.test.ts::H6.2` (offline deletes pending) + `delivery-manager.test.ts::DM.6` |
| 8 | closeAll sobre Map mixto OPEN/CLOSED/CLOSING | `sessions.property.test.ts::INV-CloseAllDrains` (arbitrary 3-way oneof) + `sessions.test.ts::SS.7` |
| 9 | maxRetries=1 (edge case) | `delivery-manager.property.test.ts::INV-DeliveryRetryBound` cubre (arbitrary `min:1`) — counterexample histórico durante develop fue `[" ",1,100]`, ver §12 |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION-#NNN — <one-line description>', () => {
  // Inputs from the shrunk counterexample:
  const correlationId = ' ';
  const maxRetries = 1;
  // Same assertion that originally failed
  expect(exhaustedCalls).toHaveLength(1);
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso histórico documentado durante development P3.3 — leak de mock de logger.error entre property runs**: counterexample `[" ", 1, 100]` (correlationId=` `, maxRetries=1, ackTimeoutMs=100). Con `vi.clearAllMocks()` sólo en `beforeEach`, las llamadas a `logger.error('delivery:exhausted', ...)` se acumulaban entre numRuns y entre shrink iterations de un mismo `it()`. La filtración inicial por correlationId NO bastó porque fast-check shrink converge al mismo valor ' ' iterativamente. **Fix**: `(logger.error as ReturnType<typeof vi.fn>).mockClear()` PRIMERA línea del property body, antes de instanciar SUT. Lección: spies de módulo-level VAR son estado global; reset explícito por cada iteración del property body o filtrado contextual.

**Caso vacío en P3.3**: el grade-up no introduce código nuevo en los SUT — los tres archivos (`sessions.ts` 90 LoC, `delivery-manager.ts` 165 LoC, `heartbeat.ts` 57 LoC) ya cumplían las 7 propiedades antes del property test. Esto es esperado en un grade-up de un módulo que ya pasó por iteraciones manuales (existing example-based tests) — los property tests actúan como pin futuro contra mutaciones.

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del dominio no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **3 SUTs en una sola constitución, no 3 docs separados** | Doc por clase (sessions/delivery/heartbeat) | Las invariantes se cruzan: heartbeat usa sessions.values()+remove; delivery usa sessions.notifyPlayer+get; server.ts usa los 3. Una sola fuente de verdad evita drift |
| **Property tests divididos por archivo (3 files), una sola constitución** | Un sólo property file de 600 LoC | Cap 400 LoC del proyecto (AGENTS.md). Splitting por SUT preserva cohesión semántica del archivo |
| **Backpressure threshold 64KB constante con motivación** | Inline `64 * 1024` | Documentar es no-overhead. Si TCP buffer crece (ej. WebSockets sobre HTTP/3), un cambio en una línea |
| **Heartbeat `setInterval` con `unref()`** | `setTimeout` recursivo | `setInterval` está OK aquí (a diferencia del listener) porque `tick()` es síncrono — no hay riesgo de overlap. `unref()` cubre el shutdown |
| **DeliveryManager backpressure-vs-offline distinguidos** | Tratar ambos como "delete pending" | Backpressure es transitorio (cliente alcanza al worker) — reschedule. Offline es permanent en este socket — delete. Conflated abortaría sends transitorios o eternizar offline. H6.1, H6.2, H6.3 cubren el split |
| **`pending.has(C) ? return` first-line de trackCritical** | Check inside try o post-send | Idempotencia debe ser visible primer paso. Inside-try añadiría un side-effect parcial bajo race |
| **`clearTimeout` ANTES de `pending.delete` en acknowledge** | `pending.delete` antes de clearTimeout | Si se invierten, hay ventana microscópica donde el timer callback ejecuta + `pending.get(C)` retorna undefined + retry early-returnea. Funciona PERO el orden actual es más legible |
| **`maxRetries` cuenta initial send** | maxRetries cuenta sólo retries (initial es +1 separado) | Documentación más simple: total sends ≤ maxRetries. Cliente sabe "después de 3 envíos sin ack, daño" — no "1+3=4 envíos" |
| **SESSION_REPLACED como close code custom 4002** | Generic close 1001 (Going Away) | RFC 6455 reserva 4000-4999 para apps. Cliente puede distinguir "yo me reemplacé" (silent reconnect en otra tab) vs "server me echa" (1011/4001/4009) |
| **`if (currentSession === ws)` guard en server.ts:156-158** | Cleanup eager en `'close'` | Reconnect race: si cleanup eager corre tras SESSION_REPLACED close, pisa la queue/duel state del NUEVO socket. Guard protege la transición |
| **7 INV-X (no 8 ni 6)** | Más invariantes granulares | 7 cubre los 3 SUTs sin redundancia. SIWE, schema validation, rate-limit, saga compensation están en otras constituciones (§10) |

**Cuándo revisitar**: si CryptoDuels añade WebTransport (HTTP/3-based) o SSE como alternativa a WebSocket, revisar §3 (capas de defensa) por si los thresholds aplican distinto. Si pendings se persisten (ej. Redis), revisar INV-DeliveryRetryBound (la cota de memoria deja de aplicar) y añadir TTL invariante. Si scaling horizontal del worker, SessionManager debe pasar a Redis pub/sub para coordinar SESSION_REPLACED entre instancias.

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **WS / WebSocket** | Protocolo full-duplex sobre TCP (RFC 6455). Aquí: librería `ws` 8.x sobre Node.js |
| **SIWE** | Sign-In With Ethereum (EIP-4361). Auth handshake que prueba ownership del wallet |
| **SessionManager** | `Map<address, AuthenticatedWebSocket>` con register/remove/notifyPlayer. Una sesión por address |
| **AuthenticatedWebSocket** | `WebSocket` extendido con `address`, `authenticated`, `isAlive`, `connectedAt`, `authTimeout` |
| **DeliveryManager** | Track de mensajes críticos pendientes de ACK. Idempotente por correlationId. Retry con backoff fijo |
| **correlationId** | UUID-like string en mensajes críticos. Cliente lo devuelve en `ack` para confirmar receipt; servidor lo usa para dedup |
| **At-least-once delivery** | Garantía que cada mensaje crítico se entrega ≥ 1 vez. DeliveryManager provee at-least-once; cliente garantiza exactly-once vía dedup por correlationId |
| **Backpressure** | Estado donde `bufferedAmount` del socket excede umbral (64KB). Cliente lento o pausado |
| **Heartbeat** | Mecanismo de detección de zombies. `setInterval` cada 30s pingea alive sockets y termina dead |
| **Zombie connection** | Socket que el kernel TCP cree OPEN pero el peer no responde (NAT timeout sin FIN/RST). Detectable sólo por heartbeat |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. INV-SessionUniqueness para toda secuencia de register) |
| **Shrinking (fast-check)** | Cuando un property test falla, fast-check reduce el counterexample al mínimo input que reproduce el fallo |
| **Mock leak** | Bug en property tests donde spies de módulo-level acumulan calls entre property runs / shrink iterations. Fix: `mockClear` per-body |
| **SESSION_REPLACED (4002)** | Custom close code: una nueva conexión con mismo address desplazó a la previa |
| **SERVER_SHUTDOWN (4009)** | Custom close code: graceful shutdown en progreso. Cliente debe reconectar con backoff |
| **drainingSeconds** | Ventana de tiempo (default 30s) que el server espera sin aceptar conexiones nuevas pero sirviendo las activas antes de SIGTERM |
