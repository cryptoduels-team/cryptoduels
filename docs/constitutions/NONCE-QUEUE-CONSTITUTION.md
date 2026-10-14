# NonceQueue — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ SUT exists: nonce-queue.ts (apps/worker/src/operator/nonce-queue.ts). Corregido: la referencia a `retry-manager.ts` (inexistente) → el ciclo post-broadcast RBF vive en `rbf.ts` (existente, con rbf.test.ts). ❌ Not verified: property test traceability not checked. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del coordinador secuencial de transacciones del operator wallet.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

`NonceQueue` (en `apps/worker/src/operator/nonce-queue.ts`) es el **coordinador secuencial** de toda transacción que firma el operator wallet. Su única responsabilidad es asignar nonces sin colisión: una sola tx en vuelo, en orden, sin perder posición ni saltar números.

**NO decide** qué transacción enviar (eso lo hace la saga). **NO calcula** gas (eso lo hace el gas estimator). **NO maneja** el ciclo de vida post-broadcast — speed-up, cancel, RBF (eso pertenece a otra capa, ver §10). **NO conoce** balances, juegos ni jugadores. Es un mutex con memoria de cuenta.

> *"Mutex con memoria" es la imagen mental correcta. Si dos transacciones del operator chocan en el mismo nonce, la red rechaza una y el operator se desincroniza con la cadena. El daño es silencioso: txs atrapadas, fees gastados, jugadores en limbo. La cola existe exactamente para que eso no pase nunca.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **INV-Sequential — Asignación monotónica** | N enqueues exitosos consecutivos reciben nonces estrictamente `[N0, N0+1, ..., N0+N-1]`. Sin saltos, sin duplicados, sin reordenamientos | Doble gasto de nonce → tx atrapada → fondos del jugador en limbo |
| 2 | **INV-Conservation — Conservación del contador** | `currentNonce` solo avanza tras éxito de `execute()`. Después de cualquier secuencia de éxitos `S` y fallos `F`, el contador final es `N0 + S` exactamente | Tras event replay o RPC flake, el contador se desincroniza de la cadena → todas las txs siguientes fallan con "replacement transaction underpriced" |
| 3 | **INV-Mutex — A lo sumo una tx en vuelo** | El flag `processing` garantiza que `execute()` corre serializado. En cualquier instante, `inflight ≤ 1` | Race: dos sends paralelos reservan el mismo nonce → la red rechaza uno → fondos comprometidos sin tx confirmada |
| 4 | **INV-DrainTerminal — Drenado irreversible** | Una vez llamado `drain()`, `accepting=false` permanente. Los items en cola se rechazan, los inflight terminan o expiran. Reabrir requiere instanciar nueva cola | Aceptar trabajo durante shutdown corrompe el estado de in-flight tracking; queda una tx zombie tras el restart |
| 5 | **INV-RetryBound — Retry acotado** | Errores de tipo "nonce too low" / "nonce has already been used" reintentan a lo sumo `MAX_NONCE_RETRIES = 3` veces tras la inicial (4 invocaciones totales máximo). Entre cada intento se hace `sync()` con la cadena | Un peer RPC defectuoso (loop infinito de `nonce too low`) consumiría ciclos sin convergir; bloquea a todos los jugadores detrás del item rechazado |
| 6 | **INV-NoSpuriousRetry — Sin retry oportunista** | Errores ajenos al nonce (`Insufficient funds`, `RPC timeout`, `execution reverted`, etc.) NO se reintentan. Una invocación, un reject | Reintentar errores de revert duplica costes de gas sin posibilidad de éxito; reintentar `Insufficient funds` retrasa la alerta crítica de balance |
| 7 | **INV-ReSyncOnFailure — Resync sobre cadena** | Cualquier error cuyo mensaje contenga `nonce` o `replacement` dispara `sync()` antes del reject. Esto re-lee `getTransactionCount('pending')` y reajusta el contador local | El operator queda con `currentNonce` desfasado de la cadena tras un script externo (deploy, cancel manual) que consumió nonces fuera de la cola |

## 2. Flujo conceptual en 4 fases

```
[1] ENQUEUE              caller llama enqueue(id, execute) → push al
                         array, kick processNext() (sin await)

[2] DEQUEUE & RESERVE    processNext shift, mutex toma processing=true,
                         lee currentNonce, inflight++

[3] BROADCAST            execute(nonce) → walletClient.sendTransaction()
                         → tx hash; en éxito → currentNonce++ (POST-await)

[4] RESOLVE              éxito → resolve(hash); fallo nonce → sync + retry
                         (hasta 3); fallo otro → reject + sync condicional;
                         finally: inflight--, processing=false, recurse si queue
```

**La frontera entre [2] y [3] es el momento crítico del sistema.**
Antes, todo está en memoria del worker. Después, hay un nonce reservado en el RPC y un side-effect en blockchain. La única defensa es: nonce++ DESPUÉS del await — no antes (regresión #597).

### Diagrama de capas

```mermaid
flowchart LR
    Saga[Saga / Caller] -->|enqueue id, execute| Q[NonceQueue<br/>queue: array]
    Q -->|processing flag| Mutex[Mutex secuencial]
    Mutex -->|nonce assignado| Exec[execute callback<br/>walletClient.send]
    Exec -->|success: nonce++| Resolve[Promise resolve]
    Exec -->|fail nonce: retry| Sync[publicClient.<br/>getTransactionCount]
    Sync -->|new nonce| Mutex
    Exec -->|fail other| Reject[Promise reject]
    Q -->|drain| Drained[accepting=false<br/>queue rejects all]
```

**Lectura rápida**: caller entra por la izquierda, viaja por la cola → mutex → execute. La verdad final del contador emerge del RPC (`sync()` lee `getTransactionCount('pending')`). El drain corta la entrada sin abortar lo que ya está en vuelo.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| Asignación monotónica (#1) | Mutex `processing` serializa | Lectura local de `currentNonce` antes del await | `sync()` resincroniza contra cadena en startup y tras fallos nonce-related en el catch path |
| Conservación (#2) | `currentNonce++` POST-await (línea 79) | Catch genérico no avanza el contador | `sync()` corrige drift al inicio y tras fallos nonce |
| Mutex (#3) | Flag `processing` boolean (línea 64) — early-return cuando ya está procesando | `try/finally` libera el flag aún en throw (línea 105) | (sin tercera capa — el `processing` flag es la única defensa real; ver §13 decision log) |
| Drain irreversible (#4) | `accepting=false` setter en drain (línea 118) | `enqueue` rechaza si `!accepting` (línea 52) | `inflight` counter espera a que terminen las txs en vuelo (línea 121) |
| Retry acotado (#5) | `item.retries < MAX_NONCE_RETRIES` guard | `sync()` entre intentos limpia drift | Reject final + log estructurado para alerting |
| Sin retry oportunista (#6) | `isNonceError` check restringido a 2 patrones | Otros errores caen al else branch | Tests example-based fijan los mensajes exactos |
| Resync (#7) | `msg.includes('nonce')` o `'replacement')` en else | `await this.sync().catch(() => {})` no propaga fallos del sync | Log estructurado `nonce:failed` para auditoría |

> *Si una capa cae por bug, la siguiente atrapa. Nunca confiar en una sola defensa cuando el dinero del jugador depende de una tx confirmada.*

## 4. Diferencia con un wallet manual (alma del módulo)

Lo que un script manual (deploy, fix-stuck, cancel) hace y `NonceQueue` **NO** hace:

| Wallet manual | NonceQueue |
|---|---|
| Una operación, un nonce, un proceso humano | N operaciones concurrentes serializadas automáticamente |
| Resync manual al detectar `nonce too low` | Resync automático en el catch path |
| Speed-up / cancel a discreción del operador humano | Out-of-scope — pertenece a otra capa (§10) |
| Política de retry libre (humano decide) | Retry acotado y formalizado (`MAX_NONCE_RETRIES`) |
| Logging ad-hoc según script | Wide events estructurados con prefijo `nonce:*` |
| Puede coexistir con la cola sin coordinación | La cola DEBE resincronizar tras cualquier ejecución manual concurrente |

> *Si algún feature roza la columna izquierda, se descarta o se mueve a una capa adyacente. La cola es disciplina, no flexibilidad.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test que falle** si se viola, en caso adversarial (no happy path)
- Flujo observable: log estructurado por paso (`nonce:synced`, `nonce:sending`, `nonce:sent`, `nonce:stale_retry`, `nonce:failed`, `nonce:drained`)
- Crash a mitad del flujo testeado explícitamente — sync inicial al arrancar es la única defensa real frente a estado anterior
- Autoridad on-chain claramente delimitada: `sync()` lee la cadena cuando algo huele mal; el contador local es optimista pero falsable

**Rechazan sin pestañear:**
- Reintentar errores que NO son del nonce — reverts y `Insufficient funds` no se arreglan reintentando
- Bumpear nonce ANTES del await — regresión #597, daño silencioso
- Mockear el RPC sin testear `getTransactionCount` real al menos en el wire-test layer (futuro)
- Comentarios "esto debería funcionar" — o se demuestra con un property test o no existe
- Tests que solo cubran happy path. **El happy path no es donde se rompe nada**

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si el chain rechaza `nonce too low` de forma persistente?
2. ¿Qué pasa si `execute()` lanza error genérico no-nonce (timeout, revert, insufficient funds)?
3. ¿Qué pasa si `drain()` se llama mientras hay 5 items en cola?
4. ¿Qué pasa si dos enqueues concurrentes llegan en el mismo tick del event loop?
5. ¿Qué pasa si `execute()` resuelve después del timeout de drain?
6. ¿Qué pasa si `sync()` falla durante un retry?
7. ¿Qué pasa si un script externo consume nonces durante un burst de la cola?
8. ¿Qué pasa si event replay reenfila la misma tx después de un restart?
9. ¿Qué pasa si `execute()` lanza un valor no-Error (string, undefined)?

Si la suite de tests no tiene un test rojo por cada una **antes** de implementar un cambio, no es TDD del nonce-queue ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **cuatro vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `nonce-queue.property.test.ts` | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `nonce-queue.test.ts` | Casos canónicos con nombres NQ.7-NQ.11 (concurrent, retry, drain, empty queue) |
| **Tests mutation-targeted** | `nonce-queue-mutation-coverage.test.ts` | 13 tests focalizados a survivors específicos (L87, L98, L107, L119, L121, L129, L135) — Stryker 80.82% (PR #225) |
| **Defensa en código** | Mutex, sync, retry guards, drain semantics | §3, una capa por sección, comentada con su rol |

**Regla de oro**: cualquier change futuro de `nonce-queue.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/nonce-queue-grade-up-p1-3` (esta sesión)
- Memoria Engram: `bugfix/nonce-desync-event-replay` (#597) — regresión histórica
- Memoria Engram: `pattern/nonce-queue-stryker-80` (#925) — baseline mutation
- Skill: `.pi/skills/operator-wallet-management/SKILL.md` (visión completa: gas, RBF, balance, key rotation)
- Constitución hermana: `docs/constitutions/MATCHMAKING-CONSTITUTION.md` — el matchmaking alimenta la cola de operator
- Constitución hermana: `docs/constitutions/PROCESSOR-CONSTITUTION.md` — el processor reacciona a los eventos on-chain de las txs que firma esta cola
- Contrato: `contracts/contracts/CryptoDuelsVault.sol` — destinatario final de `createDuel`
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD

La constitución se traduce a tests en **tres capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Invariantes property-based** | `nonce-queue.property.test.ts` | observable post-secuencia | Cada propiedad de §1 se cumple para inputs aleatorios |
| **Adversariales narrativos** | `nonce-queue.test.ts` (NQ.7-NQ.11) | escenario nombrado | Las preguntas Q1-Q4 con repro determinista |
| **Mutation coverage** | `nonce-queue-mutation-coverage.test.ts` (MK-N-1..13) + `stryker.config.json` | mutaciones survivors | Los tests detectan faults reales — no solo cubren líneas |

Adicional: el RPC real (Memurai/Saigon) se cubre en `apps/worker/test-utils/wire-tests/` cuando se ejerce el end-to-end del operator. Esa capa NO valida los invariantes de §1 — valida la integración.

## 10. Properties FUERA DE SCOPE en la capa NonceQueue (rechazos conscientes)

La cola **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug de la cola — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope de NonceQueue | Dónde sí se testea |
|---|---|---|---|
| RBF | Replace-by-Fee, speed-up, cancel | La cola asigna nonce y broadcast inicial. Ciclo de vida post-broadcast (timeout receipt, gas bump, cancel) vive en la capa RBF: `apps/worker/src/operator/rbf.ts` | `operator-wallet-management` skill §6 + `rbf.ts` + `rbf.test.ts` |
| Gas | EIP-1559 priority floor, gas estimation | Out-of-scope. La cola no inspecciona gas; `execute()` callback decide gas en su capa | `operator-wallet-management` skill §4 |
| Balance | Operator RON / VRF reserve, alertas tier | La cola no observa balance. Pausa de matchmaking en EMERGENCY se resuelve en una capa superior | `operator-wallet-management` skill §9 + `balance-monitor.ts` |
| Volume cap | Max createDuel/hora con Redis INCR | Defensa anti-spam. La cola es agnóstica al tipo de transacción | `operator-wallet-management` skill §10 |
| Key rotation | `setOperator()`, drain old + activate new | Cambio de identidad del wallet. La cola se reinstancia con el nuevo address | `operator-wallet-management` skill §11 |
| Multi-instance | Dos workers escribiendo en el mismo wallet | La cola es in-process, single-worker. Multi-instancia requiere Redis INCR como baseline durable | `operator-wallet-management` skill §3 (Redis tier) — NOT this in-memory queue |
| Wire-test RPC | `getTransactionCount` real contra Saigon | Validación de integración con viem y el RPC real. La cola se testea aquí con mock para aislamiento | `apps/worker/test-utils/wire-tests/operator.wire.test.ts` (futuro) |

> *Estos siete rechazos no son "no testeable" — son "testeable en otro layer". El que escribe un test de NonceQueue para RBF está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-Sequential | `nonce-queue.property.test.ts::INV-Sequential` (2 properties: secuencial + concurrent serializado) |
| 2 | INV-Conservation | `nonce-queue.property.test.ts::INV-Conservation` (tri-state outcome: success / generic-fail / nonce-fail-then-success — cubre los tres branches de la conservación) |
| 3 | INV-Mutex | `nonce-queue.property.test.ts::INV-Mutex` (concurrent enqueues, max inflight ≤ 1) |
| 4 | INV-DrainTerminal | `nonce-queue.property.test.ts::INV-DrainTerminal` (post-drain enqueues siempre rechazan) + `nonce-queue.test.ts::NQ.10` (drain con item bloqueante) |
| 5 | INV-RetryBound | `nonce-queue.property.test.ts::INV-RetryBound` (K errores antes de éxito, cap 4) + `nonce-queue.test.ts::NQ.9` (cap exhausted) |
| 6 | INV-NoSpuriousRetry | `nonce-queue.property.test.ts::INV-NoSpuriousRetry` (5 mensajes genéricos, todos 1 call con regex match) + `nonce-queue-mutation-coverage.test.ts::MK-N-4` |
| 7 | INV-ReSyncOnFailure | `nonce-queue.property.test.ts::INV-ReSyncOnFailure` split en dos: else-branch-only (`replacement`, `invalid nonce; ...`) → `toHaveBeenCalledTimes(1)`; retry-path (`nonce too low`, `nonce has already been used`) → `toHaveBeenCalledTimes(4)` strict + `MK-N-1`, `MK-N-2`, `MK-N-3` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | `nonce too low` persistente | `INV-RetryBound` (k=4 case rejects after 4 attempts) |
| 2 | Error genérico no-nonce | `INV-NoSpuriousRetry` |
| 3 | Drain con N items en cola | `INV-DrainTerminal` (property con N=1..10 post-drain attempts) + `MK-N-11` (queue array reset con 1 in-flight + 2 queued) + `nonce-queue.test.ts::drain` |
| 4 | Dos enqueues en el mismo tick | `INV-Mutex` (n=2..12 concurrent) + `INV-Sequential` (concurrent serializado) |
| 5 | `execute()` resuelve post drain timeout | `MK-N-9` (drain waits for inflight) + `MK-N-10` (drain respects timeout) |
| 6 | `sync()` falla durante retry | Cubierto por `await this.sync().catch(() => {})` defensa en código (no propaga); test futuro a añadir si se enriquece la lógica |
| 7 | Script externo consume nonces durante burst | `nonce-queue.regressions.test.ts::Q7` — drift dedicado: primer attempt con nonce stale → throws nonce-too-low → sync lee chain count corregido → retry usa nuevo nonce y resuelve. Complementa `INV-RetryBound` (mock estático) con drift real |
| 8 | Event replay reenfila tx duplicada | `REGRESSION` pin tests (#597) — 3 pins: FAILURE genérico no avanza nonce, FAILURE nonce-error captura nonces observados (sortea sync masking), SUCCESS avanza por exactamente 1 |
| 9 | `execute()` lanza valor no-Error | `nonce-queue.property.test.ts::Q9` (2 tests: queue se mantiene funcional tras non-Error throw + non-Error con String() conteniendo "replacement" dispara sync) |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const outcomes = [/* exact reproducer */];
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Ubicación**: dentro del `describe` original como `it('REGRESSION-<id>')` — ver `REGRESSION — bug #597` arriba como ejemplo canónico.

**Disciplina**: el PR que arregla el bug DEBE incluir tanto el fix como el test pinned. PRs sin pin se rechazan en review — la spec ejecutable se debilita si el shrink se pierde.

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del NonceQueue no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Mutex single-flight** (no parallel sends) | viem `nonceManager` con `Promise.all` | viem maneja burst dentro del mismo tick, pero NO cubre crashes ni serializa con re-tries en errores nonce. La mutex explícita es legible, debuggeable y compatible con el patrón Redis INCR cuando escalemos a multi-instance. Trade-off: un poco más lento bajo carga normal. Aceptable — la cola del operator es bottleneck por diseño |
| **`currentNonce++` POST-await** (no PRE) | Incrementar antes de `execute()` y revertir si falla | Pre-incrementar es la trampa de regresión #597: si `execute()` lanza por una causa NO-nonce, el contador se desincroniza y no hay forma trivial de revertir. POST-await elimina la clase entera de bugs |
| **Retry SOLO en errores nonce** (no en revert/timeout) | Retry universal con backoff | Reverts son errores de lógica (duel ya resuelto, jugador en otro duelo) — reintentar duplica gas sin posibilidad. Timeouts pueden indicar gas bajo, no nonce — pertenecen al receipt poller, no a la cola |
| **Resync condicional sobre `nonce`/`replacement`** (no siempre) | `sync()` después de cualquier fallo | Resync no es gratis (RPC roundtrip ~50-200ms). Para errores no relacionados con nonce, no aporta. La heurística de mensaje es frágil pero pragmática — la alternativa correcta sería tipos de error estructurados en viem, todavía no estable en 2.x |
| **Drain irreversible** (no pause/resume) | Permitir reabrir la cola tras drenar | Reabrir corrompe el estado de in-flight tracking durante el shutdown. La semántica "una cola, una vida" mantiene el modelo mental simple — graceful shutdown crea una nueva cola si necesita |
| **In-memory queue** (no Redis) | Redis INCR + sorted set como backing store | Para single-worker MVP, in-memory es 0-deps y rápido. Redis se introduce en operator-wallet-management §3 cuando escalemos a multi-instance. Trade-off: pérdida de `inflight` tracking ante crash — mitigado por sync en startup |
| **`MAX_NONCE_RETRIES = 3`** (no 1, no 10) | Más conservador (1) o más agresivo (10) | 1 retry es insuficiente cuando un script externo consume varios nonces. 10 retries en un loop infinito de RPC malicioso bloquea jugadores en cola. 3 con sync entre cada uno es suficiente para corregir drift razonable y converger rápido |

**Cuándo revisitar**: si Ronin L2 cambia las semantics post-12 mayo 2026 (block time actual ~2s, era ~3s pre-hardfork), revisar el row de mutex (mayor concurrencia justifica Redis-tier). Si aparece un patrón de error nuevo (ej. "transaction underpriced" sin "replacement"), revisar el row de resync.

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Operator wallet** | Hot wallet del backend que firma `createDuel`. Su clave vive en el server, no en el cliente |
| **Nonce** | Contador secuencial por cuenta en EVM. Cada tx debe tener nonce = `getTransactionCount('pending')` para ser aceptada |
| **In-flight** | Transacción que ha sido enviada pero todavía no confirmada en bloque. La cola lleva un counter `inflight` para drain |
| **`execute()` callback** | Función que recibe el nonce asignado y debe ejecutar la firma + broadcast. Devuelve el tx hash |
| **`sync()`** | Lee `getTransactionCount('pending')` del RPC y reajusta el contador local. Único punto de verdad cuando algo huele mal |
| **`drain()`** | Cierra la cola al shutdown: rechaza nuevos enqueues, espera in-flight (con timeout), rechaza items pendientes en cola al expirar |
| **MAX_NONCE_RETRIES** | Constante = 3. Máximo número de re-intentos tras un error nonce-related antes de rechazar |
| **`pending` blockTag** | Argumento de `getTransactionCount` que incluye txs en mempool. Esencial para nonce sync — `latest` no las cuenta |
| **`replacement transaction underpriced`** | Error EIP-1559 cuando se reenvía una tx con el mismo nonce sin subir gas ≥10%. Síntoma típico de pre-incrementar nonce |
| **Saga** | Orquestador multi-paso (ej. `create-duel-saga.ts`) que llama a `enqueue()` con su propia callback de firma |
| **Wide event** | Evento de log estructurado JSON con `action`, `id`, `nonce`, `txHash`, etc. — ver `nonce:*` en el código |
| **Stryker** | Framework de mutation testing. Mide si los tests detectan faults reales — baseline `nonce-queue.ts` 80.82% (PR #225) |
| **fast-check** | Framework de property-based testing. Genera inputs aleatorios y reduce counterexamples al ejemplo mínimo |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-Sequential`) |
| **REGRESSION pin** | Test determinista que freezea un bug histórico para evitar que vuelva. Ver REGRESSION #597 |
