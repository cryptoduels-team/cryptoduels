# Matchmaking — Constitución del dominio

> **Naturaleza**: invariantes permanentes del módulo de emparejamiento.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.

## 0. Identidad

El matchmaking es el **árbitro neutral** que coordina dos jugadores que quieren duelarse, garantiza que estén ambos listos económicamente, los empareja sin sesgo y los pasa a la fase on-chain donde el contrato toma el relevo.

**NO produce el resultado del juego** — eso lo hace VRF o el motor de skill. Solo decide *quién contra quién*.

> *"Árbitro neutral" es la clave filosófica. Si el matchmaking no es neutral, todo el proyecto miente.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **Justicia (FIFO estricto)** | Quien llegó primero a la cola se empareja primero. Sin tiebreakers ocultos | Sesgo silencioso, estafa de confianza |
| 2 | **Atomicidad del emparejamiento** | Sacar dos jugadores de la cola es UNA operación. O salen los dos a la vez, o ninguno | Race condition: el mismo jugador en dos duelos, doble escrow |
| 3 | **Unicidad por jugador** | Un jugador en a lo sumo UNA cola y UN duelo activo. Nunca dos simultáneos | Doble compromiso de fondos |
| 4 | **Recuperabilidad ante fallo** | Si el worker cae, la red se corta o el operator no firma, el sistema vuelve a estado consistente. **Nunca limbo** | Fondos bloqueados sin recurso |
| 5 | **Honestidad observable** | El sistema dice la verdad: cuántos esperan, cuánto se tarda en media, si va a ser bot. Sin números inflados ni "presencia falsa" | El proyecto se convierte en casino |
| 6 | **Liveness (sin esperas eternas)** | Nadie espera indefinidamente. Cada cola con timeout claro y salida explícita: cancelar o aceptar bot | Usuario atrapado, churn |
| 7 | **Autoridad on-chain** | El emparejamiento en Redis **NO es definitivo**. Lo definitivo es `createDuel` confirmado on-chain. Hasta entonces, todo es revertible | Si Redis y blockchain divergen, gana blockchain SIEMPRE |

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
- Cada propiedad de las 7 con **test que falle** si se viola, en caso adversarial (no happy path)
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

**Regla de oro**: cualquier change futuro de matchmaking se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/matchmaking-philosophy` (#922)
- Skill: `.claude/skills/matchmaking-engine/SKILL.md` (implementación táctica)
- Specs SDD activos: `sdd/matchmaking-tdd-enterprise/spec` (#686), `/design` (#687)
- Contrato: `contracts/contracts/CryptoDuelsVault.sol` — autoridad final
- `docs/SPEC.md` — spec global del producto
