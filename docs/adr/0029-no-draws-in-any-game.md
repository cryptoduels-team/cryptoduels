# Ningún duelo puede terminar en empate

Un duelo de CryptoDuels siempre tiene un ganador. No existe estado de duelo para el empate, no existe
ruta de reembolso por empate, y ningún juego puede producir un resultado nulo. La regla se aplica a
los cinco juegos del catálogo.

## Contexto

El código permitía empates en los dos juegos de habilidad y tenía una ruta de azar preparada para
ellos. En ajedrez, `apps/worker/src/chess/game-resolution.ts:149-154` contemplaba cuatro puertas:
`stalemate`, `insufficient_material`, `threefold_repetition` y `isDraw()` (regla de 50 movimientos).
En Pong, `packages/shared/src/games/pong/tick.ts:131` devolvía `winner: null` al agotarse
`SUDDEN_DEATH_MAX_MS` (180 s). Ambos caminos desembocaban en `resolveSkillDraw`, que decide por azar.

`SPEC.md` §5 lo daba por bueno: *«un empate se registra como `RESOLVED` con resultado `draw`»*.

El director decide lo contrario, por dos razones.

**Económica.** En un PvP donde ambos pagan la misma entrada, un empate deja a los dos como estaban. Un
jugador que va perdiendo puede buscarlo en lugar de perder: ha convertido una derrota segura en un
cero. Si además hay reembolso, el duelo se convierte en una apuesta sin riesgo para quien sabe
forzarlo. Y un reembolso por empate es una ruta de dinero más que calcular, contabilizar y auditar.

**De producto.** El techo de duración (`VISION.md` §7.2) es de 90 segundos. Un duelo que puede
alargarse indefinidamente buscando tablas contradice ese techo tanto como un duelo estancado.

## Decisión

### 1. El empate deja de ser un resultado válido

Se elimina el resultado `draw` de la máquina de estados de los juegos de habilidad. El enum on-chain
`DuelStatus` no cambia: `NONE, ACTIVE, RESOLVED, CANCELLED, EXPIRED` nunca tuvo un estado de empate,
y sigue sin tenerlo. Lo que desaparece es la ruta de código que llegaba a `RESOLVED` con ganador nulo.

### 2. Ajedrez: en una posición de tablas, gana quien tenga más tiempo en su reloj

Si se alcanza `stalemate`, `insufficient_material`, `threefold_repetition` o la regla de 50
movimientos, el ganador es el jugador con más tiempo restante. Desempate técnico: si los relojes
fuesen exactamente iguales, gana quien no provocó la condición de tablas.

Las tres razones, por orden de peso:

1. **Castiga la búsqueda del empate.** Forzar tablas por triple repetición exige repetir movimientos,
   y repetir consume reloj. Buscar tablas deja al jugador con menos tiempo y por tanto le hace perder.
   Es la propiedad que ninguna solución aleatoria tiene.
2. **Es determinista.** Sin oráculo, sin VRF, sin azar. Verificable con los dos relojes, que el worker
   ya registra.
3. **No introduce asimetría.** Ambos empiezan con 60 segundos; no hay que sortear colores.

**Descartado por azar, y el motivo importa.** Desempatar con el VRF convierte una derrota segura en un
50 % de victoria, es decir *multiplica* el incentivo para buscar tablas que esta decisión existe para
cerrar. Una moneda al aire no es neutral cuando uno de los dos ya iba ganando.

**Armageddon evaluado y descartado, por producto y no por justicia.** Es el formato estándar FIDE para
una partida que debe tener ganador: blancas 5 min, negras 4 min, y el empate gana para negras (FIDE
Handbook D0417, art. 3.3.6, verificado 2026-10-25). Es justo y es doctrina; **no cabe**: son nueve
minutos de partida contra un techo de 90 segundos.

**No es estándar FIDE, y se declara.** Armageddon resuelve el mismo problema al revés: da el empate a
quien tiene *menos* tiempo, porque el tiempo extra se considera ventaja y se compensa exigiéndole
ganar. CryptoDuels usa el criterio inverso porque el punto de partida es distinto: aquí nadie tiene
hándicap asignado y el tiempo restante mide cuánto se jugó, no cuánto se regaló. La regla está
razonada; no se presenta como doctrina.

### 3. Pong: punto de oro, y azar como último recurso

Al llegar el reloj a cero:

| Situación | Resultado |
|---|---|
| Marcador desigual | Gana quien va por delante |
| Marcador empatado | Punto de oro: gana el primero que marque |
| Punto de oro agotado (45 s) | Ganador aleatorio on-chain |

El punto de oro se juega con la bola **acelerando sin tope**, lo que hace que un punto tarde muy poco.
El tope de 45 s es la salvaguarda, no el mecanismo normal.

El azar es aceptable **aquí y solo aquí** porque para llegar hay que haber empatado al final del
tiempo reglamentario y haber resistido 45 s más con la bola acelerando: los dos han demostrado estar
igualados, y un 50/50 no quita nada que alguien haya ganado.

El mecanismo **ya existe**: `resolveSkillDraw` (`contracts/contracts/CryptoDuelsVaultSkill.sol:270`)
elige con `keccak256(seed, replayHash) % 2` y emite `SkillDuelDrawDecided` con el seed, de modo que
cualquiera puede recomputarlo.

### 4. Duelo estancado: `expireDuel`, no azar

Un duelo que se queda `ACTIVE` sin final (por ejemplo, el worker muere a mitad de partida) se cierra
con `expireDuel` (`contracts/contracts/CryptoDuelsVault.sol:179`): permissionless, autofinanciado con
el bounty, reembolso proporcional. Verificado en cadena en Saigon el 2026-10-20.

**El azar no sirve para este caso, y es la corrección importante de este ADR.** El desempate aleatorio
necesita el seed del VRF, y el seed se pide con `requestDuelSeed`, que es `onlyRole(OPERATOR_ROLE)` y
cuesta RON. Es decir: **el azar solo funciona si el operator está vivo.** Si el duelo se estancó
porque el operator murió, el azar no puede dispararse; `expireDuel` sí, porque no pide permiso a
nadie.

Y hay una razón de justicia además de la técnica: un duelo estancado puede estar 3-0. Resolverlo al
azar le quitaría la victoria a quien la tenía ganada. El reembolso es neutral; el azar no.

**El plazo de expiración se queda en 10 minutos** (`MIN_DUEL_EXPIRATION_BLOCKS = 300`). Se evaluó
añadir un salvavidas de 5 minutos que resolviera al azar y **se descarta**: no resuelve el caso que
motiva la preocupación (operator caído) y añadiría el riesgo de quitarle una victoria a quien iba
ganando.

### 5. RPS sale del catálogo

Piedra-Papel-Tijera (gameType 5) pasa a `histórico`. El catálogo son **tres** juegos de azar (CoinFlip
0, Dice 1, HigherLower 2) más dos de habilidad (Chess 3, Pong 4).

Efecto secundario que hay que respetar: al emparejar, la probabilidad por juego de azar pasa de 25 % a
**33,3 %**.

El juego **sigue en el código** (`ROCK_PAPER_SCISSORS: 5` en `packages/shared/src/types/duel.ts:16`,
resuelto por `GameResolver.sol`). Retirarlo es un cambio de código, fuera del alcance de este ADR.
Mientras siga, la interfaz no debe ofrecerlo.

## Consecuencias

**A favor**

- El empate deja de ser una opción gratis. Buscarlo cuesta reloj, y el reloj decide.
- Desaparece una ruta de dinero del contrato: no hay reembolso por empate que calcular ni auditar.
- Se cierra la contradicción entre el techo de 90 segundos y unos juegos que podían alargarse
  indefinidamente.
- La regla se explica al jugador en una frase.

**En contra, y asumido**

- **Un jugador peor puede preferir el 50/50 en Pong.** Para llegar al punto de oro hay que empatar al
  final del tiempo reglamentario y aguantar 45 s con la bola acelerando: tendría que esquivar el punto
  activamente, lo que es detectable. Riesgo conocido, no bloqueante.
- **La regla del reloj en ajedrez premia jugar rápido.** Es coherente con el ajedrez rápido, pero un
  jugador podría mover con prisa para conservar tiempo y luego buscar tablas. Con 60 segundos y ajedrez
  real, mover al instante pierde por material mucho antes de llegar a tablas.
- **No es el estándar de la industria.** En apuestas el empate se resuelve con cuota propia (mercado
  1X2) o devolviendo la apuesta (Draw No Bet). CryptoDuels lo elimina por diseño. Es una decisión de
  producto, no una práctica de industria, y así debe presentarse.

## Lo que queda pendiente (código, no documentación)

Este ADR fija la regla. Implementarla exige, en la sesión de código:

1. Sustituir las cuatro rutas de empate del ajedrez por la comparación de relojes.
2. Cambiar `SUDDEN_DEATH_MAX_MS` de 180 s a 45 s y hacer que el agotamiento llame a `resolveSkillDraw`
   en vez de devolver `winner: null`.
3. **Ambos jugadores desconectados**: dejar de resolver como empate por acuerdo
   (`apps/worker/src/chess/orphan-handler.ts:136-139` llama a `handleDrawOffer` + `handleDrawAccept`)
   y aplicar la regla del reloj. Bajo la regla nueva es una posición de tablas más. Es además un
   vector de colusión: dos cuentas coordinadas podían desconectarse a la vez para no perder.
4. Retirar `ROCK_PAPER_SCISSORS` del registro compartido y del `GameResolver`.
5. Extender `DUEL_FIELD` y su centinela a los **12** campos del `struct Duel`. Hoy cubre 8
   (`contracts/test/helpers/constants.ts:52-61`), así que los índices 8-11 (`drawSeed`,
   `drawSeedStored`, `feeBpsAtMatch`, `skillAtMatch`) no tienen test: reordenarlos o insertar campos
   después de `vrfRequestHash` no rompe nada y los consumidores leen el campo equivocado en silencio.
6. Tests: uno por cada ruta de tablas del ajedrez (incluida la de ambos desconectados), uno por cada
   salida del reloj de Pong, y uno que demuestre que ningún juego del catálogo puede producir un
   ganador nulo.
