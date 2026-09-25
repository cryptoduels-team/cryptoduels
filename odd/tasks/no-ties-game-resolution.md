# Regla de resolución de CryptoDuels: NUNCA hay empate

Este documento sustituye al anterior "El desempate de CommitRevealResolver usa
aleatoriedad sesgable". Se reescribe porque **la premisa era equivocada**: se
propusieron opciones (gana quien reveló primero / VRF / devolver la apuesta /
repetir el duelo) razonando sin el criterio de producto. Las dos últimas están
**prohibidas** en CryptoDuels, y la tercera opción no aplica porque RPS no es un
juego del catálogo vivo.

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
