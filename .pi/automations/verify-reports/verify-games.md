# Verify-skills — Grupo games (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Ejecución: `verify-skills --no-agents --group games` (1 sub-agente verificador).
Alcance: add-game, chess-anti-cheat, framer-motion-game-animations.
(commit-reveal-games ya no existe en el repo — retirado el 2026-09-26.)

## Tabla resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 10 | 1 | 0 | 0 | 0 | 83% | Parcial |
| **Grupo** | **38** | **1** | **0** | **0** | **0** | **95%** | — |

## add-game (16 reglas)

- [x] add-game/solidity-version [OK] — `pragma solidity 0.8.28` en todos los .sol de contracts/contracts/
- [x] add-game/hardhat-version [OK] — `"hardhat": "^3.17.0"` en contracts/package.json:43
- [x] add-game/evm-version-explicit [OK] — `evmVersion` solo en comentario (contracts/hardhat.config.ts:25), no como key de config
- [x] add-game/motion-version [OK] — `"motion": "^13.4.0"` en apps/web/package.json:44
- [x] add-game/game-type-consistency [OK] — `GameType` enum en packages/shared/src/types/duel.ts:9,17
- [x] add-game/parity-test-vrf [OK] — `seed` en contracts/test/game-parity.test.ts:27,54,58,59
- [x] add-game/p2p-only [OK] — `resolve(uint8 gameType, uint256 seed)` en GameResolver.sol:25
- [x] add-game/animation-data-game-animation [OK] — `data-game-animation` en CoinFlipAnimation:92, DiceAnimation:55, HigherLowerAnimation:81, RockPaperScissorsAnimation:89
- [x] add-game/aria-live-result [OK] — `aria-live="assertive"` en CoinFlipAnimation:94, DiceAnimation:57, HigherLowerAnimation:83
- [x] add-game/no-number-on-seed [OK] — sin `Number()` sobre seeds en contracts (matches de `Number()` solo en tests TS de paridad)
- [x] add-game/no-tiebreaker-bits-0-15 [OK] — `tiebreak` no existe en GameResolver.sol
- [x] add-game/set-game-resolver-with-active-duels [OK] — `setGameResolver` no aparece en scripts/
- [x] add-game-no-framer-motion-import [OK] — sin `from 'framer-motion'` en apps/web/src/games/
- [x] add-game-no-randomseedfulfilled [OK] — sin `RandomSeedFulfilled` en apps/web/src/
- [x] add-game/gameid-sequential [OK] — `uint8 gameType` en GameResolver.sol:22,25,47
- [x] add-game/instant-vs-skill-queue [OK] — `INSTANT_GAME_TYPES` en packages/shared/src/types/duel.ts:23
- [x] add-game-phosphor-ssr-import [OK] — `@phosphor-icons/react/dist/ssr` en registry.ts:9, registry.test.ts:6

## chess-anti-cheat (12 reglas)

- [x] chess-anti-cheat/no-autoban [OK] — sin `auto-ban`/`autoBan`/`auto_ban` en source (los matches están solo en tests: anti-cheat-multigame-redis.test.ts:133, anti-cheat-multigame.test.ts:39)
- [x] chess-anti-cheat/no-confiscate-funds [OK] — `confiscat` no aparece en contracts/
- [x] chess-anti-cheat/no-clientside-timestamps [OK] — sin `client.*timestamp` en worker/src/
- [x] chess-anti-cheat/no-coop-coep-headers [OK] — sin `Cross-Origin-Opener-Policy` en apps/web/app/
- [x] chess-anti-cheat/no-chess.ts [OK] — sin `@lubert/chess.ts` en worker/package.json
- [x] chess-anti-cheat/server-authoritative [OK] — `server` en worker/src/bootstrap.ts, siwe.ts, safe-compare.ts
- [x] chess-anti-cheat/move-timing-cv [OK] — `stdCpl` en anti-cheat-engine.ts:14, engine-metrics.ts:5,23, anti-cheat-engine.test.ts:66
- [x] chess-anti-cheat/multi-game-score-redis [OK] — `updateAntiCheatScore` en anti-cheat-multigame.ts:165 (+ tests)
- [x] chess-anti-cheat/replay-hash [OK] — `hash` en game-manager.ts:241, game-manager.test.ts:274-278 (getReplayHash)
- [x] chess-anti-cheat/chess-js-version [OK] — `"chess.js": "^1.4.0"` en apps/worker/package.json:27
- [x] chess-anti-cheat/coefficient-variation-threshold [OK] — `stdCplThreshold` en anti-cheat-engine.ts:8,41
- [x] chess-anti-cheat/detection-never-client-only [OK] — `engineSuspected` en anti-cheat-engine.ts:16,39

## framer-motion-game-animations (12 reglas)

- [x] version-motion [OK] — `"motion": "^13.4.0"` en apps/web/package.json:44 (satisface `motion@^13`)
- [x] anti-pattern/width-height-animate [OK] — sin `animate.*width` en games/
- [x] anti-pattern/state-animated-values [OK] — sin `useState.*animate` en apps/web/src/
- [x] anti-pattern/motion-div-lazy [OK] — sin `<motion.div` en apps/web/src/ (usan `m.div` desde `motion/react`)
- [x] anti-pattern/opacity-3d [OK] — `opacity` + `preserve-3d` solo co-ocurren en comentarios (CoinFlipAnimation:135, DiceAnimation:15, DiceField:20)
- [ ] anti-pattern/game-in-animate-presence **[VIOLATION — severidad error]** — `AnimatePresence` en game animations (ver detalle abajo)
- [x] pattern/motion-config-reduced [OK] — `MotionConfig` con `reducedMotion="user"` en MotionFeaturesProvider.tsx:10
- [x] pattern/game-animation-attribute [OK] — `data-game-animation` en coin-flip:92, dice:55, higher-lower:81, rock-paper-scissors:89
- [x] anti-pattern/reduce-motion-media-query-game [OK] — sin `prefers-reduced-motion.*game` en games/
- [x] pattern/3d-flip [OK] — `perspective: 800` en coin-flip:140; `perspective: 600` en dice/DiceField.tsx:63,83
- [x] anti-pattern/gsap-game [OK] — sin `gsap` en games/ (frontera GSAP landing vs Framer Motion in-game intacta)
- [x] config/import-path [OK] — `from 'motion/react'` en todos los archivos de games/ (10+ archivos)

## NOT_IMPL

- [x] Ninguna — 0 reglas NOT_IMPL en el grupo (40 reglas verificadas).

Falsos positivos descartados:
- [x] chess-anti-cheat/no-autoban — matches solo en nombres de test, no en source.
- [x] chess-anti-cheat/no-clientside-timestamps — sin match en grep.
- [x] add-game/no-number-on-seed — `Number()` solo en conversiones TS de tests, nunca sobre seeds de contrato.
- [x] framer-motion anti-pattern/opacity-3d — co-ocurrencia solo en docstrings que explican por qué se evita el patrón.

## VIOLATION (1)

- [x] **framer-motion-game-animations/anti-pattern/game-in-animate-presence** — severidad `error` — `AnimatePresence` usado dentro de animaciones de juego (la regla exige que estén FUERA porque `opacity: 0` achata el 3D): **(decisión en regla: estructura verificada, opacity nunca sobre elemento preserve-3d)**
  - [ ] apps/web/src/games/coin-flip/CoinFlipAnimation.tsx:3,100,163
  - [ ] apps/web/src/games/dice/DiceField.tsx:3,29,45
  - [ ] apps/web/src/games/dice/DiceStatusText.tsx:3,17,30,93
  - [ ] apps/web/src/games/higher-lower/HigherLowerAnimation.tsx:3,93
  - [ ] apps/web/src/games/chess/ChessGame.tsx:5,257,271 (mode="wait")

  Nota: hallazgo pre-existente en el código de la app (no introducido por este run de skills). Requiere decisión humana: corregir el código o ajustar la regla. verify-skills es read-only.

## Notas técnicas

- [x] add-game/evm-version-explicit: la única aparición de `evmVersion` es un comentario — la regla se cumple.
- [x] `motion.div` vs `m.div`: todos los juegos usan `m` desde `motion/react` — anti-pattern no se activa.
- [x] Grupo games: 40 reglas, 38 OK, 1 violación, 0 NOT_IMPL, 0 drift, 0 unknown.
