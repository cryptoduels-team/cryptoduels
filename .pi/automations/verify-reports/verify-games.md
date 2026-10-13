# Verify-skills — Grupo games (2026-10-13)

Run: update-skills --deep --group games (auto-a-skills-games-run-4-20261013T0700). Verificacion inline (--no-agents) por sub-agente read-only.

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| add-game | 14 | 0 | 2 | 0 | 0 | 88% | Completo |
| chess-anti-cheat | 11 | 0 | 0 | 0 | 0 | 100% | Completo |
| framer-motion-game-animations | 11 | 0 | 1 | 0 | 0 | 92% | Completo |
| **TOTAL** | **36** | **0** | **3** | **0** | **0** | **92%** | **Completo** |

---

## NOT_IMPL (con evidencia archivo:linea o comando grep que lo confirma)

- **add-game/game-type-consistency** — Regla target: `packages/shared/src/types/duel.ts` expect: `GameType`. `GameType` enum existe en duel.ts:10-20, pero la regla describe "GamePlugin discriminated union" que vive en `apps/web/src/games/types.ts:48-73` (discriminated union VRF | Skill). El target duel.ts no contiene el patron GamePlugin discriminated union. Grep que lo confirma: `grep -rn "discriminatedUnion\|GamePlugin" packages/shared/src/types/duel.ts` → 0 matches. Implementacion correcta en archivo diferente.
- **add-game/hardhat-version** — Regla version target: `package.json` (raiz). hardhat no existe en root package.json (`grep hardhat package.json` → 0 matches). Esta en `contracts/package.json:43` como `"hardhat": "^3.17.0"`. Rango satisface `^3` pero el target no contiene la dep.
- **framer-motion-game-animations/pattern/game-animation-attribute** — Regla target: glob de `apps/web/src/**` games espera `data-game-animation`. Grep encontro el atributo en coin-flip/CoinFlipAnimation.tsx:92, dice/DiceAnimation.tsx:55, higher-lower/HigherLowerAnimation.tsx:81, rock-paper-scissors/RockPaperScissorsAnimation.tsx:89 — pero no en chess/ ni pong/. Nota: SKILL.md §5 dice que el atributo aplica a juegos con 3D (Coin, Dice); chess es skill game sin 3D, la ausencia es esperada por diseno. Regla rules.yaml scope demasiado amplio.

---

## VIOLATION (con evidencia exacta archivo:linea y severidad)

Ninguna. Cero violaciones encontradas.

---

## DRIFT / UNK

- **add-game/game-type-consistency**: target file mismatch — el patron GamePlugin discriminated union se implementa en `apps/web/src/games/types.ts`, no en `packages/shared/src/types/duel.ts`. Sugerencia: mover target a `apps/web/src/games/types.ts`.
- **add-game/hardhat-version**: target file mismatch — hardhat esta en `contracts/package.json:43` (`^3.17.0`, satisface `^3`), no en root. Sugerencia: target `contracts/package.json` o glob `**/package.json` de workspace.
- **framer-motion-game-animations/pattern/game-animation-attribute**: target demasiado amplio — incluye chess/ (skill game sin 3D) cuando la skill documenta que el atributo aplica a juegos con 3D. Sugerencia: restringir a carpetas VRF games o excluir skill games.

---

## Verificaciones clave confirmadas

| Check | Evidencia |
|---|---|
| Solidity 0.8.28 match | 4 archivos: CryptoDuelsVault.sol:2, CryptoDuelsVaultAdmin.sol:2, CryptoDuelsVaultSkill.sol:2, GameResolver.sol:2 |
| No evmVersion explicito | `contracts/hardhat.config.ts:25` solo comentario `// No explicit evmVersion needed` |
| No Number() en contracts | 0 matches grep `Number()` en contracts/ |
| No tiebreak en GameResolver | 0 matches grep `tiebreak` en GameResolver.sol |
| No setGameResolver en scripts | 0 matches grep en scripts/ |
| No framer-motion import | 0 matches grep `from 'framer-motion'` en apps/web/src/games/ |
| No RandomSeedFulfilled | 0 matches grep en apps/web/src/ |
| Chess.js ^1.4.0 | `apps/worker/package.json: chess.js ^1.4.0` |
| motion ^13.4.0 | `apps/web/package.json: motion ^13.4.0` (pin del repo; npm latest 14.1.0 documentado en skill como roadmap de upgrade, no como drift) |
| No COOP/COEP headers | 0 matches grep `Cross-Origin-Opener-Policy` en apps/web/app/ |
| motion-config reduced | `MotionConfig reducedMotion="user"` en `apps/web/src/shared/providers/MotionFeaturesProvider.tsx:3,10` |
| game-in-animate-presence safe | AnimatePresence envuelve solo feedback/status (2D); elementos 3D con `perspective: 800` en contenedor separado sin AnimatePresence parent (CoinFlipAnimation.tsx:100-160) |
| Anti-patterns motion.div | Cero `<motion.div` en codigo real de games/ (solo comentarios JSDoc) |
| Server-authoritative chess | `apps/worker/src/chess/clock-ticker.ts:2` "server-authoritative time control"; game-manager.ts: server game state |

## Deuda preexistente registrada este run (no bloquea)

- [ ] `validate:skills` FAIL group-orphan (preexistente desde #1462): `agent-harness-construction` y `latency-critical-systems` no pertenecen a ningun grupo en `groups.yaml`. Job Skills Layer solo corre on schedule, por lo que no bloquea PRs. Fix pertenece al dueno de esos skills (patterns/tooling), no a este run games.
- [ ] 3 items NOT_IMPL/DRIFT de arriba: targets de `rules.yaml` a corregir en un proximo run de los grupos add-game/framer-motion (no toca codigo de producto).
