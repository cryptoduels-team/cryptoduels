# Verify-skills — Grupo games (2026-11-24)

Reporte versionado, Fase 6.1 de `.pi/automations/update-skills-games.md`. Verificación read-only (sub-agente verify Skills, --no-agents) contra el código real.

## Modo de ejecución

- [x] Modo degradado: node_modules no disponible al momento de la verificación → verificación manual read/grep directo de cada `references/rules.yaml` contra el código real. Cobertura complete (el núcleo mecánico de verify-skills es read/grep); llm-eval por sub-agente no ejecutado (la única regla con nota estructural, `game-in-animate-presence`, se evaluó inline).

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 22 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

**Total grupo games: 47/47 reglas OK · 0 Violation · 0 NOT_IMPL · 0 Drift · 0 Unknown**

## Regla nueva de este run

- [x] `chess-anti-cheat/react-chessboard-version` (config, warn, target `apps/web/package.json`): `apps/web/package.json` declara `"react-chessboard": "^5.12.1"` — coincide con `expect 'react-chessboard.*5\.12'`. La última 5.12.4 (2026-11-22, bug fix #238) cae dentro del rango. Worker no depende de la lib (solo `chess.js ^1.4.0`) — descripción de la regla coherente.
- [x] `chess-anti-cheat/chess-js-version` sigue verificando `apps/worker/package.json` → `chess.js ^1.4.0` presente.

## NOT_IMPL (verificados contra código real)

- [x] Ninguno. Las 47 reglas tienen evidencia de implementación.

## VIOLATION

- [x] Ninguna real. Falsos positivos descartados con evidencia:
  - [x] `add-game/set-game-resolver-with-active-duels`: único hit en `.ts` es string literal de log (`contracts/scripts/post-deploy/transfer-ownership.ts:190`), sin llamadas en `scripts/`.
  - [x] `chess-anti-cheat/no-autoban`: 4 hits, todos negaciones que codifican la regla (`engine-metrics.ts:145`, `engine-detection-wiring.ts:234`, `anti-cheat-multigame.test.ts:39`, `anti-cheat-multigame-redis.test.ts:133`).
  - [x] `framer-motion/anti-pattern/motion-div-lazy`: `motion.div` solo en comentarios (`CoinVisual.tsx:12`, `DiceVisual.tsx:8`); el código usa `m` desde `motion/react`.
  - [x] `framer-motion/anti-pattern/gsap-game`: hits de `gsap` solo en `landing/` (`StatsCounter.tsx:4` etc.); 0 en `games/`, `duels/`, `lobby/`.

## Evidencia clave por regla

- [x] `add-game/solidity-version`: `contracts/contracts/GameResolver.sol:2` (`pragma solidity 0.8.38`) y todos los top-level `.sol`.
- [x] `add-game/hardhat/rocketh/evm`: `contracts/package.json` (`hardhat ^3.21.2`, `rocketh ^0.26.2`); `contracts/hardhat.config.ts:34` (`evmVersion: 'prague'`).
- [x] `add-game/parity-test-vrf`: `contracts/test/game-parity.test.ts:59,77,223` (200 seeds fuzz).
- [x] `add-game/aria-live + data-game-animation`: `CoinFlipAnimation.tsx:109,111`, `DiceAnimation.tsx:55,57`, `HigherLowerAnimation.tsx:51,53`, `RockPaperScissorsAnimation.tsx:66,68`.
- [x] `add-game/distinctPair`: `GameResolver.sol:55,96,116,125,141,153`.
- [x] `add-game/SKILL_GAME_TYPE`: `packages/shared/src/schemas/ws-messages.ts:37`; `INSTANT_GAME_TYPES` en `types/duel.ts:27`.
- [x] `chess/replay-hash`: `apps/worker/src/chess/resolver.ts:141` (`computeReplayHash(result.replayLog)`), def `:226`.
- [x] `chess/stdCpl/engineSuspected`: `apps/worker/src/chess/domain/engine-metrics.ts:126,166,187`; wiring `engine-detection-wiring.ts:110`.
- [x] `chess/multi-game`: `apps/worker/src/chess/anti-cheat-multigame.ts:165` (`updateAntiCheatScore`).
- [x] `framer/motion-config`: `apps/web/src/shared/providers/MotionFeaturesProvider.tsx:10` (`<MotionConfig reducedMotion="user">`).
- [x] `framer/3d-flip`: `CoinFlipAnimation.tsx:161` (`perspective: 800`); `DiceField.tsx:69,89` (`perspective: 600`).
- [x] `framer/import-path`: `motion/react` en ~40 imports (games/, duels/, lobby/, matchmaking/…).

## Estructura

- [x] Sin skills huerfanas: las 3 del grupo games están en `groups.yaml`.

## Pendientes para próximos runs

- [ ] Eje de estándares de detección anti-cheat (publicaciones Lichess/Chess.com de 2026): no verificable esta ejecución (motores de búsqueda degradados) — sin claims escritos en la skill.
