# Verify-skills — Grupo games (2026-11-10)

Verificación de las 3 skills del grupo `games` contra el código real del monorepo,
ejecutada al cierre del refresh semanal `update-skills --deep --group games`
(PR #1650). `verify-skills` es read-only: ningún hallazgo de este reporte se
corrigió aquí.

## Resolución (2026-11-10, rama `feat/verify-games-remediation`)

Los cuatro hallazgos se cerraron al comprobarlos contra el código y los ADR. Dos
resultaron ser defectos de las reglas, no del producto.

- [x] `add-game/evm-version-explicit` — la regla era un anti-pattern que prohibía
      `evmVersion`; ADR-0028 fija `'prague'` a propósito. Ahora es un `pattern` que
      lo exige explícitamente.
- [x] `add-game/phosphor-ssr-import` — los dos archivos señalados son `'use client'`,
      donde el entry `/dist/ssr` (que es de Server Components) sería el error
      contrario. Sustituida por `add-game-phosphor-only`, que prohíbe librerías de
      iconos ajenas, y la guía de entrypoints pasa a la prosa del SKILL.md.
- [x] `add-game/motion-version` — target corregido a `apps/web/package.json`, donde
      vive `motion@^14` en este workspace pnpm.
- [x] `chess-anti-cheat/replay-hash` — falso negativo del verificador: el hash ya se
      calcula en `apps/worker/src/chess/resolver.ts:220` (`computeReplayHash` con
      `keccak256`). La regla buscaba la cadena `hash` en minúsculas y el símbolo real
      es `computeReplayHash`; ahora exige el símbolo real y sube a `error`.

Evidencia: `node scripts/skills/check-rules.mjs` lista las cuatro reglas como
vigentes (ninguna aparece como STALE) y `validate:skills` sigue en OK.

También cerrado en la misma rama, fuera de este reporte: `effect` pasó de
`4.0.0-rc.115` a `4.1.2` estable (ADR-0009 fija esa revisión) y ADR-0032 planifica
la migración a wagmi v3 en fases.

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| add-game | 18 | 2 | 1 | 0 | 0 | 85% | Violation |
| chess-anti-cheat | 11 | 0 | 1 | 0 | 0 | 92% | Parcial |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 41 reglas OK, 2 violaciones, 2 no implementadas, 0 drift.

## Violaciones (requieren decisión)

- [ ] `add-game/evm-version-explicit` — `contracts/hardhat.config.ts:34` declara
      `evmVersion: 'prague'`. La skill lo lista como anti-pattern ("not needed"),
      pero el repo lo fija explícitamente y el ADR-0028 lo respalda. Acción:
      corregir la skill (una `evmVersion` explícita sí es la decisión del
      proyecto) en lugar de tocar el config. Severidad: error.
- [ ] `add-game/phosphor-ssr-import` — import desde `@phosphor-icons/react` sin
      `/dist/ssr` en `apps/web/src/games/chess/ChessControls.tsx:3` y
      `apps/web/src/games/pong/PongForfeitButton.tsx:3`. La skill exige el
      sub-path SSR para RSC. Acción: migrar los dos imports. Severidad: error.

## No implementadas

- [ ] `add-game/motion-version` — el target de la regla apunta a `package.json`
      (raíz) pero en el monorepo `motion` vive en `apps/web/package.json`
      (`^14.8.0`). Acción: corregir el `target` de la regla a
      `apps/web/package.json`. La versión real sí cumple `motion@^14`.
- [ ] `chess-anti-cheat/replay-hash` — no existe implementación de replay hash
      on-chain para ajedrez en el worker (`apps/worker/src/chess/`). Es un
      pendiente de producto, no un defecto de la skill.

## Verificadas conformes

- [x] `add-game` — 18 reglas OK: `pragma solidity 0.8.38` en los 5 contratos,
      `hardhat ^3.21.2` en `contracts/package.json`, paridad GamePlugin ↔
      GameResolver (`contracts/test/game-parity.test.ts`), `INSTANT_GAME_TYPES`,
      `SKILL_GAME_TYPE`, `data-game-animation` y `aria-live` en las 4 animaciones
      instantáneas, y ausencia de los anti-patterns (`Number()` sobre seed,
      `RandomSeedFulfilled`, `setGameResolver` con duelos activos,
      `framer-motion` legacy).
- [x] `chess-anti-cheat` — 11 reglas OK: sin auto-ban (la cadena solo aparece en
      tests y comentarios que documentan que no ocurre), sin confiscación de
      fondos, sin timestamps de cliente, motor autoritativo en servidor,
      `stdCpl`/`stdCplThreshold` en `engine-metrics.ts`, score multi-partida en
      Redis (`anti-cheat-multigame.ts`), `chess.js ^1.4.0`.
- [x] `framer-motion-game-animations` — 12/12 reglas OK: `motion@^14.8.0` en
      `apps/web/package.json`, imports desde `motion/react` en las 7 animaciones,
      `MotionConfig reducedMotion="user"` en `MotionFeaturesProvider.tsx`,
      `data-game-animation` presente, transforms 3D fuera de `AnimatePresence`,
      `perspective: 800` + `backface-visibility: hidden`, sin `gsap` en juegos.

## Notas del verificador

- `chess-anti-cheat/no-autoban` es un falso positivo mecánico de la comprobación
  por texto: "auto-ban" aparece únicamente en nombres de test y en comentarios
  que afirman que no existe auto-ban. Se clasifica OK.
- Sin drift de versiones en las 3 skills: las versiones declaradas coinciden con
  `contracts/package.json`, `apps/web/package.json` y `apps/worker/package.json`.
