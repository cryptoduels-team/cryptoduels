# Verify-skills — Grupo games (2026-12-01)

Reporte versionado, Fase 6.1 de `.pi/automations/update-skills-games.md`. Verificación read-only (sub-agente Verify Skills, `verify-skills --no-agents`, modo normal sobre `references/rules.yaml`) contra el código real del worktree de este run.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 22 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

**Total: 47/47 reglas OK · 0 Violation · 0 NOT_IMPL · 0 Drift · 0 Unknown · exit code 0.**

## Hallazgos abiertos

- [ ] `framer-motion-game-animations/anti-pattern/game-in-animate-presence` (minor) — `apps/web/src/games/**` — la regla pasa (estructura safe vigente) pero su `note` cita líneas desactualizadas (`CoinFlipAnimation.tsx:100` → hoy 3/78; `DiceField.tsx:29` → hoy 3; `ChessGame.tsx:257` → hoy 5). Refrescar los refs de línea del note en el próximo update de la skill.

## Traspasado desde el run anterior (2026-11-24)

- [x] Eje de estándares de detección anti-cheat (publicaciones Lichess/Chess.com de 2026) — RESUELTO: el research de familia chess de este run (2026-12-01) ejecutó la búsqueda web con motores activos: sin nuevas recomendaciones oficiales de detección (FIDE/Lichess/Chess.com), sin claims escritos en la skill. Residuo conocido: el blog de Chess.com sigue detrás de 403 Cloudflare (fuente no primaria alcanzable); no hay regla ni claim que dependa de él.

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (evaluated 958 | stale 0 | unresolved 0 | skipped 962). Solo cuenta lo que estaba verde en el run anterior: nada se volvió STALE.

## Evidencia de falsos positivos descartados (este run)

- [x] `chess-anti-cheat/no-autoban`: 4 hits, todos negaciones/código que codifica la regla (`engine-detection-wiring.ts:234`, `engine-metrics.ts:145`, tests `anti-cheat-multigame*.test.ts`). Sin implementación de auto-ban.
- [x] `framer/motion-div-lazy`: `motion.div` solo en JSDoc que documenta que NO se usa (`CoinVisual.tsx:12`, `DiceVisual.tsx:8`); código usa `m` de `motion/react`.
- [x] `framer/gsap-game`: hits de `gsap` solo en `src/landing/` (permitido); cero en `games/`, `duels/`, `lobby/`.
- [x] `framer/game-in-animate-presence`: 12+ instancias, todas envolviendo contenedores sin 3D; los transforms 3D viven en hijos con perspective independiente (`CoinFlipAnimation.tsx:161`, `DiceField.tsx:69,89`). Coincide con el `note` de la regla.

## Evidencia clave (este run)

- [x] `add-game/solidity-version`: `pragma solidity 0.8.38` en los 14 contratos propios (`GameResolver.sol:2` et al.); `vendor/VRF.sol:11` usa `^0.8.0` (vendor upstream, fuera de target).
- [x] `add-game` toolchain: `hardhat ^3.21.2`, `rocketh ^0.26.2` (`contracts/package.json`); `evmVersion: 'prague'` (`hardhat.config.ts:34`); `motion ^14.8.0` (`apps/web/package.json`).
- [x] `add-game/distinctPair`: `GameResolver.sol:55,96,116,125,141,153`; `resolveSkillDraw` (`CryptoDuelsVaultSkill.sol:270`); parity con seeds reales (`contracts/test/game-parity.test.ts`).
- [x] `add-game` frontend: `data-game-animation` + `aria-live="assertive"` en los 4 juegos VRF; `SKILL_GAME_TYPE` (`packages/shared/src/schemas/ws-messages.ts:37`); `INSTANT_GAME_TYPES` (`packages/shared/src/types/duel.ts:27`).
- [x] `chess/replay-hash`: `apps/worker/src/chess/resolver.ts:141,226` (`computeReplayHash`).
- [x] `chess/stdCpl/engineSuspected/multi-game`: `engine-metrics.ts:39,126,166,187`; `anti-cheat-multigame.ts:165` (`updateAntiCheatScore`); `engine-analysis.ts` (server-side).
- [x] `framer/motion-config`: `MotionConfig reducedMotion="user"` (`apps/web/src/shared/providers/MotionFeaturesProvider.tsx:10`); imports `motion/react` en ~40 archivos de producción.
