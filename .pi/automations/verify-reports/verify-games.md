# Verify-skills — Grupo games (2026-11-17)

Alcance: las 3 skills del grupo `games` — `add-game`, `chess-anti-cheat`,
`framer-motion-game-animations`. 46 reglas machine-checkable en total.

Método: `verify-skills --no-agents --group games` más evaluación de
`references/rules.yaml` con `node scripts/skills/check-rules.mjs` y
verificación cruzada de cada `expect` contra el código real del repo.

## Resumen

| Skill | Reglas | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|--------|----|------|-------|-------|-----|----------|--------|
| add-game | 22 | 22 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 12 | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 12 | 9 | 0 | 0 | 0 | 3 | 75% | Completo, con 3 reglas mal tipadas |

## NOT_IMPL

Ninguna. Toda regla de tipo `pattern` y `config` tiene su patrón presente en el
código real.

## VIOLATION

Ninguna violación real de código. Las tres reglas de
`framer-motion-game-animations` que marcarían hallazgo son defectos de la regla,
no del código (ver sección siguiente).

## DRIFT

Ninguno. Versiones declaradas y reales coinciden:

- [x] `solidity 0.8.38`
- [x] `hardhat ^3.21.2`
- [x] `rocketh ^0.26.2`
- [x] `motion ^14.8.0` (npm latest 14.14.0)
- [x] `chess.js ^1.4.0`

## Coherencia código ↔ skill, por skill

### add-game (22/22)

- [x] `game-type-consistency`: `GameType`, `KNOWN_GAME_TYPE_VALUES`,
      `GamePlugin`, `GamePluginRegistry` y `GameResolver.sol` coherentes
- [x] `distinct-pair-pattern`: `_distinctPair` en `GameResolver.sol` y
      `distinctPair` en `game-plugin.ts`
- [x] `parity-test-vrf`: `contracts/test/game-parity.test.ts` cubre
      `seed`/`resolve`/`getAssignment`
- [x] `p2p-only`: `resolve()` solo atiende 0, 1, 2, 5 — todos P2P
- [x] `animation-data-game-animation` y `aria-live-result` en los cuatro juegos
- [x] `no-framer-motion-import`: cero imports desde `framer-motion`
- [x] `no-randomseedfulfilled`: el código usa `RandomnessFulfilled`
- [x] `set-game-resolver-with-active-duels`: no aparece en `scripts/`
- [x] `no-number-on-seed`: sin `Number()` sobre el seed en contratos

### chess-anti-cheat (12/12)

- [x] `no-autoban`: las 4 apariciones de `auto-ban` son descripciones de test,
      un comentario y un hint string — ninguna es lógica de sanción
- [x] `no-confiscate-funds`: sin `confiscat` en contratos
- [x] `server-authoritative` en `game-manager.ts`, `clock-ticker.ts`,
      `game-resolution.ts`
- [x] `move-timing-cv`: `stdCpl` en `engine-analysis-queue.ts`,
      `engine-metrics.ts`
- [x] `multi-game-score-redis`: `updateAntiCheatScore` en
      `anti-cheat-multigame.ts`
- [x] `replay-hash`: `computeReplayHash(replayLog)` en `resolver.ts`
- [x] `no-coop-coep-headers`, `no-clientside-timestamps`, `no-chess.ts`

### framer-motion-game-animations (9/12)

- [x] `version-motion`: `^14.8.0` cumple `@^14`
- [x] `config/import-path`: todos los imports son `from 'motion/react'`
- [x] `pattern/motion-config-reduced`: `MotionConfig reducedMotion="user"` en
      `MotionFeaturesProvider.tsx`
- [x] `pattern/game-animation-attribute`: `data-game-animation` en los cuatro
      juegos
- [x] `pattern/3d-flip`: `perspective` propio en `CoinFlipAnimation.tsx` (800) y
      `DiceField.tsx` (600)
- [x] `anti-pattern/gsap-game`: sin `gsap` en `games/`, `duels/`, `lobby/`
- [x] `anti-pattern/reduce-motion-media-query-game`: el código usa
      `dataset.reduceMotion`, no `matchMedia` en juegos
- [x] `width-height-animate` y `state-animated-values`: sin coincidencias

## Defectos de `rules.yaml` detectados (no del código)

Tres reglas de `framer-motion-game-animations` declaran `type: anti-pattern`
pero su `expect` es un patrón que el código correctamente SÍ contiene, o su
regex es más ancha que la intención que describe:

- [ ] `anti-pattern/motion-div-lazy` — `expect: "motion.div"` como anti-pattern.
      Requiere decidir qué prohíbe exactamente (¿el import de `motion.div`, el
      uso fuera de `LazyMotion`) antes de tocar la regla.
- [ ] `anti-pattern/game-in-animate-presence` — `expect: "AnimatePresence"`
      como anti-pattern marcaría estructura segura: el repo lo usa envolviendo
      contenedores externos de feedback, con los hijos 3D fuera. Necesita un
      regex que apunte al caso peligroso, no a la etiqueta.
- [ ] `anti-pattern/opacity-3d` — `opacity.*preserve-3d` coincide con tres
      comentarios que explican justamente por qué NO se debe combinar. Ningún
      elemento real combina `opacity < 1` con `preserve-3d`.

Corregidas en este run (dos, inequívocas por su propia descripción "MUST use"):

- [x] `add-game-no-distinct-pair`: `anti-pattern` → `pattern`
- [x] `add-game-skill-draw-no-refund`: `anti-pattern` → `pattern`

Nota: `add-game-no-distinct-pair` duplica el alcance de
`add-game/distinct-pair-pattern`; la duplicación es preexistente y no se tocó
en este run.

## Sin verificar

- Reglas de tipo `llm-eval`, `convention` o `n/a`: ninguna existe en este grupo.
