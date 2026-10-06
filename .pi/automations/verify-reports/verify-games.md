# Verify-skills — Grupo games (2026-10-06)

Run post-PR #1396 (commit 05479169, deep refresh 2026-10-06). Verificador: 1 sub-agente read-only (verify-skills --no-agents).

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 14 | 0 | 0 | 1 | 0 | 93% | Parcial (drift en rules.yaml, no en código) |
| chess-anti-cheat | 8 | 0 | 3 | 0 | 0 | 73% | Parcial (pre-implementación legítima) |
| framer-motion-game-animations | 10 | 0 | 0 | 1 | 1 | 91% | Parcial (falso positivo de grep) |

## Resultados verificados

- [x] add-game: 14 reglas OK — pragma 0.8.28 en 4 contratos (GameResolver.sol:2, CryptoDuelsVault.sol:2, CryptoDuelsVaultAdmin.sol:2, CryptoDuelsVaultSkill.sol:2), hardhat ^3.17 (contracts/package.json:43), GameType/INSTANT_GAME_TYPES en packages/shared/src/types/duel.ts, parity test VRF en contracts/test/game-parity.test.ts, data-game-animation + aria-live en las 4 animaciones de juego, sin `Number()` en seed, sin `RandomSeedFulfilled`, sin imports `framer-motion` en apps/web/src/games/
- [x] add-game DRIFT (regla `motion-version`): `expect: "motion"` sin formato `@range` en references/rules.yaml — el código cumple la intención (`apps/web/package.json:47` tiene `"motion": "^13.4.0"`). Pendiente: corregir formato del target en un refresh futuro
- [x] chess-anti-cheat: 8 reglas OK — sin auto-ban (solo en nombres de test), sin confiscación de fondos, server-authoritative (game-manager.ts:2), updateAntiCheatScore (anti-cheat-multigame.ts:93), replayHash (game-manager.ts:241), chess.js ^1.4.0
- [x] chess-anti-cheat NOT_IMPL x3 (pre-implementación legítima, no violación): `move-timing-cv` (sin stdCpl/engine-metrics en apps/worker/src/chess/), `coefficient-variation-threshold` (sin stdCplThreshold/EngineDetectionConfig), `detection-never-client-only` (sin engineSuspected; existe suspectCount genérico en anti-cheat-multigame.ts)
- [x] framer-motion-game-animations: 10 reglas OK — motion ^13.4.0 (apps/web/package.json:47), sin animate de width/height, `m.div` lazy en lugar de `motion.div`, MotionConfig reducedMotion="user" (MotionFeaturesProvider.tsx:10), 3D flip correcto (perspective CoinFlipAnimation.tsx:140, backface-visibility CoinVisual.tsx:43/DiceVisual.tsx:42, preserve-3d CoinVisual.tsx:40/DiceVisual.tsx:37), imports `motion/react` en 26+ archivos, sin gsap en juegos
- [x] framer-motion DRIFT (regla `game-in-animate-presence`): falso positivo de grep — AnimatePresence solo envuelve feedback/status text; elementos 3D con preserve-3d son hermanos sin opacidad en ancestor (note del rules.yaml ya documenta "repo safe structure"); requiere análisis DOM, no grep

## Conclusiones

- [x] 0 violaciones reales en el grupo games
- [x] 3 NOT_IMPL en chess-anti-cheat = detección de motor aún no implementada (documentación anticipa implementación futura; backlog, no defecto del refresh)
- [x] 2 DRIFT benignos (formato rules.yaml de add-game; falso positivo grep de framer-motion)
- [ ] Follow-up (opcional, fuera de este PR): corregir formato `@range` de `add-game/motion-version` en references/rules.yaml
