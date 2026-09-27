# RPS — cuarto juego rápido sin elección del jugador

## Regla de producto

Un duelo nunca termina en empate. Dos jugadores nunca reciben el mismo valor. No hay replay, no hay reembolso. El jugador no elige nada — ni un número, ni una piedra/tijera/papel, ni una cara de moneda. La semilla decide qué recibe cada jugador y quién gana.

**Decisión:** el jugador no elige en ningún juego del proyecto.

## Dónde vive la asignación aleatoria de juego (no se rediseña)

`apps/worker/src/matchmaking/instant-game-picker.ts` ya selecciona el juego con `crypto.randomInt` sobre `INSTANT_GAME_TYPES` y la cola resuelve `gameType ?? pickRandomInstantGame()`. Esta lógica no se toca. La única razón por la que rock-paper-scissors nunca se asignaba antes es que no era miembro de `INSTANT_GAME_TYPES`.

## Qué estaba mal

1. `ROCK_PAPER_SCISSORS` no existía como tipo de juego, por lo que nunca podía ser asignado por el motor de emparejamiento.
2. La única implementación de piedra, papel o tijera en el repositorio era `CommitRevealResolver.sol`, un diseño de elección del jugador con dos fases (commit + reveal) y un desempate con `block.prevrandao` (fuente de aleatoriedad débil según OWASP 2026). Este diseño contradice la regla de producto: el jugador no debe elegir nada.
3. `INSTANT_GAME_TYPES` contenía solo CoinFlip, Dice y HigherLower.

## Qué hace este commit

1. **El juego entra al grupo de juegos rápidos.** Se añade `ROCK_PAPER_SCISSORS: 5` a `GameType` y a `INSTANT_GAME_TYPES` en `packages/shared/src/types/duel.ts`.
2. **Meta y etiquetas del juego.** Se añade la entrada `GAME_META` en `packages/shared/src/constants/games.ts` con nombre `Piedra, papel o tijera`, slug `rock-paper-scissors`, descripción en español y duración de 8 segundos (consistente con los otros instant games).
3. **Icono en el lobby.** Se añade `5: 'Sword'` a `GAME_ICONS` en `apps/web/src/lobby/data/lobby-types.ts`.
4. **Plugin del juego.** Se añade `RockPaperScissorsPlugin` a `packages/shared/src/types/game-plugin.ts` usando `distinctPair(seed, 3)` (el mismo helper que los otros juegos instantáneos). El ganador sigue la regla `p1 wins when (p1 - p2 + 3) % 3 === 1`.
5. **Resolución en el contrato.** Se añade el branch `gameType == 5` a `resolve()` y `getAssignment()` en `contracts/contracts/GameResolver.sol`, con `_resolveRockPaperScissors()` y `_rpsAssignment()` usando `_distinctPair(seed, 3)`.
6. **Tests.** Se extienden `contracts/test/GameResolver.test.ts` y `contracts/test/game-parity.test.ts` con pruebas para el tipo 5, en el mismo estilo que las pruebas existentes.
7. **Se retira la maquinaria de elección del jugador.** Se eliminan `CommitRevealResolver.sol`, su test, y todo el módulo `games/commit-reveal/` del frontend. Esto elimina también el `block.prevrandao` como desempate de empates.

## Evidencia

### OWASP SCWE-024 — Weak Randomness Sources

- URL: `https://scs.owasp.org/SCWE/SCSVS-BLOCK/SCWE-024/`
- Publisher: owasp.org
- Fecha visible: 19 August 2026 (no confirmada formalmente)
- Texto citado: "Weak randomness sources refer to the use of predictable or insecure sources of randomness, such as block timestamps or block hashes."
- Remediation citada: "Use secure randomness: Leverage secure randomness sources like Chainlink VRF." y "Avoid block variables: Do not rely on block timestamps or hashes for randomness."

### OWASP SCWE-153 — Reliance on block.prevrandao for High-Value Randomness

- URL: `https://scs.owasp.org/SCWE/SCSVS-BLOCK/SCWE-153/`
- Publisher: owasp.org
- Fecha visible: 19 August 2026 (no confirmada formalmente)
- Texto citado: "Using block.prevrandao (or block.difficulty) for high-value randomness-lotteries, airdrops, winner selection-allows validators or sophisticated actors to predict or bias outcomes."
- Remediation citada: "Do not use block.prevrandao or block.difficulty for value-at-stake randomness. Use Chainlink VRF, commit-reveal schemes, or other verifiable randomness sources."

### Chainlink — Provably Fair Randomness

- URL: `https://chain.link/article/provably-fair-randomness`
- Publisher: chain.link
- Fecha visible: 5 February 2026 (no confirmada formalmente)
- Texto citado: "Before the round begins, the operator provides the user with a hashed version of this seed. This step is crucial because it commits the operator to a specific starting value before the user makes any decisions."

### Binance

No se verificó ninguna implementación específica de Binance. No debe reclamarse como evidencia.

## Decisión abierta

La skill `.pi/skills/commit-reveal-games/SKILL.md` documenta un patrón que el producto ya no tiene. Retirar o reescribir esa skill es su propia decisión porque el registro de skills y su archivo de reglas son consumidos por tooling. Este documento no la resuelve.