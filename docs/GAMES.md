# CryptoDuels — Juegos

## Juegos del MVP (Instantáneos)

Los tres juegos del MVP son de resultado inmediato. El VRF genera un `uint256` aleatorio (hash keccak256, uniforme en 256 bits) y el contrato resuelve el ganador determinísticamente.

**Nota sobre modulo bias**: `seed % 6` y `seed % 100` sobre un uint256 tienen un bias despreciable (~10^-77). Para un rango N donde N no es potencia de 2, el bias es `(2^256 mod N) / 2^256`, que es insignificante para N pequeños.

**Fuente del seed en el frontend**: El seed SIEMPRE debe obtenerse del evento on-chain `DuelResolved`, no del WebSocket del backend. El WebSocket es para notificación rápida; el frontend debe verificar el resultado contra la blockchain para prevenir manipulación.

---

## Modelo de juegos unificados

Los tres juegos instantaneos (Cara o cruz, Dados, Mayor/menor) comparten una **unica cola de
emparejamiento**. El jugador elige un tier (cuota de entrada) y se une a la cola. Al emparejarse,
el servidor asigna aleatoriamente uno de los tres juegos. El jugador no elige el juego.

**Por que**: Los tres juegos son azar puro (50/50). La eleccion del jugador no anade valor
estrategico. Una cola unica maximiza la velocidad de emparejamiento y anade un elemento de
sorpresa.

**Flujo**: Lobby → elige tier → cola unica → match → juego aleatorio → VRF resuelve → ganador

**Juegos futuros de habilidad** (Ajedrez, Pong) tendran colas separadas porque la eleccion
del juego SI importa — cada uno requiere habilidades diferentes.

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

### Fase de eleccion (v2)

Tras el emparejamiento, uno de los dos jugadores (elegido 50/50 aleatoriamente por el servidor)
tiene 10 segundos para elegir Cara o Cruz:

1. `match:found` — ambos jugadores notificados
2. `duel:choice_required` — servidor elige al azar quien decide
3. El jugador elegido tiene 10s para enviar `duel:choose` con `CARA` o `CRUZ`
4. Si no elige en 10s — servidor asigna lado aleatoriamente
5. `duel:choice_made` — ambos notificados
6. `setChoice()` on-chain — contrato almacena la eleccion
7. VRF request — `duel:resolving` — `duel:resolved`

**On-chain**: `setChoice(duelId, choice)` almacena la eleccion antes del VRF.
La resolucion usa la eleccion: `isHeads ? caraPlayer : cruzPlayer`.

**Probabilidad**: 50/50 sin cambio. La eleccion solo da agencia psicologica al jugador.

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

## Sistema de Plugins

### Estructura de archivos
```
src/games/
  coin-flip/
    config.ts        -- metadata: nombre, descripción, icono, reglas
    animation.tsx     -- componente React con Framer Motion
    resolver.ts       -- interpretar resultado del VRF para display
  dice/
    config.ts
    animation.tsx
    resolver.ts
  higher-lower/
    config.ts
    animation.tsx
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

### Interfaz de un Plugin
```typescript
interface GamePlugin {
  id: number;    // Debe coincidir con gameType en el contrato
  name: string;
  description: string;
  icon: string;  // Nombre del icono Phosphor (variante Light)

  /**
   * 'vrf'   → resultado calculado ON-CHAIN en GameResolver.sol durante el callback VRF.
   *           interpretResult aquí es solo para display (animar el resultado).
   * 'skill' → resultado calculado en el WORKER tras verificar el replay de acciones.
   *           interpretResult aquí es la resolución real; publica replayHash on-chain.
   */
  resolutionMode: 'vrf' | 'skill';

  Animation: React.ComponentType<GameAnimationProps>;

  /**
   * Deriva el resultado del duelo a partir del seed VRF on-chain y las dos
   * direcciones de jugador.
   *
   * Diseño intencional: recibe `players` explícitamente (no `winner: 1|2`) porque:
   *  1. El frontend ya tiene ambas direcciones del evento `DuelCreated`.
   *  2. Devolver direcciones concretas elimina la ambigüedad de "quién es player1"
   *     en el call site — el resolver es dueño del mapping.
   *  3. Paridad con el contrato: el resolver on-chain opera sobre las mismas
   *     direcciones emitidas en `DuelCreated`, garantizando output idéntico.
   *
   * @security El `seed` SIEMPRE debe obtenerse del evento `DuelResolved` on-chain.
   * Nunca del WebSocket — ese canal es solo para notificación rápida.
   *
   * Para juegos 'skill': recibe el log de acciones en lugar del seed VRF.
   */
  interpretResult: (seed: bigint, players: [string, string]) => GameResult;
}

interface GameAnimationProps {
  result: GameResult;
  onComplete: () => void;
}

interface GameResult {
  winnerId: string;       // dirección Ethereum del ganador
  loserId: string;        // dirección Ethereum del perdedor
  winnerDisplay: string;  // p.ej. "HEADS" / "6" / "78"
  loserDisplay: string;   // p.ej. "TAILS" / "3" / "42"
}
```

### Agregar un Juego Nuevo

1. Desplegar nuevo `GameResolver.sol` con la lógica adicional
2. Llamar `setGameResolver(address)` en el Vault (onlyOwner) para apuntar al nuevo resolver
3. Crear carpeta en `src/games/nuevo-juego/` con config, animation, resolver
4. Registrar en `registry.ts`
5. El backend ya soporta cualquier gameType (es solo un número en la cola)

**Nota**: No se requiere un UUPS upgrade del Vault para agregar juegos. El Vault delega la resolución al GameResolver via `setGameResolver()`.

---

## Juegos Futuros (Post-MVP)

**Criterio**: Solo juegos de habilidad o duelo directo entre pares. Nada que se asemeje a un casino o casa de apuestas (nada de ruletas, blackjack, slots, etc.).

| Juego | Tipo | Complejidad | Notas |
|-------|------|-------------|-------|
| Piedra/Papel/Tijera | Instantáneo + commit-reveal | Media | Necesita 2 fases: commit choices → reveal |
| Ajedrez | Multi-turno | Muy alta | Requiere motor de ajedrez, timers, anti-cheat |
| Trivia/Quiz | Multi-turno rápido | Media | Preguntas con timer, el que acierte más gana |
| Pong / Mini-juego arcade | Tiempo real | Alta | Requiere sincronización P2P o servidor de estado |

Los juegos multi-turno requieren un patrón diferente: escrow sin VRF, backend gestiona turnos, sistema de disputa.

### Anti-cheat
Resolucion por worker (`resolveSkillDuel`). Analisis post-partida con Stockfish (ACPL, timing CV).
Detalles en skill `chess-anti-cheat` y `docs/SECURITY.md`.
