<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Rock-paper-scissors se queda sin commit-reveal

El juego 5 se resuelve solo con VRF y sin elección del jugador: el resolver
commit-reveal se retira de forma definitiva y su test huérfano no vuelve al
repositorio.

## Contexto

Hasta el 2026-09-26 el repositorio mantenía dos mecanismos de liquidación en
paralelo. El primero, `GameResolver.sol`: un seed de VRF decide el resultado y
`_distinctPair` garantiza valores distintos por jugador, de modo que los empates
son estructuralmente imposibles (ADR-0015). El segundo era
`contracts/contracts/CommitRevealResolver.sol` — 447 líneas con una máquina de
fases propia (commit → reveal), `MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 5`,
deadlines de 2000 bloques, `claimTimeout` / `claimCommitTimeout` y resolución
arbitrada dentro del vault, más un test de 858 líneas en
`contracts/test/commit-reveal-resolver.test.ts`.

El commit `c7f2dd32` (*feat(games): make rock-paper-scissors a no-choice fast
game*, 2026-09-26) convirtió RPS en un juego instantáneo: hoy
`GameType.ROCK_PAPER_SCISSORS = 5` se resuelve con VRF igual que coin flip y
dice, y el contrato se eliminó junto con su despliegue.

La decisión quedó implícita en un commit. Eso ya tuvo coste: la automatización de
skills reintrodujo el test huérfano en el PR #1489, donde rompía `pnpm type-check` con 29 errores (24 `TS2322` de `bigint` frente a `number` y 5 de tipo desconocido) y habría hecho fallar `hardhat test`
al invocar `deployContract('CommitRevealResolver')` sobre un artefacto que ya no
existe. Se retiró en el commit `20162f67` de ese mismo PR. Sin un registro, el
mismo error puede repetirse: nada en el árbol decía que la ausencia era
deliberada.

## Decisión

Vamos a mantener un único camino de liquidación para RPS — el de VRF descrito en
ADR-0015 y ADR-0017 — y damos por enterrado el mecanismo commit-reveal: el
contrato no vuelve, el test huérfano no vuelve, y cualquier juego futuro con
elección oculta del jugador entra por un ADR nuevo y por la skill `add-game`
como diseño propio, no resucitando este código.

Esto aplica a `GameType.ROCK_PAPER_SCISSORS = 5` y a los juegos instantáneos
actuales (coin flip, dice, higher-lower). No aplica a duelos de habilidad: su
liquidación es la atestación pre-autorizada de ADR-0024, un mecanismo distinto
que sí está en uso.

## Consecuencias

- **Positiva**: una sola ruta de liquidación significa un solo conjunto de
  estados on-chain, un solo camino auditado, menos gas por duelo y ninguna
  superficie para el griefing clásico de commit-reveal (comprometer y no
  revelar para forzar el timeout y quedarse el bote).
- **Negativa**: RPS pierde la profundidad de un juego clásico — hoy es azar con
  tema, no una decisión simultánea oculta. Recuperarlo después cuesta caro:
  contrato nuevo, fases, claims, tests y UI de elección con ventana de tiempo.
- **Compensación**: se sacrifica profundidad de juego por una superficie de
  fondos más pequeña y verificable, coherente con que el proyecto todavía no
  está en mainnet.

## Alternativas consideradas

- **Recuperar `CommitRevealResolver.sol` y su test**: Rechazada — el contrato no
  existe desde `c7f2dd32`, el test no compila ni puede desplegar, y liquidaría
  duelos por una ruta que nadie ha auditado desde septiembre.
- **Conservar el test desactivado (`skip`) como documentación ejecutable**:
  Rechazada — un test que nunca corre no verifica nada, y el repositorio ya trata
  ese caso como deuda visible: el gate `.only/.skip/.todo` de pre-commit
  (`scripts/check-skip-todo-markers.mjs`) exige un marcador `// BLOCKED-BY:` para
  cada `test.skip`, de modo que el skip quedaría registrado como bloqueo
  permanente en lugar de documentación útil.
- **Reescribir el test contra un mock del resolver eliminado**: Rechazada —
  seguiría probando código muerto y mantendría dos fuentes de verdad sobre
  quién gana un duelo.
- **RPS clásico con elección oculta, diseñado desde cero**: Opción futura — solo
  con ADR propio, modelo de amenaza y presupuesto de gas; hoy el producto no lo
  necesita.

---

Este ADR no altera ningún ítem de `docs/product/PRE-MAINNET-CHECKLIST.md`: el
mecanismo retirado nunca llegó a producción y no toca flujos de fondos activos.
