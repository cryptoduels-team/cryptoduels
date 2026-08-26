# Verify Report — Grupo games

- **Fecha:** 2026-08-26
- **Ejecución:** update-skills --deep --group games (run 7)
- **Método:** verify-skills --no-agents (1 sub-agente; grupo = 4 skills -> < 5)

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 9 | 2 | 5 | 1 | 0 | 56% | Parcial |
| framer-motion-game-animations | 7 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 4 | 0 | 4 | 0 | 0 | 50% | Parcial |
| commit-reveal-games | 0 | 0 | 10 | 0 | 0 | N/A | Pre-impl |

## Hallazgos

### DRIFT (reportado, pendiente de decisión manual)

- [ ] **add-game/solidity-version** — la regla espera "new games from now on use 0.8.36+", pero el código real usa `pragma solidity 0.8.28` en contracts/contracts/*.sol (CryptoDuelsVault.sol:2, GameResolver.sol:2). El proyecto pin es 0.8.28 (solidity-ronin). Revisar si la skill debe alinearse al pin del proyecto o documentar la intención de migrar. Severidad: error.

### Violaciones reportadas por grep (FALSOS POSITIVOS verificados contra código real)

- [x] **add-game/p2p-only** — grep "resolve" coincide con `function resolve()` (P2P legítimo) e `IGameResolver` (GameResolver.sol:4, :56, :58, :70, :86). Todas las funciones son P2P (player1 vs player2). Descartado.
- [x] **add-game/no-tiebreaker-bits-0-15** — grep "tiebreak" solo coincide con comentarios NatSpec (GameResolver.sol:39, :42, :44); el código real usa bit 16 correctamente. Descartado.

### NOT_IMPL (verificados contra código real)

- [x] **add-game/parity-test-vrf** — no existen archivos `tests/**/parity-*.{ts,js}`. Feature de testing no implementada.
- [x] **add-game/gameid-sequential** — GameType es `number` plano en TypeScript (packages/shared/src/types/duel.ts), no hay tipo `uint8`. La regla asume un detalle que no existe en el compilado TS actual.
- [x] **add-game/instant-vs-skill-queue** — `INSTANT_GAME_TYPES` vive en packages/shared/src/types/duel.ts:22, no en packages/shared/src/constants/games.ts (target del rules.yaml). Actualizar target de la regla.
- [x] **chess-anti-cheat/move-timing-cv, multi-game-score-redis, coefficient-variation-threshold, detection-never-client-only** — el directorio `apps/worker/src/anticheat/` no existe: la implementación real está en `apps/worker/src/chess/anti-cheat-engine.ts` y `apps/worker/src/chess/`. Las reglas apuntan a paths incorrectos; la feature existe. Actualizar targets de las reglas.
- [x] **commit-reveal-games** — 10 reglas NOT_IMPL: `CommitRevealResolver.sol` no existe en el repo (ni frontend commit-reveal). Es una skill template post-MVP sin implementación — comportamiento esperado. Reglas: solidity-version, no-copied-legacy-blocks, msg-sender-in-hash, duel-id-in-hash, min-blocks-between, commit-and-reveal-timeouts, event-emissions, salt-entropy-minimum, block-time-env, salt-persistence, determine-winner-parity.

## Notas

- **commit-reveal-games/references/rules.yaml — REVERTIDO al HEAD**: el Skill Updater cambió los targets `contracts/contracts/CommitRevealResolver.sol` → `contracts/CommitRevealResolver.sol` creyendo que `contracts/contracts/` era un duplicado, pero todos los `.sol` del repo viven en `contracts/contracts/` (evidencia: CryptoDuelsVault.sol, GameResolver.sol). La ruta original era correcta; se revirtió para no introducir una regresión. Pendiente manual: ninguno (resuelto por reversion).
- Errores YAML preexistentes en `commit-reveal-games/references/rules.yaml` (líneas ~62, ~69: descripciones sin comillas con `clave: valor` interno). Preexistentes al run — no se tocaron para no ampliar el alcance.
- **framer-motion-game-animations**: 100% coverage, 0 violations, 0 NOT_IMPL. Verificación completa.
- **chess-anti-cheat**: `no-autoban` y `no-confiscate-funds` OK; la nota de "auto-ban" en anti-cheat-multigame.test.ts:1 es una assertion que verifica que el sistema NO auto-banea (no violación).
- **commit-reveal-games**: skill pre-implementación — las NOT_IMPL son esperadas hasta que exista CommitRevealResolver.sol.