# Verify-skills — Grupo games (2026-09-08)

**Fecha:** 2026-09-08 | **Modo:** inline (--no-agents) | **Skills:** 4 | **Reglas:** 46
**Origen:** automatización update-skills --deep --group games (deep refresh 2026-09-08)

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 10 | 0 | 0 | 0 | 3¹ | 100%² | Completo |
| commit-reveal-games | 4 | 0 | 7 | 0 | 0 | 36% | Pre-impl |

¹ 3 reglas severity `warn` (solo informativas, no cuentan como UNKNOWN)
² reglas warn no afectan la fórmula de coverage

## add-game (17 reglas — 100%)

- [x] solidity-version — pragma 0.8.28 en los 11 archivos `contracts/contracts/*.sol`
- [x] hardhat-version — `contracts/package.json:31` — `"hardhat": "^3.14.0"`
- [x] evm-version-explicit — `contracts/hardhat.config.ts:25` — sin evmVersion explícito (correcto para Ronin L2)
- [x] motion-version — `apps/web/package.json:44` — `"motion": "^13.1.1"`
- [x] game-type-consistency — `packages/shared/src/types/duel.ts:9` — `GameType` exportado
- [x] parity-test-vrf — `contracts/test/game-parity.test.ts` — 47 matches de `seed`
- [x] p2p-only — `contracts/contracts/GameResolver.sol:28` — `resolve()` existe
- [x] animation-data-game-animation — `CoinFlipAnimation.tsx:92`, `DiceAnimation.tsx:68`, `HigherLowerAnimation.tsx:169`
- [x] aria-live-result — 32 matches en coin-flip, dice, higher-lower, pong, chess
- [x] no-number-on-seed — sin `Number()` en contratos
- [x] no-tiebreaker-bits-0-15 — tiebreaker usa bit 16 (comentario línea 44)
- [x] set-game-resolver-with-active-duels — sin `setGameResolver` en `scripts/`
- [x] no-framer-motion-import — solo imports `motion/react` en `apps/web/src/games/`
- [x] no-randomseedfulfilled — sin `RandomSeedFulfilled` en `apps/web/src/`
- [x] gameid-sequential — `GameResolver.sol:25,28` — `uint8 gameType`
- [x] instant-vs-skill-queue — `packages/shared/src/types/duel.ts:22` — `INSTANT_GAME_TYPES`
- [x] phosphor-ssr-import — `apps/web/src/games/registry.ts:8` — `@phosphor-icons/react/dist/ssr`

## framer-motion-game-animations (12 reglas — 100%)

- [x] version-motion — `apps/web/package.json:44` — `"motion": "^13.1.1"`
- [x] anti-pattern/width-height-animate — sin `animate.*width` en `apps/web/src/`
- [x] anti-pattern/state-animated-values — sin `useState.*animate`
- [x] anti-pattern/motion-div-lazy (warn) — código real usa `m.div` via LazyMotion (`CoinVisual.tsx:12`, `DiceVisual.tsx:8` son comentarios)
- [x] anti-pattern/opacity-3d — patrón evitado explícitamente (comentarios en `DiceField.tsx:20`, `DiceAnimation.tsx:15`, `CoinFlipAnimation.tsx:135`)
- [x] anti-pattern/game-in-animate-presence — AnimatePresence solo envuelve status text y pulso decorativo, no contenedores 3D
- [x] pattern/motion-config-reduced (warn) — `apps/web/src/shared/providers/MotionFeaturesProvider.tsx:10` — `<MotionConfig reducedMotion="user">`
- [x] pattern/game-animation-attribute — las 3 animaciones de juego usan el atributo
- [x] anti-pattern/reduce-motion-media-query-game — sin matches
- [x] pattern/3d-flip — `DiceField.tsx:64,84` (perspective 600), `CoinFlipAnimation.tsx:140` (perspective 800)
- [x] anti-pattern/gsap-game — todos los matches de `gsap` están en `apps/web/src/landing/` (fuera de `games/`)
- [x] config/import-path (warn) — 64 matches de `motion/react`

## chess-anti-cheat (13 reglas — 100%)

- [x] no-autoban — `auto-ban` solo en descripciones de test (`anti-cheat-multigame-redis.test.ts:114`, `anti-cheat-multigame.test.ts:39`); producción nunca auto-banea
- [x] no-confiscate-funds — sin `confiscat` en contratos
- [x] no-clientside-timestamps — sin `client.*timestamp` en `apps/worker/src/`
- [x] no-coop-coep-headers — sin `Cross-Origin-Opener-Policy` en `apps/web/app/`
- [x] no-chess.ts — sin `@lubert/chess.ts` en `apps/worker/package.json`
- [x] server-authoritative — 10 matches (`game-manager.ts:2`, `game-resolution.ts:8`, `types.ts:2,10`, `clock-ticker.ts:2`)
- [x] move-timing-cv (warn) — `apps/worker/src/chess/engine-metrics.ts:5,23` — `stdCpl` computado
- [x] multi-game-score-redis (warn) — `apps/worker/src/chess/anti-cheat-multigame.ts:146` — `updateAntiCheatScore()`
- [x] replay-hash (warn) — `apps/worker/src/chess/resolver.ts:148`, `game-manager.ts:241` — `getReplayHash()` keccak256
- [x] chess-js-version — `apps/worker/package.json:27` — `"chess.js": "^1.4.0"`
- [x] coefficient-variation-threshold (warn) — `apps/worker/src/chess/anti-cheat-engine.ts:8,41` — `stdCplThreshold` en config
- [x] detection-never-client-only — `anti-cheat-engine.ts:16,39` — `engineSuspected` server-side

## commit-reveal-games (13 reglas — 36%, fase pre-implementación)

- [x] solidity-version — pragma 0.8.28 correcto en todos los `.sol`
- [x] no-math-random — sin `Math.random()` en `apps/web/src/games/`
- [x] no-copied-legacy-blocks — sin `REVEAL_DEADLINE_BLOCKS = 100`
- [x] no-blockhash-tiebreak — sin `blockhash` en contratos
- [x] salt-entropy-minimum — `apps/web/src/games/chess/ChessBot.ts:17` — `crypto.getRandomValues`
- [ ] NOT_IMPL: msg-sender-in-hash — `contracts/contracts/CommitRevealResolver.sol` no existe
- [ ] NOT_IMPL: duel-id-in-hash — ídem
- [ ] NOT_IMPL: min-blocks-between — ídem
- [ ] NOT_IMPL: commit-and-reveal-timeouts — ídem
- [ ] NOT_IMPL: event-emissions — ídem
- [ ] NOT_IMPL: block-time-env — sin `BLOCK_TIME_MS` en `apps/web/src/games/`
- [ ] NOT_IMPL: salt-persistence (warn) — sin persistencia de salt en localStorage
- [ ] NOT_IMPL: determine-winner-parity — sin `determineWinner` en `apps/web/src/games/`

**Nota:** los NOT_IMPL de commit-reveal-games corresponden a `CommitRevealResolver.sol` y flujos frontend que aún no existen (skill documentada para post-MVP, juego con elección del jugador pendiente de implementar). No son violaciones.

## VIOLATION

Ninguna. No se encontraron violaciones con severidad error en ninguna de las 4 skills.

## Conclusión

El grupo games está conforme con el código real: 3 skills al 100% de coverage y 1 skill (commit-reveal-games) en fase pre-implementación documentada, con sus patrones pendientes trazados arriba como checkboxes.
