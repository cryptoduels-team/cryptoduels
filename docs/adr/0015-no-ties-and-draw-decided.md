# Eliminacion de empates en juegos VRF + evento SkillDuelDrawDecided

**Estado**: Aceptado
**Fecha**: 2026-10-05
**Supersede**: ningún ADR anterior — los empates fueron eliminados de forma irreversible en PR #1324.

## Contexto

Los juegos VRF de CryptoDuels (CoinFlip, Dice, HigherLower, Rock-Paper-Scissors) resuelven con un seed de VRF a través de `GameResolver.resolve()`. Antes del PR #1324, algunas mecánicas de juego tenían una posibilidad teórica de empate:

- **Dice**: si ambos jugadores rolan el mismo valor (1-6), es empate.
- **HigherLower**: si ambos jugadores eligen el mismo valor (0-99), es empate.
- **CoinFlip y RPS**: no tienen empates (solo dos opciones).

Para juegos VRF con empate potencial, se necesitaba un mecanismo de "desempate" (draw) que solicitaba un segundo seed de VRF.

PR #1324 modificó `GameResolver.sol` para eliminar los empates de forma estructural:

- `Dice` y `HigherLower` ahora usan `_distinctPair(seed, options)` que garantiza que p1 != p2 para siempre (el space total es `options * (options-1)`, nunca 0).
- `Rock-Paper-Scissors` (gameType 5) también usa `_distinctPair(seed, 3)` — p1 != p2 por construcción.
- La doc dev de `GameResolver` declara: "No ties. Players always get distinct values by construction."

Para juegos de habilidad (Chess, Pong) donde el resultado depende de las acciones de los jugadores, un empate puede ser un resultado legítimo. El PR #1324 introdujo el evento `SkillDuelDrawDecided` (`CryptoDuelsVaultAdmin.sol:93`) para estos casos:

```solidity
event SkillDuelDrawDecided(uint256 indexed duelId, uint8 winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee, uint256 seed);
```

Para skill games, el worker resuelve el empate y liquid on-chain via `resolveSkillDraw()`.

## Decisión

1. **Juegos VRF sin empates**: todos los juegos VRF (CoinFlip, Dice, HigherLower, Rock-Paper-Scissors) están diseñados para producir un ganador sin empates por construcción. El uso de `_distinctPair()` garantiza p1 != p2 para los juegos de opciones múltiples.
2. **Evento `SkillDuelDrawDecided`**: los empates solo existen para juegos de habilidad donde ambos jugadores pueden decidir igual. Se emite el evento `SkillDuelDrawDecided(duelId, winner, replayHash, gameType, prize, fee, seed)` donde `winner` se resuelve por un mecanismo de desempate (no especificado aquí — el worker determina winner via replayHash auditável).
3. **Nunca se emite `DuelResolved` con winner=0**: `GameResolver.resolve()` siempre devuelve 1 o 2 para juegos VRF. Un winner=0 no es posible.

## Consecuencias

### Positivas
- **Simplicidad de resolución**: los juegos VRF no necesitan mecanismo de desempate (segundo seed VRF, más gas, más latency). `resolve()` devuelve el ganador en una llamada.
- **Ahorro de gas**: eliminar el path de desempate ahorra gas en el callback VRF. No hay segundo request, no hay segundo `rawFulfillRandomSeed`.
- **Claridad del evento**: `DuelResolved` siempre tiene winner 1 o 2. `SkillDuelDrawDecided` distingue explícitamente un empate de habilidad de una resolución VRF normal.
- **Determinismo**: `_distinctPair()` es mathemáticamente demostrable como free-of-ties.

### Negativas
- **Cambio de mecanismo**: los juegos que antes podían tener empate (Dice, HigherLower) ahora siempre resuelven. Esto es un cambio de juego para los jugadores — las reglas del juego han cambiado. Si había jugadores acostumbrados a empates, su experiencia cambia.
- **Skill draws requieren lógica extra**: los empates en skill games (Chess, Pong) aún requieren un mecanismo de desempate en el worker. No está especificado en este ADR cómo se decide el winner del empate skill (depende de la lógica del juego).

### Trade-off
Se sacrifica la posibilidad de empate en juegos VRF por simplicidad de implementación y ahorro de gas. Los empates en skill games se manejan con el evento `SkillDuelDrawDecided` que permite una resolución post-game auditável.

## Alternativas Consideradas

- **Mantener empates VRF con segundo seed**: Rechazada — duplica la latencia VRF (~6s × 2), duplica el gas del callback, y añade complejidad sin beneficio (no hay jugador que "gane" con un empate en un juego de azar).
- **Eliminar empates en skill games**: Rechazada — los empates son un resultado legítimo de juegos de habilidad (ej. Chess draw). Se mantiene el evento `SkillDuelDrawDecided` para estos casos.
- **Draw automatic split**: Empates auto-dividen el premio 50/50. Rechazada — un jugador podría perder legítimamente y no merece recibir la mitad del premio solo por empate. El mecanismo `SkillDuelDrawDecided` permite una resolución más justa.