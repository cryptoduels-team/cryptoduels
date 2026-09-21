# Verify-skills — Grupo games (2026-09-14)

Ejecución: Fase 6 de `update-skills-games.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (algoritmos de `verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C contra el código real.
Targets: `apps/web/src/games/` y `contracts/contracts/` (ambos existen — sin pre-filtro de directorio).
Alcance: 4 skills, 54 reglas. Cada regla clasificada exactamente una vez.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| add-game | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| chess-anti-cheat | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| commit-reveal-games | 5 | 0 | 8 | 0 | 0 | 38% | Parcial |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 46 OK | 0 VIOLATION | 8 NOT_IMPL | 0 DRIFT | 0 UNKNOWN. Coverage del grupo: 85% (46/54).

## Falsos positivos descartados (Fase C)

El barrido determinista marca estos patrones; la revisión del código real confirma que la conducta documentada SÍ se cumple (match en comentario, test o wrapper no-3D).

- [x] `add-game/no-number-on-seed` — el anti-pattern matchea un comentario NatSpec (`contracts/contracts/CryptoDuelsVaultAdmin.sol:68`, `/// @notice Number of currently active duels`), no un cast `Number()` sobre un seed. No hay `Number(...seed...)` en contratos.
- [x] `add-game/no-tiebreaker-bits-0-15` — matchea el comentario `contracts/contracts/GameResolver.sol:44` (`* @dev Zero modulo bias. No tiebreaker needed.`). Los tiebreakers están eliminados por diseño.
- [x] `chess-anti-cheat/no-autoban` — "auto-ban" solo aparece en descripciones de test (`apps/worker/src/chess/anti-cheat-multigame-redis.test.ts:133`, `anti-cheat-multigame.test.ts:39`) que verifican que NO ocurre. Producción nunca auto-banea.
- [x] `commit-reveal-games/no-math-random` — matchea el comentario `apps/web/src/games/chess/ChessBot.ts:17` (`* Uses crypto.getRandomValues instead of Math.random`). No hay `Math.random()` en `apps/web/src/games/`.
- [x] `framer-motion-game-animations/anti-pattern/motion-div-lazy` — matchea el comentario `apps/web/src/games/coin-flip/CoinVisual.tsx:12`. El código real usa `m.div` vía LazyMotion.
- [x] `framer-motion-game-animations/anti-pattern/opacity-3d` — matchea el comentario `apps/web/src/games/coin-flip/CoinFlipAnimation.tsx:135`. El contenedor 3D (`perspective: 800`) no tiene ancestro `m.div`.
- [x] `framer-motion-game-animations/anti-pattern/game-in-animate-presence` — `AnimatePresence` solo envuelve el anillo de suspense (`CoinFlipAnimation.tsx:100`) y el texto de estado (`CoinFlipAnimation.tsx:163`), documentados como NO ancestros de la moneda 3D; `ChessGame.tsx:257` envuelve transiciones de vista de ajedrez, no una animación 3D. El anti-pattern se cumple.

## NOT_IMPL — Gaps reales (verificados contra código)

- [x] `commit-reveal-games/msg-sender-in-hash` — `contracts/contracts/CommitRevealResolver.sol` no existe (feature post-MVP). — FIXED (030b0ea7: CommitRevealResolver.sol + WS schemas)
- [x] `commit-reveal-games/duel-id-in-hash` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/min-blocks-between` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/commit-and-reveal-timeouts` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/event-emissions` — depende de `CommitRevealResolver.sol` (inexistente). — FIXED (030b0ea7)
- [x] `commit-reveal-games/block-time-env` — sin `BLOCK_TIME_MS` en `apps/web/src/games/`. — FIXED (030b0ea7)
- [x] `commit-reveal-games/salt-persistence` — sin persistencia de salt en `localStorage` en `apps/web/src/`. — FIXED (030b0ea7)
- [x] `commit-reveal-games/determine-winner-parity` — sin `determineWinner` en `apps/web/src/games/`. — FIXED (030b0ea7: determineWinner implementation)

## Defectos de regla detectados (Fase C)

- [x] `add-game/solidity-version` — tipo `version` con `expect: "0.8.28"` que no cumple el formato `pkg@range`; la regla no es evaluable como versión. La intención (pragma) SÍ se cumple: `contracts/contracts/*.sol:2` → `pragma solidity 0.8.28;` (los 3 contratos). — RULE-FIXED (2ff5ca7c)
- [x] `add-game/evm-version-explicit` — lógica invertida: el tipo `config` exige PRESENCIA de `evmVersion`, pero la skill documenta que NO debe declararse (correcto para Ronin L2: `contracts/hardhat.config.ts` no lo declara). Debería ser `anti-pattern` de ausencia. — RULE-FIXED (2ff5ca7c)
- [x] `commit-reveal-games/solidity-version` — mismo defecto de formato `pkg@range` que `add-game/solidity-version`. — RULE-FIXED (2ff5ca7c)
- [x] `commit-reveal-games` id `commit-reveal-games-determine-winner-parity` — separador `/` ausente en el id (resto de reglas usan `skill/regla`). — RULE-FIXED (2ff5ca7c)

## Notas

- Versiones verificadas sin DRIFT: Solidity `0.8.28` (3 contratos), hardhat `^3.14.0` (`contracts/package.json`), motion `^13.1.1` (`apps/web/package.json`), chess.js `^1.4.0` (`apps/worker/package.json`).
- `commit-reveal-games` es skill de feature futura: 5 de 13 reglas dependen de `CommitRevealResolver.sol`, aún no implementado. NOT_IMPL por diseño, no violación.
- Verify-skills es read-only: no se editó código ni skills durante esta ejecución.
- Verify-skills: reporte versionado en verify-reports/verify-games.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).
