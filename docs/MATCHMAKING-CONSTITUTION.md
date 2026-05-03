# Matchmaking — Constitución del dominio

> **Naturaleza**: invariantes permanentes del módulo de emparejamiento.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.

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

```
[1] ENCOLAR              jugador pide entrar; sistema valida (balance,
                         no en otro duelo, no en otra cola); ZADD con timestamp

[2] EMPAREJAR            bucle constante busca parejas compatibles
                         (mismo gameType + mismo tier); pop atómico de los dos

[3] EJECUTAR ON-CHAIN    operator firma `createDuel(A, B, amount, ...)`
                         y envía la tx al contrato

[4] CONFIRMAR            al minarse, el contrato emite `DuelCreated`
                         → ahí (y solo ahí) los dos jugadores reciben
                           "estás en duelo"

[5] RECUPERAR (si falla) antes de [4]: re-encolar ambos
                         después de [4]: manda el contrato (cancelDuel,
                           emergency, etc.)
```

**La frontera entre [3] y [4] es el momento crítico del sistema.**
Antes, todo es revertible en Redis. Después, manda blockchain.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| No self-match | Validación al encolar (rechazo si ya está) | `ZPOPMIN 2` saca dos miembros distintos por construcción | Contrato revierte si `player1 == player2` |
| No doble duelo | Mutex Redis por jugador | Single-queue invariant | Mapping `inDuel` on-chain |
| Atomicidad del pop | Lua/`ZPOPMIN` nativo | Mutex en ambos antes de `createDuel` | `inDuel` check on-chain antes de firmar |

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
- Cada propiedad de las 8 con **test que falle** si se viola, en caso adversarial (no happy path). La #8 (consentimiento del bot) es spec ejecutable a satisfacer cuando se implemente el flujo de oferta — los `it.todo` lockean el contrato
- Flujo observable: log estructurado por paso con `playerA`, `playerB`, `gameType`, `tier`, `phase`, `latencyMs`
- Crash a mitad del flujo testeado explícitamente (matar el worker entre [3] y [4] y verificar recovery)
- Autoridad on-chain claramente delimitada: nadie en el código asume que Redis dice la verdad final

**Rechazan sin pestañear:**
- "Funciona el 99% del tiempo" — con dinero real, o es determinista o no shippea
- Optimizaciones de latencia que sacrifiquen atomicidad
- Comentarios "esto debería funcionar" — o se demuestra o no existe
- Tests que solo cubran happy path. **El happy path no es donde se rompe nada**
- Mockear Redis en tests de integración (los mocks divergen del comportamiento real bajo carga)

## 6. Las 10 preguntas adversariales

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

Si la suite TDD no tiene un test rojo por cada una **antes** de implementar, no es TDD del matchmaking ideal.

## 7. Operacionalización

Esta constitución se traduce en código por dos vías complementarias:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` en `apps/worker/src/matchmaking/` | Cada propiedad de §1 verificada contra inputs aleatorios |
| **Tests adversariales narrativos** | Tests específicos por escenario | Las 10 preguntas de §6, una por test |
| **Specs de change concretos** | Artefactos SDD (`sdd/<change>/spec`) | Requirements de cambios específicos, GIVEN/WHEN/THEN testeable |
| **Defensa en código** | Mutex, Lua, `inDuel`, etc. | §3, una capa por archivo, comentada con su rol |

**Regla de oro**: cualquier change futuro de matchmaking se rechaza si rompe alguno de los ocho invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/matchmaking-philosophy` (#922)
- Skill: `.claude/skills/matchmaking-engine/SKILL.md` (implementación táctica)
- Specs SDD activos: `sdd/matchmaking-tdd-enterprise/spec` (#686), `/design` (#687)
- Contrato: `contracts/contracts/CryptoDuelsVault.sol` — autoridad final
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

> *Estos cinco rechazos no son "no testeable" — son "testeable en otro layer" o "no debe testearse, by design". El que escribe un test del queue para Q4 está haciéndolo mal.*

## 11. Traceability matrix — Pregunta → Test

Garantía de §6: cada pregunta tiene al menos un test que falla si el comportamiento se rompe.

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
| 11 | `match:found` puede preceder a `DuelCreated` on-chain | **Fuera de scope queue** — ver §10. Garantizado por arquitectura: queue no envía notificaciones, sólo el processor sobre eventos de chain |

> *Si añades una pregunta adversarial nueva (Q12+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
// Real example pattern:
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const addresses = ['0x...'] as const;
  const ops = [/* exact reproducer */];
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Ubicación**: dentro del `describe` original como `it('REGRESSION-<id>')` o, si son muchos, en archivo `*-regressions.test.ts` adjunto.

**Disciplina**: el PR que arregla el bug DEBE incluir tanto el fix como el test pinned. PRs sin pin se rechazan en review — la spec ejecutable se debilita si el shrink se pierde.
