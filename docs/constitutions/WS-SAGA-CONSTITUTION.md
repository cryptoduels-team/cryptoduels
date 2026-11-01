# createDuelSaga — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05 · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del orquestador del lifecycle
> **Currency**: verified against codebase 2026-09-16. ✅ All SUTs exist, circuit breaker config (threshold:3, cooldownMs:30000) verified, compensation pipeline verified, property test files verified, 7 invariants present. Fixed: SAGA_TIMEOUT_MS value (45s → 120s configurable), timeout mechanism (Promise.race → withAbortTimeout/AbortController). All structural claims checked. `match → createDuel → compensación`.
> ⚠️ **Alcance (2026-11-01)**: esta constitución cubre el camino del **operador**. El camino por intents (`createDuelIntent` → `joinDuel`) crea el duelo **en cadena sin pasar por esta saga**, así que no está cubierto aquí ni reclama estarlo.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

`createDuelSaga` (en `apps/worker/src/ws/saga/create-duel-saga.ts`) es el **orquestador transaccional** del paso de matchmaking a duelo on-chain. Su única responsabilidad es: recibido un `MatchResult`, notificar a los jugadores, lanzar la tx `createDuel` con timeout y circuit breaker, y — si algo falla — restaurar el estado pre-match con compensación completa.

**NO firma** transacciones (eso lo hace `duelCreator` que delega en `NonceQueue`). **NO implementa** matchmaking (eso lo hace `MatchmakingQueue`). **NO maneja** el ciclo de vida post-broadcast — VRF callback, payout, reorg detection (eso pertenece al `EventProcessor`). **NO conoce** balances ni juegos. Es un coordinador que garantiza atomicidad de un paso compuesto.

> *"Saga con compensación" es la imagen mental correcta. Si `createDuel` falla a la mitad — la red rechaza, el operator no responde, el circuit breaker se abre — los dos jugadores quedan colgados: marcados `inDuel`, fuera de cola, sin tx confirmada. La saga existe exactamente para que ese estado intermedio inválido NUNCA persista. Cualquier camino de fallo termina con los jugadores en estado pre-match: clear de `inDuel`, re-encolados, notificados, y con el bot scheduler reanudado para volverlos a emparejar.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **INV-Atomicity — Atomicidad de estado** | Tras CUALQUIER fallo del saga (revert, timeout, circuit-open, throw raw, non-Error), ambos jugadores quedan `!inDuel`. Nunca un jugador in-duel y otro libre | Asimetría: un jugador queda atrapado in-duel sin opponent → no puede rejoin queue → soporte manual requerido |
| 2 | **INV-Compensation — Compensación completa** | Todo path de fallo ejecuta el pipeline completo: clearDuel(p1) + clearDuel(p2) + addPlayer(p1) + addPlayer(p2) + notify(duel:cancelled) + wideLog. Sin early returns mid-compensation | Compensación parcial deja jugadores con flags inconsistentes (clear sí, requeue no) → bot scheduler nunca los pickea |
| 3 | **INV-NoCrash — Sin propagación de excepciones** | El saga siempre `resolve(undefined)` — incluso si TODA la compensación lanza (matchmaking down, sessions broken, bus throws). El caller (bot.ts) jamás recibe rejection | Unhandled rejection en bot.ts → process.on('unhandledRejection') o crash del worker → matchmaking detenido para todos |
| 4 | **INV-NotifyOrdering — Orden de notificaciones** | `match:pending` se envía ANTES del await de `createDuel`. `duel:cancelled` se emite SOLO en path de fallo, y SIEMPRE después de `match:pending` en tiempo | UX rota: jugadores ven `duel:cancelled` sin haber visto `match:pending` (parece spam) o `match:pending` sin transición posterior (parece deadlock) |
| 5 | **INV-CircuitFastFail — Fail-fast con circuito abierto** | Cuando `duelCircuitBreaker` está OPEN (3 fallos consecutivos), las invocaciones siguientes NO llaman a `duelCreator.createDuel`. El `CircuitOpenError` se trata como cualquier otro fallo y dispara compensación | Thundering-herd: bajo degradación de chain, cada saga repite la tx N veces antes de que ops detecte el problema → operator wallet drenado de gas en intentos fútiles |
| 6 | **INV-CompensationCB — Callback de compensación** | Si al menos UN player se requeue exitosamente durante la compensación, `onCompensationRequeue(tierId, gameType)` SE invoca. El callback gatilla el bot scheduler para reanudar pairing | Player humano requeueado queda esperando opponent eternamente — el bot.ts no sabe que volvió a la cola hasta el siguiente tick natural (puede tardar minutos) |
| 7 | **INV-RetryEscalation — Escalación tras retries exhaustos** | Cuando `clearDuelWithRetry` agota su budget (3 intentos con linear backoff), emite `CompensationEscalation` en el bus. Monitoring/oncall lo detecta | Player atrapado in-duel sin alarma → soporte solo se entera por reporte manual del jugador |

## 2. Flujo conceptual en 4 fases

```
[1] NOTIFY-PENDING       deps.sessions.notifyPlayers(match:pending)
                         envuelto en try/catch (best-effort, INV-NoCrash)

[2] EXECUTE              duelCircuitBreaker.execute(async () => {
                           Promise.race([
                             duelCreator.createDuel(p1, p2, gameType, tier),
                             withAbortTimeout(tx, SAGA_TIMEOUT_MS)
                           ])
                         })

[3] RESOLVE              éxito → log saga:duel:tx_submitted, return
                         (DuelCreated event handled by EventProcessor)

[4] COMPENSATE           catch path:
                           clearDuelWithRetry(p1) + clearDuelWithRetry(p2)
                           addPlayer(p1) + addPlayer(p2)
                           if (any requeue success) → onCompensationRequeue
                           notify(duel:cancelled)
                           wideLogger.operatorTx(success: false)
```

**La frontera entre [2] y [4] es el momento crítico del sistema.** Antes, todo está en memoria local del worker. Después, la tx puede haber salido al RPC pero no haber sido confirmada (race timeout vs. mempool). La defensa: el `EventProcessor` es idempotente — si la tx llega tarde y `DuelCreated` se emite, el handler reconcilia el estado real on-chain con el local.

### Diagrama de capas

```mermaid
flowchart LR
    BOT[bot.ts / handlers.ts] -->|MatchResult| SAGA[createDuelSaga]
    SAGA -->|notify match:pending| WS1[sessions.notifyPlayers]
    SAGA -->|execute| CB[duelCircuitBreaker]
    CB -->|allowed| Race[Promise.race]
    Race -->|tx call| DC[duelCreator.createDuel]
    Race -->|SAGA_TIMEOUT_MS timeout| TO[abort trigger]
    DC -->|success| Done[saga:duel:tx_submitted]
    DC -->|fail| Comp[compensate]
    TO -->|expire| Comp
    CB -->|OPEN| Comp
    Comp -->|clearDuel x2| MQ[MatchmakingQueue]
    Comp -->|addPlayer x2| MQ
    Comp -->|requeue success| OCR[onCompensationRequeue]
    Comp -->|notify duel:cancelled| WS2[sessions.notifyPlayers]
    Comp -->|3 retries fail| BUS[bus.emit CompensationEscalation]
```

**Lectura rápida**: la saga vive en la columna central. La izquierda son entradas (caller), la derecha son side-effects (matchmaking, sessions, bus). El compensate path se activa por cualquiera de tres razones (createDuel reject, timeout, circuit OPEN) y siempre termina con los jugadores en estado pre-match.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| Atomicidad (#1) | `compensate()` clear + addPlayer atómico para ambos | `clearDuelWithRetry` con 3 intentos por jugador | `try/catch` por step en compensate evita que un fallo aborte el resto |
| Compensación completa (#2) | Lista lineal de pasos sin `return` early en compensate | Cada step en su propio try/catch — fallos individuales se recogen en `errors[]` | Log final `saga:compensate:partial_failure` con detalle por step |
| NoCrash (#3) | `try { ... } catch (err) { compensate; }` envuelve todo el execute | `compensate()` invocado dentro de un try/catch que loguea `saga:compensate:failed` | Notify de `match:pending` envuelto en try/catch con warn `saga:notify:pending_failed` |
| Notify ordering (#4) | `match:pending` antes del `await duelCircuitBreaker.execute(...)` | `duel:cancelled` solo emitido desde `compensate()` | Tests pin `invocationCallOrder` para garantizar el orden |
| Circuit fast-fail (#5) | `duelCircuitBreaker.execute` rejecta sin invocar `createDuel` cuando OPEN | El `CircuitOpenError` cae al catch del saga como cualquier error | Compensación re-encola al humano para que retry post-recovery |
| Callback de compensación (#6) | `if (r1.success || r2.success) onCompensationRequeue(...)` | `try/catch` aislado para que el callback no rompa la saga | optional chaining `deps.onCompensationRequeue?.()` permite ausencia |
| Retry escalation (#7) | `clearDuelWithRetry` con budget acotado (3) | `bus?.emit('CompensationEscalation')` opcional vía optional chaining | Log estructurado `saga:clearDuel:exhausted` para alerting downstream |

> *Si una capa cae por bug, la siguiente atrapa. La saga es un coordinador en frontera con dinero — cualquier crash invalida la siguiente partida del jugador.*

## 4. Diferencia con un handler simple (alma del módulo)

Lo que un handler ad-hoc (un `.then().catch()` inline en handlers.ts) hace y `createDuelSaga` **NO** hace:

| Handler simple | createDuelSaga |
|---|---|
| Fire-and-forget: `.catch(console.error)` | Compensación explícita y formal |
| Estado parcial OK ("se intentó, se falló, ya") | Atomicidad: pre-match-state SIEMPRE recuperado |
| Sin orden garantizado entre notify y on-chain call | `match:pending` ANTES del await, `duel:cancelled` solo en fallo |
| Sin protección contra cascada de fallos | Circuit breaker (3 fallos → OPEN 30s) |
| Sin alerta cuando todo falla | `CompensationEscalation` event al bus |
| Sin timeout — tx puede colgar 10 minutos | `SAGA_TIMEOUT_MS` (default 120s, configurable via config) con `withAbortTimeout` (AbortController-based clean cancellation) | El caller debe envolver en try/catch | La saga JAMÁS rejecta — caller no necesita try/catch |

> *Si algún feature roza la columna izquierda, se rechaza o se mueve a una capa adyacente. La saga es disciplina sobre el flujo de dinero, no flexibilidad.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test que falle** si se viola, en caso adversarial (no happy path)
- Flujo observable: log estructurado por paso (`saga:duel:start`, `saga:notify:pending_failed`, `saga:duel:tx_submitted`, `saga:duel:failed`, `saga:compensate:partial_failure`, `saga:compensated`)
- Compensación completa testeada incluso cuando TODA dependencia lanza — el saga no propaga errores
- Autoridad clara: matchmaking decide quién juega, saga ejecuta el paso al chain, EventProcessor reconcilia post-on-chain. Sin overlap de responsabilidades

**Rechazan sin pestañear:**
- `.then().catch(() => {})` para tragar errores en operaciones que mueven fondos
- `match:pending` sin protección contra throw del session layer (regresión INV-NoCrash detectada en P1.4 §13)
- Compensación con `return` early que salta steps siguientes
- Tests que solo cubran el happy path. **Las sagas viven y mueren en su path de fallo**
- Comentarios "esto debería funcionar" en código que mueve dinero — o se demuestra con un property test, o no existe

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si `createDuel` rejecta justo después del timeout (race entre timer y tx promise)?
2. ¿Qué pasa si la compensación falla parcialmente (1 de 2 clears, 1 de 2 requeues)?
3. ¿Qué pasa si el circuit breaker está OPEN cuando llega un saga nuevo?
4. ¿Qué pasa si `addPlayer` lanza durante compensation (Redis down, OOM)?
5. ¿Qué pasa si `notifyPlayers` lanza síncronamente al enviar `match:pending`?
6. ¿Qué pasa si `onCompensationRequeue` lanza?
7. ¿Qué pasa si solo UN player se requeue exitosamente — sigue funcionando el bot scheduler?
8. ¿Qué pasa si el error es non-Error (string, null, undefined)?
9. ¿Qué pasa si `clearDuelWithRetry` agota retries — alguien se entera?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del saga ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `create-duel-saga.property.test.ts` | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based + mutation kills** | `create-duel-saga.test.ts` (S.1-S.8 + S1, S3, S13, ST + MK-1..MK-8) y `saga-circuit-breaker.test.ts` (C3.1-C3.5) | Casos canónicos con nombres + 8 mutation-targeted survivors documentados (LogicalOperator, OptionalChaining, BlockStatement, etc.) |
| **Defensa en código** | Try/catch por step, retry budget, circuit breaker, optional chaining | §3, una capa por sección, comentada con su rol |

**Regla de oro**: cualquier change futuro de `create-duel-saga.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/ws-saga-grade-up-p1-4` (esta sesión)
- Skill: `.pi/skills/saga-orchestration/SKILL.md` (patrones de saga + compensación)
- Skill: `.pi/skills/resilience-patterns/SKILL.md` (circuit breaker, retry, graceful shutdown)
- Skill: `.pi/skills/idempotency-patterns/SKILL.md` (la saga depende de que `EventProcessor` sea idempotente)
- Constitución hermana: `docs/constitutions/MATCHMAKING-CONSTITUTION.md` — el matchmaking produce los `MatchResult` que la saga consume
- Constitución hermana: `docs/constitutions/NONCE-QUEUE-CONSTITUTION.md` — `duelCreator.createDuel` delega en NonceQueue para asignar nonces
- Constitución hermana: `docs/constitutions/RESOLVER-CONSTITUTION.md` — el resolver determina ganadores tras `DuelCreated`
- Contrato: `contracts/contracts/CryptoDuelsVault.sol::createDuel` — destinatario final
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD

La constitución se traduce a tests en **tres capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Invariantes property-based** | `create-duel-saga.property.test.ts` (12 tests) | observable post-secuencia | Cada propiedad de §1 se cumple para inputs aleatorios |
| **Adversariales narrativos** | `create-duel-saga.test.ts` (S.1-S.8 + S1.x + S3.x + S13.x + ST.x + MK-1..MK-8) | escenario nombrado | Casos canónicos + mutation-targeted survivors |
| **Circuit breaker integration** | `saga-circuit-breaker.test.ts` (C3.1-C3.5) | state machine del breaker | Transición CLOSED → OPEN → HALF_OPEN, recovery, fast-fail |

Adicional: el RPC real (Saigon) se cubre en `apps/worker/test-utils/wire-tests/` cuando se ejerce el end-to-end del operator. Esa capa NO valida los invariantes de §1 — valida la integración.

## 10. Properties FUERA DE SCOPE en la capa Saga (rechazos conscientes)

La saga **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug de la saga — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope de createDuelSaga | Dónde sí se testea |
|---|---|---|---|
| Nonce assignment | Asignación correcta del nonce, retry sobre `nonce too low` | La saga delega en `duelCreator` que delega en `NonceQueue`. La saga no inspecciona nonces | `nonce-queue.property.test.ts` (INV-Sequential, INV-RetryBound) |
| VRF callback | `fulfillRandomWords` late, idempotencia, replay | Post-`DuelCreated`, fuera del lifecycle de la saga | `EventProcessor` + skill `idempotency-patterns` |
| Reorg detection | Re-emisión de eventos tras reorg | El `EventListener` de eventos on-chain reconcilia | `events/listener.test.ts` (futuro P3.2) |
| Gas estimation | EIP-1559 priority floor | El `walletClient` que firma la tx maneja gas | skill `operator-wallet-management` §4 |
| Balance monitoring | Operator RON / VRF reserve, alertas tier | La saga no observa balance | `balance-monitor.ts` + skill §9 |
| Bot scheduling logic | Cuándo el bot debería tomar un slot, qué tier elegir | `bot.ts` orquesta — la saga solo le manda señal vía `onCompensationRequeue` | `bot.test.ts` |
| Multi-instance saga locking | Dos workers ejecutando saga para el mismo match | La saga es in-process, single-worker MVP. Multi-instancia requiere distributed lock | Out-of-MVP, evaluación post launch |
| Wire-test RPC | `createDuel` real contra Saigon | Validación de integración con viem y RPC real | `apps/worker/test-utils/wire-tests/saga.wire.test.ts` (futuro) |

> *Estos ocho rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test de saga para reorg detection está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-Atomicity | `create-duel-saga.property.test.ts::INV-Atomicity` (2 properties: errores genéricos + non-Error throws) + `create-duel-saga.test.ts::S.3` |
| 2 | INV-Compensation | `create-duel-saga.property.test.ts::INV-Compensation` (2 properties: notify counts + addPlayer reach for both) + `create-duel-saga.test.ts::S.4`, `S.5` |
| 3 | INV-NoCrash | `create-duel-saga.property.test.ts::INV-NoCrash` (broken queue + broken notify + broken bus → still resolves) + `create-duel-saga.test.ts::S.6`, `S.8` |
| 4 | INV-NotifyOrdering | `create-duel-saga.property.test.ts::INV-NotifyOrdering` (success: pending only; failure: pending<cancelled) + `create-duel-saga.test.ts::S.1` |
| 5 | INV-CircuitFastFail | `create-duel-saga.property.test.ts::INV-CircuitFastFail` (N=1..5 extra invocations, all skip createDuel) + `saga-circuit-breaker.test.ts::C3.1`, `C3.2` |
| 6 | INV-CompensationCB | `create-duel-saga.property.test.ts::INV-CompensationCB` (XOR: exactly one of p1/p2 succeeds → callback fires) + boundary test (both throw → no fire) + `create-duel-saga.test.ts::MK-1`, `MK-6`, `S13.1` |
| 7 | INV-RetryEscalation | `create-duel-saga.property.test.ts::INV-RetryEscalation` (always-fail → 2 escalations, succeeds-at-N → 0 escalations) + `create-duel-saga.test.ts::S3.2` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | createDuel rejecta post-timeout (race) | `create-duel-saga.test.ts::S1.1`, `S1.3` (createDuel never resolves → timeout fires → compensation runs) |
| 2 | Compensación parcial | `create-duel-saga.property.test.ts::INV-CompensationCB` (XOR scenario) + `create-duel-saga.test.ts::S3.1` (clearDuel fails once, retry succeeds) |
| 3 | Circuit breaker OPEN al entrar saga | `create-duel-saga.property.test.ts::INV-CircuitFastFail` + `saga-circuit-breaker.test.ts::C3.2` |
| 4 | addPlayer lanza durante compensation | `create-duel-saga.property.test.ts::INV-CompensationCB` boundary (both throw → no callback, no crash) + `create-duel-saga.test.ts::S.6` |
| 5 | notifyPlayers throws sync en match:pending | `create-duel-saga.property.test.ts::INV-NoCrash` (broken notify → saga still resolves). **Esto es regresión nueva detectada por TDD en P1.4** — ver §13 decision log |
| 6 | onCompensationRequeue lanza | `create-duel-saga.test.ts::MK-1` (callback invoked) — el código fuente envuelve el callback en try/catch dentro de `compensate()` |
| 7 | XOR de requeue success → callback igual | `create-duel-saga.property.test.ts::INV-CompensationCB` (mata mutation `||` → `&&`) |
| 8 | Error es non-Error (string/null/undefined) | `create-duel-saga.property.test.ts::INV-Atomicity` (non-Error variant: string, null, undefined, integer) + `create-duel-saga.test.ts::S.8`, `MK-8` |
| 9 | clearDuelWithRetry exhaustó retries | `create-duel-saga.property.test.ts::INV-RetryEscalation` (strict count = 2 escalations) + `create-duel-saga.test.ts::S3.2`, `ST.3` |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const errorMsg = 'tx reverted'; // exact reproducer
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso real en P1.4**: el test `INV-NoCrash` con error genérico falló con counterexample `["tx reverted"]` durante la primera ejecución. La causa raíz: `match:pending` notify (línea 131 pre-fix) no estaba envuelto en try/catch. El fix añadió un try/catch que loguea `saga:notify:pending_failed`. El property test queda como pin permanente — cualquier futuro PR que quite ese try/catch revivirá el counterexample.

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del saga no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Saga formal** (no `.then().catch()` inline) | Fire-and-forget en handlers.ts | El handler ad-hoc no garantiza atomicidad: un fallo a mitad deja jugadores con flags inconsistentes. La saga es un patrón explícito, testeable, observable |
| **Compensación COMPLETA siempre** (no early return en errors) | Salir tras primer fallo de la compensación | Si clearDuel(p1) falla, igual hay que intentar clearDuel(p2). Cada step en su propio try/catch garantiza que un fallo no aborta el resto. Errores se acumulan en `errors[]` y se loguean al final |
| **`match:pending` envuelto en try/catch + warn `saga:notify:pending_failed`** (regresión P1.4 §11.B Q5) | Asumir que `sessions.notifyPlayers` no lanza | El property test INV-NoCrash detectó que un mock que lanza síncronamente rompía el saga. Defense-in-depth: el notify es UX (best-effort), no debe propagar a una saga que mueve fondos. El test pinea TANTO el `resolves.toBeUndefined()` COMO el assertion del warn log para evitar regresión via `catch {}` silencioso |
| **Circuit breaker módulo-level compartido** (humanos + bots) | Breaker por caller (separado para bot vs WS humano) | Si la chain está degradada, ambos callers deben fail-fast. Un breaker por caller permitiría que el bot siga gastando gas mientras el humano ya falla. La cascada de fallos es global por diseño |
| **`SAGA_TIMEOUT_MS` configurable, default 120s** | Configurable vía `config.sagaTimeoutMs`; default 120_000ms. 120s dado block time Ronin ~2s y necesidad de confirmar múltiples bloques para fund-safety |
| **Linear backoff en retry** (no exponencial) | `100 * 2^attempt` (exponencial) | El budget total es 3 intentos. Exponencial (100ms + 200ms + 400ms = 700ms) vs linear (100ms + 200ms = 300ms): la diferencia no justifica complejidad para 3 intentos. Si Redis tarda más de 100ms entre reintentos, hay un problema más serio que un retry no va a arreglar |
| **`MAX_NONCE_RETRIES = 3`** delegado a NonceQueue | Manejar nonce retries en la saga | Separación de responsabilidades: la saga orquesta el lifecycle de UN match, la cola maneja la mecánica de UNA tx. Mezclar ambas crea coupling innecesario |
| **Optional chaining en `bus?.emit`** | Bus obligatorio | El bus es feature de observabilidad — su ausencia no debe romper la saga. Permite tests sin event-bus mock + entornos minimalistas |
| **Single-worker assumption** | Distributed lock para multi-instance | MVP es single-worker. Multi-instance requiere reescribir el módulo entero (Redis-backed locks, sagas idempotentes) — out-of-scope hasta justificar la complejidad con tracción real |

**Cuándo revisitar**: si Ronin L2 cambia las semantics post-12 mayo 2026 (block time actual ~2s, era ~3s pre-hardfork), revisar el row de `SAGA_TIMEOUT_MS`. Si añadimos juegos asíncronos (chess) con flujos multi-hour, revisar el row de single-worker assumption.

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Saga** | Patrón que orquesta una operación distribuida en pasos compensables. Si un paso falla, los anteriores se deshacen vía compensation |
| **Compensación** | Conjunto de operaciones que revierten el side-effect de pasos previos. NO es un rollback transaccional — es la inversa lógica step-by-step |
| **MatchResult** | DTO con `{player1, player2, tierId, gameType}` — output de `MatchmakingQueue.tryMatch()` |
| **`createDuel`** | Función on-chain que escrowa USDC de ambos jugadores y emite `DuelCreated`. Llamada por el operator wallet vía `duelCreator` adapter |
| **`duelCreator`** | Adapter que envuelve la llamada al contrato — recibe `(p1, p2, gameType, tierId)`, devuelve tx hash. Internamente usa `NonceQueue` |
| **Circuit breaker** | Patrón de resiliencia: tras N fallos consecutivos, "abre" el circuito y rechaza llamadas para evitar cascada. Re-abre tras `resetTimeoutMs` |
`SAGA_TIMEOUT_MS`` | Timeout del lifecycle createDuel. Default 120s (configurable). `withAbortTimeout` (AbortController) entre la tx y el timer fuerza compensación si la tx cuelga — limpia la operación en vez de dejarla orfana | **`clearDuelWithRetry`** | Helper que reintenta `clearDuel(address)` con linear backoff (100ms × N). Default 3 intentos. Emite `CompensationEscalation` al exhausto |
| **`onCompensationRequeue`** | Callback opcional invocado tras requeue exitoso. `bot.ts` lo usa para reanudar el scheduler — sin esto, el humano queda en cola hasta el siguiente tick natural |
| **`CompensationEscalation`** | Evento del bus emitido cuando `clearDuelWithRetry` agota retries. Monitoring/oncall lo recibe para alertar |
| **wide event** | Evento de log estructurado JSON con `txId`, `action`, `nonce`, `success`, etc. — convención `logging-best-practices` skill |
| **`EventProcessor`** | Componente downstream que escucha `DuelCreated` on-chain y reconcilia con el estado local. Es idempotente — re-procesar el mismo evento es seguro |
| **fast-check** | Framework de property-based testing. Genera inputs aleatorios y reduce counterexamples al ejemplo mínimo |
| **REGRESSION pin** | Test determinista que freezea un bug histórico. P1.4 introduce el pin de `match:pending` notify protection |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-Atomicity` para todo error genérico) |
