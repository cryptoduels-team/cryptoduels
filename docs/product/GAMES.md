# CryptoDuels — Juegos

> Currency: verified against codebase 2026-08-31 (registry: 3 VRF games + 2 skill games — Chess y Pong).

## Juegos del MVP (Instantáneos)

Los juegos del MVP son de resultado inmediato. El VRF genera un `uint256` aleatorio (hash keccak256, uniforme en 256 bits) y el contrato resuelve el ganador determinísticamente.

**Nota sobre modulo bias**: `seed % 6` y `seed % 100` sobre un uint256 tienen un bias despreciable (~10^-77). Para un rango N donde N no es potencia de 2, el bias es `(2^256 mod N) / 2^256`, que es insignificante para N pequeños.

**Fuente del seed en el frontend**: El seed SIEMPRE debe obtenerse del evento on-chain `DuelResolved`, no del WebSocket del backend. El WebSocket es para notificación rápida; el frontend debe verificar el resultado contra la blockchain para prevenir manipulación.

---

## Categorias de Juegos

CryptoDuels distingue dos categorías según cómo se determina el resultado:

| Categoria | Determinación | Cola | Ejemplos |
|-----------|---------------|------|----------|
| **VRF Games** | Azar puro — seed VRF on-chain | Única compartida | CoinFlip, Dice, HigherLower |
| **Skill Games** | Habilidad del jugador — worker verifica jugada | Cola por juego | Chess, Pong |

**VRF Games**: El jugador NO elige el juego. Una cola única maximiza la velocidad de emparejamiento y añade sorpresa.

**Skill Games**: El juego SÍ importa — cada uno requiere habilidades diferentes. Colas separadas por tipo de juego.

---

## VRF Games

Los tres juegos instantáneos comparten una **única cola de emparejamiento**. El jugador elige un tier (cuota de entrada) y se une a la cola. Al emparejarse, el servidor asigna aleatoriamente uno de los tres juegos.

**Flujo**: Lobby → elige tier → cola única → match → juego aleatorio → VRF resuelve → ganador

---

### 1. Cara o Cruz (Coin Flip)

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `0` |
| **Resolución** | `randomSeed % 2` → 0 = Cara (Player 1), 1 = Cruz (Player 2) |
| **Duración** | ~8s (6s VRF + 2s animación) |
| **Animación** | Moneda 3D girando con Framer Motion |

```
Lógica on-chain:
  winner = (seed % 2 == 0) ? player1 : player2

Lógica frontend (display):
  result = (seed % 2 == 0) ? "HEADS" : "TAILS"
  yourSide = (you == player1) ? "HEADS" : "TAILS"
```

### Fase de elección (v2)

Tras el emparejamiento, uno de los dos jugadores (elegido 50/50 aleatoriamente por el servidor) tiene 10 segundos para elegir Cara o Cruz:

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
| **Resolución** | Cada jugador tira un dado (1-6), mayor gana |
| **Empate** | Desempate con bit adicional del seed |
| **Duración** | ~9s (6s VRF + 3s animación) |
| **Animación** | Dos dados 3D rodando, revelan resultado |

```
Lógica on-chain:
  p1Roll = (seed % 6) + 1           // 1-6
  p2Roll = ((seed >> 8) % 6) + 1    // 1-6
  if (p1Roll > p2Roll) winner = player1
  else if (p2Roll > p1Roll) winner = player2
  else winner = (seed >> 16) % 2 == 0 ? player1 : player2  // tiebreaker

Lógica frontend (display):
  showDice(p1Roll, p2Roll)
```

---

### 3. Higher/Lower

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `2` |
| **Resolución** | Cada jugador recibe un número (1-100), mayor gana |
| **Empate** | Desempate con bit adicional del seed |
| **Duración** | ~8s (6s VRF + 2s animación) |
| **Animación** | Dos números/cartas revelándose progresivamente |

```
Lógica on-chain:
  p1Value = (seed % 100) + 1           // 1-100
  p2Value = ((seed >> 8) % 100) + 1    // 1-100
  if (p1Value > p2Value) winner = player1
  else if (p2Value > p1Value) winner = player2
  else winner = (seed >> 16) % 2 == 0 ? player1 : player2  // tiebreaker

Lógica frontend (display):
  revealNumber(p1Value) → pause → revealNumber(p2Value) → highlight winner
```

---

## Skill Games

Los juegos de habilidad tienen colas separadas porque el jugador elige el juego antes de entrar a la cola. El resultado lo determina el worker tras verificar el replay de acciones, no un seed VRF.

---

### 4. Ajedrez (Chess)

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `3` |
| **Resolución** | Worker verifica jugadas via `resolveSkillDuel()` |
| **Duración** | Variable (5-60 min según clock) |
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

### 5. Pong

| Aspecto | Detalle |
|---------|---------|
| **Game Type** | `4` |
| **Resolución** | Worker autoritativo — `PongGameManager` valida entradas y publica resultado via `resolveSkillDuel()` |
| **Duración** | Primer jugador en `POINTS_TO_WIN`, o reloj (goal/time/forfeit/sudden-death/draw) |
| **Stack** | Fisura compartida en `@cryptoduels/shared/games/pong/` (physics determinista), `PongGameManager`, `PongBot`, loop 60 Hz en `apps/worker/src/games/pong/` |

**Cómo funciona**:

- **Física compartida**: la lógica de bola/paletas vive en `packages/shared/src/games/pong/physics.ts` y es determinista — el worker la usa como verdad y el frontend la replica para render.
- **Bucle autoritativo**: un loop de 60 Hz (`loop.ts`) avanza el estado de cada partida; los snapshots se emiten a la mitad de la frecuencia (30 Hz) para no saturar el WS.
- **Entradas validadas**: cada `pong:paddle_input` pasa por el anti-cheat del worker (`anticheat.ts`) y una cola de entrada; el rate limiter del WS le da un bucket propio (40+30/s, exento del global) por su alta frecuencia natural.
- **Resolución**: al terminar, el worker llama `resolveSkillDuel(duelId, winner, replayHash)` — el `replayHash` (log de entradas + pasos) queda on-chain para auditoría y disputa.
- **Fin de partida**: por puntos, por reloj, por forfeit (desconexión sin reconexión), sudden-death, o draw.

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
| Piedra/Papel/Tijera | Instantáneo (VRF) | Baja | Asignado por el sistema junto con los demás juegos instantáneos; el seed VRF determina ambos elementos y el ganador sin empates posibles |
| Trivia/Quiz | Multi-turno rápido | Media | Preguntas con timer, el que acierte más gana |

Los juegos multi-turno requieren un patrón diferente: escrow sin VRF, backend gestiona turnos, sistema de disputa.
