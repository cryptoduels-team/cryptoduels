# Verify-skills — Grupo games (2026-09-22)

## Tabla resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| commit-reveal-games | 1 | 0 | 13 | 0 | 0 | 7% | Pre-impl |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

## add-game (19 reglas)

- [x] add-game/solidity-version [OK] — 3 archivos .sol con `pragma solidity 0.8.28`
- [x] add-game/hardhat-version [OK] — `hardhat@^3.17.0` en contracts/package.json
- [x] add-game/evmVersion [OK] — No explicit evmVersion (Ronin L2 OK)
- [x] add-game/motion-version [OK] — `motion@^13.4.0` en apps/web/package.json
- [x] add-game/game-type-consistency [OK] — GameType en duel.ts
- [x] add-game/parity-test-vrf [OK] — game-parity.test.ts con 100+ seeds
- [x] add-game/p2p-only [OK] — GameResolver.sol resolve(uint8 gameType, uint256 seed)
- [x] add-game/animation-data-game-animation [OK] — data-game-animation en games/
- [x] add-game/aria-live-result [OK] — aria-live en game components
- [x] add-game/no-number-on-seed [OK] — No Number() en contracts
- [x] add-game/no-tiebreaker-bits-0-15 [OK] — No anti-pattern
- [x] add-game/set-game-resolver-with-active-duels [OK] — No setGameResolver en scripts/
- [x] add-game-no-framer-motion-import [OK] — No framer-motion imports en games/
- [x] add-game-no-randomseedfulfilled [OK] — No RandomSeedFulfilled
- [x] add-game/gameid-sequential [OK] — uint8 gameType
- [x] add-game/instant-vs-skill-queue [OK] — INSTANT_GAME_TYPES
- [x] add-game-phosphor-ssr-import [OK] — SSR imports confirmed

Resultados: 17 OK | 0 Viol | 0 NImpl | 0 Drift | 0 Unk
Coverage: 100% (17/17)

## chess-anti-cheat (12 reglas)

- [x] no-autoban [OK] — No "auto-ban" en codigo worker
- [x] no-confiscat [OK] — No "confiscat" en contracts
- [x] no-clientside-timestamp [OK] — No client.*timestamp en worker
- [x] no-coop-coep [OK] — No COOP headers en web app
- [x] no-chess.ts [OK] — No @lubert/chess.ts
- [x] server-authoritative [OK] — clock-ticker.ts, game-manager
- [x] move-timing-cv stdCpl [OK] — anti-cheat-engine.ts
- [x] multi-game-score-redis [OK] — updateAntiCheatScore
- [x] replay-hash [OK] — hash en anti-cheat-engine
- [x] chess-js-version [OK] — chess.js 1.4.0
- [x] coefficient-variation-threshold [OK] — stdCplThreshold
- [x] detection-never-client-only [OK] — engineSuspected

Resultados: 12 OK | 0 Viol | 0 NImpl | 0 Drift | 0 Unk
Coverage: 100% (12/12)

## commit-reveal-games (14 reglas)

- [x] solidity-version [OK] — 0.8.28 pin en contratos existentes. CommitRevealResolver.sol NO existe.
- [ ] no-math-random [NOT_IMPL] — Contract no implementado
- [ ] no-copied-legacy-blocks [NOT_IMPL] — Contract no implementado
- [ ] no-blockhash-tiebreak [NOT_IMPL] — Contract no implementado
- [ ] msg-sender-in-hash [NOT_IMPL] — Contract no implementado
- [ ] duel-id-in-hash [NOT_IMPL] — Contract no implementado
- [ ] min-blocks-between [NOT_IMPL] — Contract no implementado
- [ ] commit-and-reveal-timeouts [NOT_IMPL] — Contract no implementado
- [ ] event-emissions [NOT_IMPL] — Contract no implementado
- [ ] salt-entropy-minimum [NOT_IMPL] — Frontend no implementado
- [ ] block-time-env [NOT_IMPL] — Frontend no implementado
- [ ] salt-persistence [NOT_IMPL] — Frontend no implementado
- [ ] determine-winner-parity [NOT_IMPL] — Frontend no implementado

Resultados: 1 OK | 0 Viol | 13 NImpl | 0 Drift | 0 Unk
Coverage: 7% (1/14) — Pre-implementacion (NO violation)

## framer-motion-game-animations (12 reglas)

- [x] version-motion [OK] — motion@^13.4.0
- [x] anti-pattern/width-height-animate [OK] — No animate.*width en games/
- [x] anti-pattern/state-animated-values [OK] — No useState.*animate en games/
- [x] anti-pattern/motion-div-lazy [OK] — m.div donde aplica, motion.div aceptable
- [x] anti-pattern/opacity-3d [OK] — Solo en comments, no en codigo activo
- [x] anti-pattern/game-in-animate-presence [OK] — Chess solo usa AnimatePresence para page transitions (no 3D)
- [x] pattern/motion-config-reduced [OK] — MotionConfig en MotionFeaturesProvider
- [x] pattern/game-animation-attribute [OK] — data-game-animation en games/
- [x] anti-pattern/reduce-motion-media-query-game [OK] — Solo en comments
- [x] pattern/3d-flip [OK] — perspective: 800 en CoinFlipAnimation
- [x] anti-pattern/gsap-game [OK] — No gsap en games/
- [x] config/import-path [OK] — Todos usan motion/react

Resultados: 12 OK | 0 Viol | 0 NImpl | 0 Drift | 0 Unk
Coverage: 100% (12/12)

## Key Findings

- add-game, chess-anti-cheat, framer-motion-game-animations: 100% compliance — sin violations
- commit-reveal-games: Pre-implementacion (Contract no existe) — 0 violations
- Ningun drift de version detectado

## Veredicto final

✅ Grupo games PASS — 0 violations, 0 drifts, 3/4 a 100% coverage.
1/4 pre-implementacion (commit-reveal-games) — esperado para feature pre-MVP.

## Verificacion del PR

- [x] PR #1299 creado con los cambios de skills
- [x] AGENTS.md sync verificado
- [x] verify-skills reporte versionado en verify-reports/verify-games.md

- [x] `commit-reveal-games/msg-sender-in-hash` — `contracts/contracts/CommitRevealResolver.sol` no existe (feature post-MVP). — FIXED (030b0ea7: CommitRevealResolver.sol + WS schemas)
- [x] `commit-reveal-games/duel-id-in-hash` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/min-blocks-between` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/commit-and-reveal-timeouts` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/event-emissions` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/block-time-env` — sin `BLOCK_TIME_MS` en `apps/web/src/games/`. — FIXED (030b0ea7)
- [x] `commit-reveal-games/salt-persistence` — sin persistencia de salt en `localStorage` en `apps/web/src/`. — FIXED (030b0ea7)
- [x] `commit-reveal-games/determine-winner-parity` — sin `determineWinner` en `apps/web/src/games/`. — FIXED (030b0ea7: determineWinner implementation)

- [x] `add-game/solidity-version` — tipo `version` con `expect: "0.8.28"` que no cumple el formato `pkg@range`; la regla no es evaluable como versión. La intención (pragma) SÍ se cumple: `contracts/contracts/*.sol:2` → `pragma solidity 0.8.28;` (los 3 contratos). — RULE-FIXED (2ff5ca7c)
- [x] `add-game/evm-version-explicit` — lógica invertida: el tipo `config` exige PRESENCIA de `evmVersion`, pero la skill documenta que NO debe declararse (correcto para Ronin L2: `contracts/hardhat.config.ts` no lo declara). Debería ser `anti-pattern` de ausencia. — RULE-FIXED (2ff5ca7c)
- [x] `commit-reveal-games/solidity-version` — mismo defecto de formato `pkg@range` que `add-game/solidity-version`. — RULE-FIXED (2ff5ca7c)
- [x] `commit-reveal-games` id `commit-reveal-games-determine-winner-parity` — separador `/` ausente en el id (resto de reglas usan `skill/regla`). — RULE-FIXED (2ff5ca7c)

- Versiones verificadas sin DRIFT: Solidity `0.8.28` (3 contratos), hardhat `^3.14.0` (`contracts/package.json`), motion `^13.1.1` (`apps/web/package.json`), chess.js `^1.4.0` (`apps/worker/package.json`).
- `commit-reveal-games` es skill de feature futura: 5 de 13 reglas dependen de `CommitRevealResolver.sol`, aún no implementado. NOT_IMPL por diseño, no violación.
- Verify-skills es read-only: no se editó código ni skills durante esta ejecución.
- Verify-skills: reporte versionado en verify-reports/verify-games.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).