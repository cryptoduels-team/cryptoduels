# Regla de resolución de CryptoDuels: NUNCA hay empate

Este documento sustituye al anterior "El desempate de CommitRevealResolver usa
aleatoriedad sesgable". Se reescribe porque **la premisa era equivocada**: se
propusieron opciones (gana quien reveló primero / VRF / devolver la apuesta /
repetir el duelo) razonando sin el criterio de producto. Las dos últimas están
**prohibidas** en CryptoDuels, y la tercera opción no aplica porque RPS no es un
juego del catálogo vivo.

## Estado: implementado

La regla de este documento quedó implementada en el PR **#1324**
("feat: no ties, and the player never chooses", fusionado el 2026-09-27,
215 ficheros). Evidencia por punto del alcance:

| Punto del alcance | Evidencia en `main` |
|---|---|
| 1. Asignación disjunta en dados y mayor/menor | `contracts/contracts/GameResolver.sol:47` — `getAssignment(uint8, uint256)` |
| 2. Función `pure` expuesta | `GameResolver.getAssignment`, consumida por el frontend vía `registry.getAssignment` (`apps/web/src/games/dice/resolver.ts`) |
| 3. Cara o cruz muestra el lado asignado | `CoinFlipChoice.tsx` eliminado; `apps/web/src/games/dice/resolver.ts` declara `isTie: false` por construcción |
| 4. Ajedrez: opción 2 (VRF) | `contracts/contracts/CryptoDuelsVaultSkill.sol:150` — `resolveSkillDraw` decide con el seed del VRF y emite `SkillDuelDrawDecided` |
| 5. Tests | `contracts/test/GameResolver.test.ts`, `contracts/test/game-parity.test.ts`, `contracts/test/invariants/resolver.property.test.ts`, `packages/shared/src/types/game-plugin.test.ts` |
| 6. Triaje actualizado | `docs/security/slither-triage.md` (banner de estado, este mismo PR) |

La tabla "Estado actual por juego" midió el código el 2026-09-25, antes de
#1324; se conserva como histórico.

## La regla, tal cual

1. **Una vez que un duelo empieza, ese dinero se juega.** Resolución
   **irremediable**: un ganador, un perdedor, fondos repartidos.
2. **Ningún juego puede terminar en empate**, ni los de habilidad ni los rápidos.
3. **Dos jugadores no pueden coincidir.** Si a uno se le asigna cara, al otro
   cruz; si a uno piedra, al otro no. No puede haber dos caras, dos cruces, dos
   números iguales ni dos manos iguales.
4. **Prohibido**: devolver la apuesta, repetir el duelo, "volver a tirar", o
   dejar el duelo sin ganador. Se consideran complejidad sin lógica.
5. **El VRF es la única fuente de aleatoriedad legítima.** `block.prevrandao`,
   `blockhash` o `block.timestamp` no lo son.

## Por qué esto es más simple que lo que hay, no más difícil

La regla se implementa con una primitiva de **asignación disjunta por
construcción**: en lugar de sortear dos valores y esperar que no coincidan, se
sortea **el par** de valores distintos que reciben los dos jugadores.

Para un juego con K opciones hay `K * (K - 1)` pares ordenados:

| Juego | K | Pares ordenados | Efecto |
|---|---|---|---|
| Cara o cruz | 2 | 2 | Cara/Cruz o Cruz/Cara. Empate imposible. |
| Dados | 6 | 30 | Caras distintas por construcción. Empate imposible. |
| Mayor/menor | 100 | 9 900 | Valores distintos por construcción. Empate imposible. |

Decodificación uniforme, sin sesgo apreciable y sin `if` de desempate:

```solidity
uint256 n = seed % (K * (K - 1));
uint256 a = n / (K - 1);              // valor del jugador 1
uint256 b = n % (K - 1);              // valor del jugador 2
if (b >= a) b++;                      // garantiza b != a
```

Esto **elimina** el camino de desempate en vez de resolverlo: no hay rama de
empate que auditar, no hay bit extra que consumir y no hay estado nuevo.

**Coste a escala**: cero. Las funciones de `GameResolver` ya son `pure` y ya
reciben el seed del VRF, así que no hay transacción, gas ni latencia
adicionales. Un duelo sigue siendo terminal en una sola transacción, que es la
propiedad que permite reconciliar la contabilidad a miles de duelos al día:
cualquiera puede recalcular la asignación y el ganador desde el seed público.

**Sesgo de módulo**: el repo ya documenta este criterio en `GameResolver.sol`.
Para `K * (K - 1) = 30` el sesgo es ~30/2^256, despreciable; para 2 es
exactamente cero. Si en el futuro K crece, la defensa es muestreo por rechazo,
no un comentario.

## Estado actual por juego, medido en el código

| Juego | Hoy | Cumple la regla |
|---|---|---|
| Cara o cruz | `seed % 2` decide el ganador, **pero el jugador elige** cara o cruz (`apps/web/src/games/coin-flip/CoinFlipChoice.tsx`, con `onChoice` y timeout) | **No**: hay elección del jugador; la regla dice que se le asigna |
| Dados | `(seed % 6) + 1` y `((seed >> 8) % 6) + 1`, mayor gana, empate por el bit 16 | **Parcial**: nunca empata (usa VRF), pero permite coincidencia (1/6) |
| Mayor/menor | `(seed % 100) + 1` y `((seed >> 8) % 100) + 1`, empate por el bit 16 | **Parcial**: igual, permite coincidencia (1/100) |
| Ajedrez | Existe una ruta real de tablas: `CryptoDuelsVault.resolveSkillDuelDraw` + evento `SkillDuelDraw`, y el worker resuelve tablas | **No**: el empate es un resultado permitido |
| RPS / commit-reveal | Contrato `CommitRevealResolver` con empate por `block.prevrandao` | No aplica: **no está en el catálogo vivo** (`COIN_FLIP`, `DICE`, `HIGHER_LOWER`, `CHESS`). Si algún día se activa, se alinea con esta regla o se retira |

Los juegos rápidos **no** tienen el problema de `prevrandao`: su aleatoriedad ya
es el VRF. Lo que les falta es la **asignación disjunta**, que es lo que elimina
la coincidencia por construcción.

## Lo que queda abierto: cómo se decide un ajedrez empatado

El ajedrez es el único caso donde el empate es un resultado deportivo legítimo,
y la regla exige que aun así haya ganador y reparto. Métodos posibles:

| Opción | Cómo | Ventaja | Coste |
|---|---|---|---|
| 1. Ventaja al final de la partida | Gana quien tenga ventaja material; si el material está igualado, decide el VRF | Premia a quien estuvo ganando | El worker debe calcular y documentar el criterio; hace falta una regla de desempate del desempate |
| 2. El VRF decide | Tablas: el VRF elige ganador | Simétrico, determinista de auditar, cero infraestructura nueva | Una partida dura y equilibrada se resuelve a cara o cruz |
| 3. Color fijo gana | Tablas: gana quien jugó con negras (o blancas) | Trivial de implementar | Introduce una ventaja oculta por asiento, explotable por quien busca tablas |

**Recomendación: opción 2 (VRF)**. Es la única que no introduce una ventaja de
asiento ni un criterio nuevo que mantener, usa la aleatoriedad que la regla ya
declara legítima, y es coherente con "el dinero se juega, siempre hay un
ganador". La opción 1 es defendible si el producto quiere premiar el juego
superior, pero exige definir y mantener el criterio; la opción 3 no la
recomiendo.

## Alcance propuesto

1. `GameResolver`: sustituir el sorteo doble + bit de desempate por la
   **asignación disjunta** en dados y mayor/menor; dejar cara o cruz como un
   par ordenado (ya lo es de facto).
2. Exponer la asignación como función `pure` (p. ej. `getAssignment(gameType,
   seed)`) para que el frontend la muestre y cualquiera la verifique, y emitirla
   en el evento de resolución.
3. Frontend: `CoinFlipChoice` pasa de elegir a **mostrar** el lado asignado.
   Igual criterio para el resto de juegos rápidos.
4. Ajedrez: implementar el método que se decida para las tablas, con el evento y
   la liquidación correspondientes, y **retirar** el camino de devolución si el
   método elegido no lo necesita.
5. Tests por juego: la asignación nunca coincide, el ganador se deriva
   determinísticamente del seed, y una prueba negativa que demuestre que
   manipular el entorno de bloque no cambia el resultado.
6. Actualizar `docs/security/slither-triage.md`: el desempate por `prevrandao`
   de `CommitRevealResolver` deja de ser un hallazgo abierto en juegos vivos y
   pasa a ser una nota de alineación para un contrato post-MVP.

## Criterio de cierre

1. Ningún juego del catálogo puede producir dos valores iguales, y hay un test
   que lo demuestra para cada uno.
2. Ningún camino de código devuelve la apuesta ni repite un duelo.
3. El ganador y la asignación son recomputables por cualquiera desde el seed.
4. `pnpm run storage:check` sigue pasando: ningún cambio de layout.
5. La decisión sobre las tablas de ajedrez está implementada y documentada.

**Estado de los criterios (2026-09-29):** criterio 1 ✔ (tests de asignación
citados arriba), criterio 3 ✔ (`getAssignment` determinista + property tests),
criterio 4 ✔ (`storage:check` vive en `contracts-tests.yml`), criterio 5 ✔
(opción 2 implementada en `resolveSkillDraw`). El criterio 2 queda **pendiente
de verificación explícita**: `replayHash` en los eventos de habilidad es un
hash de auditoría para recomputar la resolución (no una repetición de duelo),
pero todavía no existe una prueba que lo afirme.

## Notas de implementación de #1324 (contenido ganado en main)

El PR #1324 fusionó este mismo fichero con las notas de trabajo de la
implementación. Se conservan íntegras bajo la regla que las gobierna.

## Cierre de frontend — tie phases eliminadas

`HLPhase` en `StatusText.tsx` ya no incluye `tied-reveal`, `tie-text`,
`reroll-scramble`, `reroll-reveal`. El render solo conoce las 5 fases
(suspense, reveal-player, reveal-opponent, comparison, feedback).
`comparison` muestra numeros; `feedback` muestra win/lose.
`tiedValue` prop removida (era hardcoded `0` en call site).

`HigherLowerAnimation.tsx` ya no valida fuera de rango 1-100 (el resolver
garantiza el rango). Tests de invalid display (HLA.15/HLA.16) eliminados.

## Estado del worker

Lo que esta rama tiene en el worker: el ABI de `requestDuelSeed` /
`resolveSkillDraw` / `DuelSeedStored`, el handler del evento en `events/processor.ts`,
el wiring de la física de Pong (techo de velocidad y sub-pasos) y la eliminación
de `crypto.getRandomValues` del camino de resolución.

## Estado del worker: cerrado

Los cinco puntos que este documento listaba como bloqueantes del merge están hechos
(commit `1c81934a` y los siguientes). Se deja constancia de cómo, porque el documento
es la evidencia:

1. **Persistencia duradera.** El pendiente vive en Redis
   (`pending-draw-seed:{duelId}`, TTL 30 min) con recuperación al arranque. Un
   reinicio del worker ya no pierde la resolución ni deja el duelo atascado.
2. **Inyección por constructor.** Fuera el `let` de módulo y su setter: los dos
   resolvers reciben el servicio por constructor y no queda estado global mutable.
3. **Código muerto retirado.** `resolveSkillDuelDraw` no existe en ninguna ruta ni en
   el ABI. Un empate llega por `SkillDuelDrawDecided` y se trata como **pago**: se
   resuelve con el ganador que pagó la cadena, se emite `DuelResolved` y el seed real
   viaja en `duel:resolved` en lugar de un `'0'` de relleno, que hacía el resultado
   imposible de verificar.
4. **Composición.** El servicio se inyecta en `bootstrap.ts` y en el bootstrap de
   Pong, y la recuperación de pendientes se llama al arrancar.
5. **Tests rojos reescritos, no silenciados.** Ningún test borrado ni marcado como
   skip por este trabajo; la suite del worker queda en 2540 tests y 0 fallos.

El evento se amplió además con `gameType`, `prize` y `fee`. Sin `gameType` el router
leía el tipo de juego del estado local y caía en un `0` fabricado —cara o cruz, un
juego que nunca empata—, lo que mandaba un pago real a la rama de tipo desconocido;
sin el importe, el consumidor habría tenido que recalcular comisiones fuera de la
cadena, en otro lenguaje, en un camino de dinero.

## Pendiente menor: tubería muerta del empate en el frontend

Queda munición de la época en que el empate existía, sin efecto sobre dinero ni
sobre lo que se ve:

- `useDicePhaseSequence` recibe `isTie: false` fijo y `DiceAnimation` pasa `tiedValue`
  con un valor que ya nadie lee.
- `PracticeContent` mapea `isTie: result.outcome === 'draw'` sobre un outcome que ya
  no se produce.
- `GameResult.isTie` sobrevive porque el ajedrez lo usa con otro significado: la
  partida quedó tablas, que es un estado legítimo del tablero mientras el VRF decide
  el duelo, y dos modos (práctica y duelos simulados) todavía lo leen.

No bloquea el merge; se retira cuando se decida si `isTie` sigue significando algo en
el tipo compartido.

## Resolved: removed `fulfillExternalSeed`

Deleted 2026-09-22 per authorized task. The function accepted any operator-supplied
seed for a duel, making the outcome computable before resolution (~2 attempts on
average to guess the right seed for a hash(seed, gameRecord) draw path). This
violates OWASP SC Top 10:2026 SCWE-024 (Unreliable Random Values) and SCWE-153
(Improper Neutralization of Direction Permutation in Protocol). The VRF-only path
(`requestDuelSeed` → VRF callback → stored seed) remains the sole randomness source.
`deploy-mainnet-seed-consumer.ts`, the `MinimalVRFConsumer` contract, the seed-courier
worker module, and the `external-seed-fallback.test.ts` suite were deleted alongside.
