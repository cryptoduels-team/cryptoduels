# CryptoDuels — Juegos

> **Status: normative** · **Clase N** para reglas de juego y catálogo · Versión **1.1** · 2026-10-25
>
> El catálogo con columna `Estado` y las reglas de resolución viven en
> [`SPEC.md`](SPEC.md) §5. Este documento las desarrolla: fórmulas, animaciones, plugins y
> anti-cheat. Si hay discrepancia, gana `SPEC.md`.
>
> Currency: verified 2026-10-25. Catálogo de producto: **3 juegos de azar** (CoinFlip 0, Dice 1,
> HigherLower 2) + **2 de habilidad** (Chess 3, Pong 4). RPS (5) está retirado del producto pero
> sigue en el código (`packages/shared/src/types/duel.ts`); ver su ficha.

## Catálogo y estado

El catálogo normativo —ID, familia, cola, resolución y **estado** (`activo` / `especificado` /
`histórico`)— vive en [`SPEC.md`](SPEC.md) §5. Aquí se desarrolla cada juego.

Hoy hay **cinco juegos activos**: tres de azar y dos de habilidad. No confundir «MVP» con «solo
juegos instantáneos»: los juegos de habilidad también forman parte del MVP.

## Juegos de azar (instantáneos)

Los juegos de azar tienen resultado inmediato. El VRF genera un `uint256` aleatorio (hash keccak256,
uniforme en 256 bits) y el contrato resuelve el ganador determinísticamente.

**Nota sobre modulo bias**: `seed % 6` y `seed % 100` sobre un uint256 tienen un bias despreciable (~10^-77). Para un rango N donde N no es potencia de 2, el bias es `(2^256 mod N) / 2^256`, que es insignificante para N pequeños.

**Fuente del seed en el frontend**: El seed SIEMPRE debe obtenerse del evento on-chain `DuelResolved`, no del WebSocket del backend. El WebSocket es para notificación rápida; el frontend debe verificar el resultado contra la blockchain para prevenir manipulación.

---

## Categorias de Juegos

CryptoDuels distingue dos categorías según cómo se determina el resultado:

| Categoria | Determinación | Cola | Juegos |
|-----------|---------------|------|----------|
| **Juegos de azar** | Semilla VRF on-chain | Única compartida | CoinFlip, Dice, HigherLower, RPS |
| **Juegos de habilidad** | Habilidad del jugador — worker verifica la partida | Cola por juego | Chess, Pong |

**Juegos de azar**: el jugador NO elige el juego. Una cola única maximiza la velocidad de
emparejamiento y añade sorpresa.

**Juegos de habilidad**: el juego SÍ importa — cada uno requiere habilidades diferentes. Colas
separadas por tipo de juego.

---

## Juegos de azar

Los cuatro juegos de azar comparten una **única cola de emparejamiento**. El jugador elige un tier
(cuota de entrada) y se une a la cola. Al emparejarse, el servidor asigna aleatoriamente uno de los
cuatro juegos — **una sola vez por pareja**, no por jugador.

**Flujo**: Lobby → elige tier → cola única → match → juego aleatorio → VRF resuelve → ganador

---

### 1. Cara o Cruz (Coin Flip)

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `0` |
| **Resolución** | `(seed >> 8) % 2` → holder wins (el que tiene la cara de la moneda). `distinctPair` garantiza que p1 y p2 tienen valores distintos. |
| **Duración** | ~8s (6s VRF + 2s animación) |
| **Animación** | Moneda 3D girando con Framer Motion |

```
Lógica on-chain:
  face = seed % 2                    // 0 = HEADS, 1 = TAILS
  holder = (seed >> 8) % 2           // 0 = player 1, 1 = player 2
  winner = (holder == 0) ? player1 : player2

Lógica frontend (display):
  result = (face == 0) ? "HEADS" : "TAILS"
  yourSide = (you == winner) ? result : (result == "HEADS" ? "TAILS" : "HEADS")
```

> **Aviso de precedencia (corregido 2026-10-25).** La tabla decía `seed >> 8 % 2`, que en Solidity
> se evalúa como `seed >> (8 % 2)` = `seed >> 0` = `seed`, porque `%` tiene mayor precedencia que
> `>>`. Eso hacía que el «portador» fuese siempre `seed % 2` y que ambos jugadores viesen el mismo
> lado. La forma correcta es `(seed >> 8) % 2`, que es la que aparece en el bloque de código y la
> que debe implementar el resolver.

### Fase de elección (v2) — `[PENDIENTE]`, NO vigente

> **Estado: especificado, no aprobado.** Esta fase no forma parte del MVP y **no** debe
> implementarse sin un ADR que la apruebe. Razón: añade un `setChoice()` on-chain, es decir **una
> transacción más por duelo**, y el modelo de costes de `ECONOMY.md` está medido sobre el flujo sin
> ella. Aprobarla cambia el coste marginal por duelo y la máquina de estados de `SPEC.md` §6.

Bajo esta propuesta, tras el emparejamiento uno de los dos jugadores (elegido 50/50 por el
servidor) tendría 10 segundos para elegir Cara o Cruz:

1. `match:found` — ambos jugadores notificados
2. `duel:choice_required` — servidor elige al azar quien decide
3. El jugador elegido tiene 10s para enviar `duel:choose` con `CARA` o `CRUZ`
4. Si no elige en 10s — servidor asigna lado aleatoriamente
5. `duel:choice_made` — ambos notificados
6. `setChoice()` on-chain — contrato almacena la elección
7. VRF request — `duel:resolving` — `duel:resolved`

**On-chain**: `setChoice(duelId, choice)` almacena la elección antes del VRF.
La resolución usa la elección: `isHeads ? caraPlayer : cruzPlayer`.

**Probabilidad**: 50/50 sin cambio. La elección solo da agencia psicológica al jugador.

---

### 2. Dados (Dice Roll)

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `1` |
| **Resolución** | `distinctPair(seed, 6)` — p1 y p2 reciben dados distintos (1-6), mayor gana. Sin empates posibles (distinctPair garantiza valores distintos). |
| **Duración** | ~9s (6s VRF + 3s animación) |
| **Animación** | Dos dados 3D rodando, revelan resultado |

```
Lógica on-chain:
  (p1, p2) = distinctPair(seed, 6)    // valores distintos de 0-5
  winner = (p1 > p2) ? player1 : player2  // mayor gana, sin empate posible

Lógica frontend (display):
  showDice(p1Roll, p2Roll)
```

---

### 3. Higher/Lower

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `2` |
| **Resolución** | `distinctPair(seed, 100)` — p1 y p2 reciben valores distintos (0-99), mayor gana. Sin empates posibles (distinctPair garantiza valores distintos). |
| **Duración** | ~8s (6s VRF + 2s animación) |
| **Animación** | Dos números/cartas revelándose progresivamente |

```
Lógica on-chain:
  (p1, p2) = distinctPair(seed, 100)  // valores distintos de 0-99
  winner = (p1 > p2) ? player1 : player2  // mayor gana, sin empate posible

Lógica frontend (display):
  revealNumber(p1Value) → pause → revealNumber(p2Value) → highlight winner
```

---

### 4. Piedra/Papel/Tijera — gameType 5 · **RETIRADO**

> **Estado: histórico.** Retirado del producto el 2026-10-25. El catálogo son **tres** juegos de
> azar (Cara o Cruz, Dados, Higher/Lower), no cuatro. RPS no aportaba nada que los otros tres no
> cubrieran: es un juego de azar con la misma estructura de resolución y una animación más.
>
> **Deuda de código, no de documentación:** el juego sigue existiendo en el código
> (`ROCK_PAPER_SCISSORS: 5` en `packages/shared/src/types/duel.ts:16`, resuelto por
> `GameResolver.sol`). Retirarlo es un cambio de código y queda para esa sesión. Mientras siga en el
> código, **la interfaz no debe ofrecerlo**.
>
> Efecto secundario que hay que respetar: con tres juegos de azar en vez de cuatro, la probabilidad
> por juego al emparejar pasa de 25 % a **33,3 %**. Ningún documento debe citar el 25 % antiguo.

---

## Juegos de habilidad

Los juegos de habilidad tienen colas separadas porque el jugador elige el juego antes de entrar a la cola. El resultado lo determina el worker tras verificar el replay de acciones, no un seed VRF.

---

### 5. Ajedrez (Chess) — gameType 3

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `3` |
| **Resolución** | Worker aplica las reglas con `chess.js` y liquida via `resolveSkillDuel()`. Si se alcanza una posición de tablas, **gana quien tenga más tiempo restante** (ver «Sin empates») |
| **Duración** | **60 s de reloj** por jugador (regla de producto: ninguna partida pasa de 90 s). No es configurable por tier: el techo de duración es normativo (`VISION.md` §7.2) |
| **Stack** | `chess.js` (reglas + validación UCI), `ChessGameManager`, `ChessBot`, `OrphanHandler` |

**Stack de ajedrez**:

- **chess.js**: Motor de reglas — valida movimientos legales, detecta jaque mate, stalemate, tablas por repetición, regla de 50 movimientos.
- **UCI validation**: Cada movimiento se valida en formato UCI (e.g. `e2e4`, `e7e8q`) contra el estado interno de chess.js antes de aceptarlo.
- **ChessGameManager**: Gestiona el ciclo de vida de la partida — turnos, reloj, estado del tablero, sincronización entre jugadores.
- **ChessBot**: Bot nivel configurable para modo PvE o matchmaking cuando no hay oponente humano disponible.
- **OrphanHandler**: Detecta partidas sin actividad (timeout, desconexión) y resuelve automáticamente según las reglas de timeout.

**Anti-cheat** (ver `chess-anti-cheat` skill):
- **Engine detection**: Análisis post-partida con Stockfish — ACPL (Average Centipawn Loss), timing CV (coefficient of variation).
- **Timing analysis**: Patrones de tiempo por movimiento sospechosos (tiempo uniforme, respuestas instantáneas en posiciones complejas).
- **Post-game audit**: Cada duelo se analiza tras la resolución. Flags por engine level.

**Relojes**: Cada jugador tiene un reloj descentralizado en el worker. Los turnos se validan contra el tiempo restante. Time control configurable por tier.

**Resolución**: `resolveSkillDuel(duelId, winner, replayHash)` publica el resultado on-chain con hash de replay para auditabilidad y disputa.

> Para un deep-dive en la constitución de ajedrez, ver [CHESS-CONSTITUTION.md](../constitutions/CHESS-CONSTITUTION.md).

---

### 6. Pong — gameType 4

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `4` |
| **Resolución** | Worker autoritativo — `PongGameManager` valida entradas y publica resultado via `resolveSkillDuel()` |
| **Duración** | **60 s reglamentarios** o primero en 5 puntos. Si el reloj llega a cero con marcador desigual, gana el que va por delante. Si van empatados, **punto de oro** (ver «Sin empates») |
| **Stack** | Fisura compartida en `@cryptoduels/shared/games/pong/` (physics determinista), `PongGameManager`, `PongBot`, loop 60 Hz en `apps/worker/src/games/pong/` |
| **Netcode** | PR #1371: paddle collision resolution + bot re-prediction, PR #1374: mirror paddle glide + ball interpolation, PR #1376: R4 fixes (deterministic physics, input buffering, anti-cheat rate limiting) |

**Cómo funciona**:

- **Física compartida**: la lógica de bola/paletas vive en `packages/shared/src/games/pong/physics.ts` y es determinista — el worker la usa como verdad y el frontend la replica para render.
- **Bucle autoritativo**: un loop de 60 Hz (`loop.ts`) avanza el estado de cada partida; los snapshots se emiten a la mitad de la frecuencia (30 Hz) para no saturar el WS.
- **Entradas validadas**: cada `pong:paddle_input` pasa por el anti-cheat del worker (`anticheat.ts`) y una cola de entrada; el rate limiter del WS le da un bucket propio (40+30/s, exento del global) por su alta frecuencia natural.
- **Resolución**: al terminar, el worker llama `resolveSkillDuel(duelId, winner, replayHash)` — el `replayHash` (log de entradas + pasos) queda on-chain para auditoría y disputa.
- **Fin de partida**: por puntos, por reloj con marcador desigual, por punto de oro tras el reloj, o por forfeit (desconexión sin reconexión). **Nunca por empate**: ver «Sin empates».

---

## Sin empates: la regla que gobierna todos los juegos

> **Regla normativa.** Ningún duelo de CryptoDuels puede terminar en empate. Todo duelo que empieza
> termina con un ganador. No existe estado de duelo para el empate y no existe ruta de reembolso por
> empate.

### Por qué

Dos razones, y la segunda es económica.

1. **Un empate es una opción gratis.** En un PvP donde ambos pagan la misma entrada, el empate deja a
   los dos igual que al empezar. Un jugador que va perdiendo puede buscarlo en lugar de perder: ha
   convertido una derrota segura en un cero. Si además el empate devuelve el dinero, el duelo se
   convierte en una apuesta sin riesgo para quien sabe forzarlo.

2. **Añade una ruta de dinero.** Un reembolso por empate es un camino más que el contrato tiene que
   calcular, contabilizar y auditar, y una mecánica más en la economía. Eliminar el empate lo elimina
   entero.

### De dónde viene esto, y qué NO es

**No es el estándar de la industria.** En apuestas tradicionales el empate se resuelve de dos formas:
se le pone cuota propia (mercado 1X2) o se devuelve la apuesta (Draw No Bet). CryptoDuels no hace
ninguna de las dos: **lo elimina por diseño**. Es una decisión de producto, tomada porque el contexto
es distinto (dos jugadores que pagan lo mismo, no una casa contra un jugador), y así debe presentarse.

**Sí es compatible con el reglamento del ajedrez.** Las Leyes FIDE solo son obligatorias para partidas
**rated**. El prefacio (0.2) dice literalmente que para partidas no rated *«it is recommended»*
seguirlas. Un duelo de CryptoDuels no es FIDE-rated, así que la desviación es legítima.

**Armageddon se evaluó y se descarta, por producto y no por justicia.** El formato estándar FIDE para
una partida que debe tener ganador es Armageddon: blancas 5 min, negras 4 min, y **el empate gana para
negras** (FIDE Handbook D0417, art. 3.3.6, verificado). Es justo, es estándar, y **no cabe**: son
nueve minutos de partida contra un techo de producto de 90 segundos.

### Cómo se cumple en cada juego

#### Juegos de azar

No hay nada que hacer: `distinctPair` garantiza valores distintos para los dos jugadores, así que el
resultado siempre es 1 o 2. El empate es imposible por construcción matemática, no por convención.

#### Pong

El reloj corre 60 segundos. Al llegar a cero:

| Situación | Resultado |
|---|---|
| Marcador desigual (3-1, 5-2...) | **Gana quien va por delante.** No hay punto de oro |
| Marcador empatado (0-0, 3-3, 2-2...) | **Punto de oro**: gana el primero que marque |
| Punto de oro agotado (45 s sin gol) | **Ganador aleatorio**, decidido on-chain |

El punto de oro no es un tiempo indefinido: la bola **acelera sin tope** durante el sudden death, lo
que hace que un punto tarde muy poco. Aun así lleva un tope de **45 segundos**, y si se agota la
salvaguarda es el azar.

**Por qué el azar es justo aquí y no en otro sitio:** para llegar al punto de oro hay que haber
empatado al final del tiempo reglamentario, y para agotarlo hay que haber resistido 45 segundos más
con la bola acelerando. Los dos jugadores han demostrado estar igualados. Un 50/50 no quita nada que
alguien haya ganado.

**Mecanismo, y ya existe:** `resolveSkillDraw` (`contracts/contracts/CryptoDuelsVaultSkill.sol:270`)
elige ganador con `keccak256(seed, replayHash) % 2`. Determinista y verificable por cualquiera desde
el evento `SkillDuelDrawDecided`.

> **Riesgo residual declarado:** un jugador peor podría preferir el 50/50 del azar antes que seguir
> jugando donde probablemente pierda. Con la bola acelerando tendría que esquivar activamente el
> punto, lo que es detectable y no está recompensado. Se registra como riesgo conocido, no como
> bloqueante.

#### Ajedrez

El ajedrez tiene cuatro puertas al empate, todas presentes en el código
(`apps/worker/src/chess/game-resolution.ts:149-154`): `stalemate`, `insufficient_material`,
`threefold_repetition` y `isDraw()` (regla de 50 movimientos).

**Regla: si se alcanza cualquiera de ellas, gana el jugador con más tiempo restante en su reloj.**

Por qué esta regla y no otra:

1. **Es determinista.** Sin oráculo, sin VRF, sin azar. Cualquiera puede verificarla con los dos
   relojes, que el worker ya registra.
2. **Castiga la búsqueda del empate, no la premia.** Forzar tablas por triple repetición exige
   repetir movimientos, y repetir consume reloj. **Buscar tablas te deja con menos tiempo, y por
   tanto te hace perder.** Es la propiedad que ninguna solución aleatoria tiene: desempatar por azar
   convertiría una derrota segura en un 50 % de victoria y multiplicaría el exploit que esta regla
   existe para cerrar.
3. **No introduce asimetría.** Los dos empiezan con 60 segundos. No hay que sortear colores ni
   explicar por qué uno empieza en ventaja, que es el coste de Armageddon.
4. **Cabe en el producto.** Se resuelve en el instante en que se reclama el empate, sin añadir
   tiempo de partida.

**Desempate técnico:** si los dos relojes estuvieran exactamente iguales —cosa que el reloj del worker
hace prácticamente imposible porque descuenta por milisegundos— gana el jugador que **no** provocó la
condición de tablas.

> **Esto no es estándar FIDE, y conviene decirlo.** Armageddon resuelve el mismo problema al revés:
> da el empate a quien tiene *menos* tiempo, porque el tiempo extra se considera ventaja y se
> compensa exigiéndole ganar. CryptoDuels usa el criterio inverso porque su punto de partida es
> distinto: aquí nadie tiene hándicap asignado, ambos empiezan igual, y el tiempo que queda mide
> cuánto se jugó, no cuánto se regaló. La regla es defendible y está razonada; no es doctrina.

### La salvaguarda de último recurso: duelo estancado

Un duelo puede quedarse `ACTIVE` sin que ningún juego llegue a su fin, por ejemplo si el worker muere
a mitad de partida. Ese caso **no** se resuelve con azar.

**Se resuelve con `expireDuel`** (`contracts/contracts/CryptoDuelsVault.sol:179`), que ya existe, es
**permissionless** —cualquier cuenta puede llamarlo— y se autofinancia con el bounty: el ejecutor
cobra 0,10 USDC del bote y los jugadores recuperan el resto a partes iguales. Verificado en cadena en
Saigon el 2026-10-20: duelo de 1 USDC expirado por una cuenta ajena al worker, 0,85 USDC a cada
jugador y 0,10 al ejecutor.

**Por qué el azar no sirve aquí, y es la corrección importante de este documento.** El desempate
aleatorio necesita el seed del VRF, y el seed se pide con `requestDuelSeed`, que es
`onlyRole(OPERATOR_ROLE)` y cuesta RON. Es decir: **el azar solo funciona si el operator está vivo.**
Si el duelo se estancó porque el operator murió, el azar no puede dispararse. `expireDuel` sí,
porque no pide permiso a nadie.

Y hay una razón de justicia, no solo técnica: un duelo estancado puede estar 3-0. Resolverlo al azar
le quitaría la victoria a quien la tenía ganada. El reembolso es neutral; el azar no.

| Situación | Mecanismo | ¿Permissionless? | ¿Existe? |
|---|---|---|---|
| Pong, punto de oro agotado | `resolveSkillDraw` — azar on-chain | No (operator + RON) | **Sí** |
| Ajedrez, posición de tablas | Gana quien tenga más reloj | Sí (decisión del worker) | Regla nueva |
| Duelo estancado, sin final | `expireDuel` — reembolso proporcional | **Sí** | **Sí**, probado en cadena |

**El plazo de expiración se queda en 10 minutos** (300 bloques, `MIN_DUEL_EXPIRATION_BLOCKS = 300`).
No se añade un salvavidas de 5 minutos: no resolvería el caso que motiva la preocupación (el operator
caído) y añadiría el riesgo de quitarle una victoria a quien iba ganando.

---

## Sistema de Plugins

### Estructura de archivos

```
src/games/
  coin-flip/
    config.ts        -- metadata: nombre, descripción, icono, reglas
    animation.tsx     -- componente React con Motion
    resolver.ts       -- interpretar resultado del VRF para display
  dice/
    config.ts
    animation.tsx
    resolver.ts
  higher-lower/
    config.ts
    animation.tsx
    resolver.ts
  rock-paper-scissors/
    config.ts
    animation.tsx (RPS hand reveal with Framer Motion)
    resolver.ts
  chess/
    config.ts
    animation.tsx
    resolver.ts
  pong/
    config.ts
    animation.tsx (PongGame — canvas)
    resolver.ts
  types.ts            -- interfaces comunes
  registry.ts         -- registro de juegos disponibles
```

### Modo de resolución por plugin

Cada juego declara su `resolutionMode` en la configuración del plugin. Este campo determina qué camino toma el resultado:

| `resolutionMode` | Dónde se calcula el resultado | Contrato implicado |
|------------------|-------------------------------|--------------------|
| `'vrf'` | **On-chain**, en `GameResolver.resolve(gameType, seed)` durante el callback VRF | `GameResolver.sol` |
| `'skill'` | **En el worker**, tras verificar el replay de acciones. Publica `replayHash` on-chain | `resolveSkillDuel(duelId, winner, replayHash)` |

**Regla de diseño**: Si el juego puede resolverse con un seed VRF (resultado determinístico dado el seed), DEBE usar `resolutionMode: 'vrf'`. Mover esa lógica al worker cuando puede estar on-chain es un anti-patrón de seguridad.

- **Juegos VRF**: `interpretResult` en el plugin TypeScript es solo para **display** — replica la misma lógica que el contrato Solidity para mostrar la animación. La fuente de verdad es siempre el evento `DuelResolved` on-chain.
- **Juegos Skill**: `interpretResult` en el worker **es** la resolución real. El resultado se publica on-chain con un hash de replay para auditabilidad y disputa.

### Agregar un Juego Nuevo

1. Desplegar nuevo `GameResolver.sol` con la lógica adicional
2. Llamar `setGameResolver(address)` en el Vault (`onlyRole(DEFAULT_ADMIN_ROLE)`) para apuntar al nuevo resolver
3. Crear carpeta en `src/games/nuevo-juego/` con config, animation, resolver
4. Registrar en `registry.ts`
5. El backend ya soporta cualquier gameType (es solo un número en la cola)

**Nota**: No se requiere un UUPS upgrade del Vault para agregar juegos. El Vault delega la resolución al GameResolver via `setGameResolver()`.

---

## Juegos Futuros (Post-MVP)

**Criterio**: Solo juegos de habilidad o duelo directo entre pares. Nada que se asemeje a un casino o casa de apuestas (nada de ruletas, blackjack, slots, etc.).

| Juego | Tipo | Complejidad | Notas |
|-------|------|-------------|-------|
| Trivia/Quiz | Multi-turno rápido | Media | Preguntas con timer, el que acierte más gana |

**Completado**: Piedra/Papel/Tijera (RPS, gameType 5) — merged PR #1324 (2026-09-27). Implementado como juego VRF con resolución on-chain via `GameResolver.resolve()`, plugin `RockPaperScissorsPlugin` con cyclic mod-3 rule, y `distinctPair(seed, 3)` para garantizar sin empates.

Los juegos multi-turno requieren un patrón diferente: escrow sin VRF, backend gestiona turnos, sistema de disputa.

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-25 | Primera versión normativa. Catálogo de seis juegos y desarrollo de cada uno. |
| 1.1 | 2026-10-25 | Añade la sección **«Sin empates»**, que gobierna todos los juegos: fundamento económico, compatibilidad con las Leyes FIDE, descarte razonado de Armageddon por incompatibilidad con el techo de 90 s, y el mecanismo de cada juego (Pong: punto de oro + azar; Ajedrez: gana quien tenga más reloj; estancado: `expireDuel`). Corrige la duración del ajedrez (decía «5-60 min»; es 60 s de reloj). Retira RPS del catálogo a `histórico`. Aclara que el loop de Pong despierta a 125 Hz y avanza a 60 Hz. |

---

## Resolución on-chain de un duelo (verificado 2026-11-01)

Hay **dos entradas de resolución** y una sola contabilidad de premio.

| Camino | Entrada | Quién decide el ganador |
|---|---|---|
| **Azar** | `_fulfillRandomSeed(reqHash, randomSeed)` (`CryptoDuelsVault.sol:317`) | El contrato: `IGameResolver.resolve(gameType, seed)` es `pure` y determinista, así que el mismo seed da siempre el mismo ganador |
| **Habilidad** | `settleSkillDuel(duelId, winner, replayHash, attestation)` | El operador, con una firma EIP-712 sobre `(duelId, winner, replayHash)` que el contrato verifica contra `ATTESTOR_ROLE` |

En habilidad el seed **no decide**: se guarda (`drawSeedStored` + `DuelSeedStored`) solo para poder resolver un empate. Las dos rutas liquidan por el mismo `_settleDuel`, así que premio y comisión se calculan igual.

La clasificación (azar o habilidad) se **congela al emparejar** (`SKILL_AT_MATCH` / `FEE_BPS_AT_MATCH` en el struct del duelo): cambiar `setSkillGameType` de un juego no puede reclasificar un duelo vivo.

Si la resolución no llega, el duelo no queda atrapado: `expireDuel` es permissionless pasados `duelExpirationBlocks` (300 bloques), y el reaper tiene el par `announceFallback`/`executeFallback`, que emite `DuelResolvedByFallback`.
