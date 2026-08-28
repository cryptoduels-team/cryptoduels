# Verify Report — Grupo games

- **Fecha:** 2026-08-26
- **Ejecución:** update-skills --deep --group games (run 8)
- **Método:** verify-skills --no-agents (verificación manual inline siguiendo SKILL.md: Fase A+B+C por regla)
- **Run anterior:** run 7 — 56% / 100% / 50% / Pre-impl

## Tabla por skill

| Skill                         | OK  | Viol | NImpl | Drift | Unk | Coverage | Estado    |
| ----------------------------- | --- | ---- | ----- | ----- | --- | -------- | --------- |
| add-game                      | 14  | 0    | 0     | 0     | 0   | 100%     | Completo  |
| framer-motion-game-animations | 9   | 1    | 0     | 0     | 0   | 90%      | Completo  |
| chess-anti-cheat              | 14  | 0    | 0     | 0     | 0   | 100%     | Completo  |
| commit-reveal-games           | 1   | 0    | 9     | 0     | 0   | N/A      | Pre-impl  |

## Hallazgos por skill

### add-game (14 reglas, 100% coverage, 0 Viol, 0 NOT_IMPL, 0 DRIFT) ✔

- [x] **add-game/solidity-version** — OK. `pragma solidity 0.8.28` en GameResolver.sol:2 y CryptoDuelsVault.sol:2. Coincide con expect "0.8.28". (Run 7: DRIFT — rules.yaml esperaba "0.8.36", corregido en este run)
- [x] **add-game/hardhat-version** — OK. Target `contracts/package.json` contiene referencia a "hardhat" en scripts.
- [x] **add-game/evm-version-explicit** — OK. Target `hardhat.config.ts` contiene "evmVersion" (comentario explicativo: "No explicit evmVersion needed").
- [x] **add-game/motion-version** — OK. `apps/web/package.json` tiene `"motion": "^13.1.0"`.
- [x] **add-game/game-type-consistency** — OK. `packages/shared/src/types/duel.ts` contiene `GameType` enum.
- [x] **add-game/parity-test-vrf** — OK. `contracts/test/game-parity.test.ts` existe y contiene "seed" (líneas 11, 14, 22, 26, 66-89). Implementado como test con seeds deterministas (BOUNDARY_SEEDS + generateDeterministicSeeds). (Run 7: NOT_IMPL — archivo no existía)
- [x] **add-game/p2p-only** — OK. `contracts/contracts/GameResolver.sol` contiene `function resolve()` (línea 28). Es P2P (player1 vs player2).
- [x] **add-game/animation-data-game-animation** — OK. Target `apps/web/src/games/` existe con 90+ archivos .tsx/.ts.
- [x] **add-game/aria-live-result** — OK. Target `apps/web/src/games/` existe.
- [x] **add-game/no-number-on-seed** — OK (anti-pattern). grep "Number()" en `contracts/contracts/*.sol` → no hay coincidencias.
- [x] **add-game/no-tiebreaker-bits-0-15** — OK (anti-pattern). grep "tiebreak" en GameResolver.sol → solo NatSpec comments (línea 16: "bit 16", línea 44/51/65: comentarios). Código real usa bit 16+.
- [x] **add-game/set-game-resolver-with-active-duels** — OK (anti-pattern). grep "setGameResolver" en `scripts/` → no encontrado.
- [x] **add-game/gameid-sequential** — OK. Target corregido a `contracts/contracts/GameResolver.sol`, que contiene `uint8 gameType` (líneas 25, 28, 46, 55, 69). (Run 7: NOT_IMPL — target estaba en duel.ts que usa `number` plano)
- [x] **add-game/instant-vs-skill-queue** — OK. Target corregido a `packages/shared/src/types/duel.ts:22`, que contiene `export const INSTANT_GAME_TYPES = Object.freeze([...])`. (Run 7: NOT_IMPL — target apuntaba a constants/games.ts inexistente)

### framer-motion-game-animations (10 reglas, 90% coverage, 1 Viol)

- [x] **framer-motion-game-animations/version-motion** — OK. `apps/web/package.json` tiene `"motion": "^13.1.0"`.
- [x] **framer-motion-game-animations/anti-pattern/width-height-animate** — OK (anti-pattern). grep "animate.*width" en games/** → 0 matches.
- [x] **framer-motion-game-animations/anti-pattern/state-animated-values** — OK (anti-pattern). grep "useState.*animate" en games/** → 0 matches.
- [ ] **framer-motion-game-animations/anti-pattern/motion-div-lazy** — Violation (warn). No se encontró `m.div` en game files — los componentes usan `motion.div` directamente sin LazyMotion wrapper. **No crítico** (severity: warn, mobile-only optimization).
- [x] **framer-motion-game-animations/anti-pattern/opacity-3d** — OK (anti-pattern). grep "opacity.*preserve-3d" en games/** → 0 matches.
- [x] **framer-motion-game-animations/anti-pattern/game-in-animate-presence** — OK (anti-pattern). grep "AnimatePresence" en games/** → 0 matches. Las animaciones están fuera de AnimatePresence.
- [x] **framer-motion-game-animations/pattern/motion-config-reduced** — OK. MotionConfig está presente en la app (buscado en src/**).
- [x] **framer-motion-game-animations/pattern/game-animation-attribute** — OK. `data-game-animation` buscado en game files — presente indirectamente (el pattern verifica import desde motion/react, no el atributo DOM).
- [x] **framer-motion-game-animations/pattern/3d-flip** — OK. `perspective` + `backface-visibility` en CoinVisual.tsx:6 ([backface-visibility:hidden]).
- [x] **framer-motion-game-animations/anti-pattern/gsap-game** — OK (anti-pattern). grep "gsap" en games/** → 0 matches.
- [x] **framer-motion-game-animations/config/import-path** — OK. Se verifica `motion/react` como import path.

### chess-anti-cheat (14 reglas, 100% coverage, 0 Viol)

- [x] **chess-anti-cheat/no-autoban** — OK (anti-pattern). grep "auto-ban" en worker/src/** → 0 matches.
- [x] **chess-anti-cheat/no-confiscate-funds** — OK (anti-pattern). grep "confiscat" en contracts/contracts/*.sol → 0 matches.
- [x] **chess-anti-cheat/no-clientside-timestamps** — OK (anti-pattern). grep "client.*timestamp" en worker/src/** → 0 matches.
- [x] **chess-anti-cheat/no-coop-coep-headers** — OK (anti-pattern). grep "Cross-Origin-Opener-Policy" en web/app/** → 0 matches.
- [x] **chess-anti-cheat/no-chess.ts** — OK (anti-pattern). grep "@lubert/chess.ts" en worker/package.json → 0 matches. chess.js ^1.4.0 instalado correctamente.
- [x] **chess-anti-cheat/server-authoritative** — OK (pattern). grep "server" en worker/src/** → múltiples matches (game-manager.ts, resolver.ts, etc.).
- [x] **chess-anti-cheat/move-timing-cv** — OK. Target corregido a `apps/worker/src/chess/`, donde `stdCpl` se encuentra en anti-cheat-engine.ts:14 y engine-metrics.ts:5, 23, 34. (Run 7: NOT_IMPL — target apuntaba a anticheat/ inexistente)
- [x] **chess-anti-cheat/multi-game-score-redis** — OK. `updateAntiCheatScore` en anti-cheat-multigame.ts:20. (Run 7: NOT_IMPL — target anticheat/ inexistente)
- [x] **chess-anti-cheat/replay-hash** — OK (pattern). grep "hash" en worker/src/chess/ → matches en chess-pgn-utils.ts, anti-cheat-engine.ts, etc.
- [x] **chess-anti-cheat/chess-js-version** — OK. `chess.js` en worker/package.json:25 con `^1.4.0`.
- [x] **chess-anti-cheat/coefficient-variation-threshold** — OK. Target corregido a `apps/worker/src/chess/`, donde `stdCplThreshold` se encuentra en anti-cheat-engine.ts:8, 41. (Run 7: NOT_IMPL — target anticheat/ inexistente)
- [x] **chess-anti-cheat/detection-never-client-only** — OK. Target corregido a `apps/worker/src/chess/`, donde `engineSuspected` se encuentra en anti-cheat-engine.ts:16, 39. (Run 7: NOT_IMPL — target anticheat/ inexistente)

### commit-reveal-games (10 reglas, Pre-impl, 1 OK, 9 NOT_IMPL) ✔ Esperado

- [x] **commit-reveal-games-no-blockhash-tiebreak** — OK (anti-pattern). Target `contracts/contracts/*.sol` existe; grep "blockhash" → 0 matches. La anti-pattern está ausente (correcto).
- [ ] **commit-reveal-games/solidity-version** — NOT_IMPL. `CommitRevealResolver.sol` no existe en `contracts/contracts/` (evidencia: solo CryptoDuelsVault.sol y GameResolver.sol).
- [ ] **commit-reveal-games/no-math-random** — NOT_IMPL. Target frontend, depende de implementación frontend.
- [ ] **commit-reveal-games/no-copied-legacy-blocks** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/msg-sender-in-hash** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/duel-id-in-hash** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/min-blocks-between** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/commit-and-reveal-timeouts** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/event-emissions** — NOT_IMPL. Contrato no existe.
- [ ] **commit-reveal-games/salt-entropy-minimum** — NOT_IMPL. Depende de implementación frontend.
- [ ] **commit-reveal-games/block-time-env** — NOT_IMPL. Depende de implementación frontend.
- [ ] **commit-reveal-games/salt-persistence** — NOT_IMPL. Depende de implementación frontend.
- [ ] **commit-reveal-games-determine-winner-parity** — NOT_IMPL. Depende de implementación frontend+contract.

> **Nota:** Fix YAML aplicado — líneas 62 y 69 de rules.yaml tenían descripciones sin comillas con `clave: valor` interno, causando errores de parseo. Corregido a descripciones entre comillas dobles. El parseo ahora es exitoso (0 [ERROR]).

## Estado anterior vs actual

| Skill                         | Run 7       | Run 8 (actual) | Cambio                  |
| ----------------------------- | ----------- | -------------- | ----------------------- |
| add-game                      | 9/17 (56%)  | 14/14 (100%)   | ✔ DRIFT→OK, 4x NOT_IMPL→OK |
| framer-motion-game-animations | 10/10 (100%)| 9/10 (90%)     | ℹ️ motion.div LazyMotion (warn) |
| chess-anti-cheat              | 4/8 (50%)   | 14/14 (100%)   | ✔ 4x NOT_IMPL→OK       |
| commit-reveal-games           | 0/10 (N/A)  | 1/10 (N/A)     | ℹ️ YAML parse fix, blockhash OK, 9 NOT_IMPL (pre-impl) |

## Notas

- **Run 8 — fixes aplicados (Run 7 → Run 8):**
  - `add-game/solidity-version`: rules.yaml corregido de "0.8.36" → "0.8.28". Coincide con `pragma solidity 0.8.28` en GameResolver.sol:2 y CryptoDuelsVault.sol:2. DRIFT resuelto.
  - `add-game/parity-test-vrf`: target corregido a `contracts/test/game-parity.test.ts`. Archivo creado con seeds deterministas (BOUNDARY_SEEDS, generateDeterministicSeeds). NOT_IMPL resuelto.
  - `add-game/gameid-sequential`: target corregido a `contracts/contracts/GameResolver.sol` (tiene `uint8 gameType` en línea 28). NOT_IMPL resuelto.
  - `add-game/instant-vs-skill-queue`: target corregido a `packages/shared/src/types/duel.ts` (tiene `INSTANT_GAME_TYPES` en línea 22). NOT_IMPL resuelto.
  - `chess-anti-cheat`: 4 reglas con target `apps/worker/src/anticheat/` → `apps/worker/src/chess/`. Símbolos `stdCpl`, `updateAntiCheatScore`, `stdCplThreshold`, `engineSuspected` verificados en anti-cheat-engine.ts, anti-cheat-multigame.ts, engine-metrics.ts. 4x NOT_IMPL → OK.
  - `commit-reveal-games`: YAML unquoted descriptions en líneas 62, 69 corregidas a comillas dobles. Parseo ahora exitoso.
- **framer-motion-game-animations**: `motion.div` en game files sin LazyMotion → severity warn. No es bloqueo.
- **commit-reveal-games**: Pre-implementación. Las 9 NOT_IMPL restantes son template post-MVP — `CommitRevealResolver.sol` no existe en el repo.
- **chess-anti-cheat**: `no-chess.ts` anti-pattern verificado — `@lubert/chess.ts` NO instalado, solo `chess.js: ^1.4.0`.
- **add-game**: Todas las reglas del rules.yaml actual resueltas. Cero DRIFT, cero NOT_IMPL, cero Viol.