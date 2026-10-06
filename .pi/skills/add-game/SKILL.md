---
name: add-game
description: >-
  End-to-end guide for adding a new game to CryptoDuels.
  Covers all 4 layers: shared registry, GameResolver.sol contract (VRF) or skill engine,
  deploy/swap, backend WS schema, frontend plugin (vrf | skill discriminated union).
  Triggers: add game, new game, game type, GameResolver, resolve, seed, game plugin,
  animation, interpretResult, registry, Rock Paper Scissors, instant game, skill game,
  extend games, game ID, gameType, P2P game, duel type.
trigger: "cuando agregues un juego nuevo, modifiques GameResolver, o extiendas tipos de duelo"
scope: root
auto_invoke:
  - "agregar nuevo juego P2P"
  - "modificar GameResolver.sol"
  - "crear plugin de juego"
  - "extender tipos de duelo"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/GameResolver.sol"
    - "**/games/**"
    - "**/registry.ts"
    - "**/resolver.ts"
    - "**/animation.tsx"
    - "**/constants/games.ts"
    - "**/types/duel.ts"
    - "docs/product/GAMES.md"
  bashPattern:
    - "gameType"
    - "GameResolver"
    - "GameType"
    - "game"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Load only when the topic applies:
> - `references/layer-implementation.md` — code patterns for the 4 layers (shared, contract/skill engine, deploy, backend WS, frontend plugin) + test seed derivation + parity test. Read once you start implementing
> - `references/rps-example.md` — when implementing a VRF game with bit-decoded choices (RPS-style template)
> - `references/animation-a11y-patterns.md` — when implementing animation error boundary, Page Visibility, screen reader, color-blind feedback
>
> VRF-instant games (CoinFlip, Dice, HigherLower): the VRF seed assigns both player values and determines the winner — the player never chooses. The `interpretResult` function takes `(seed, players)` only.

> Verificado: 2026-10-06 (updates: Next.js 16.3.8; viem latest 2.57.x con breaking en §9E — repo aun en 2.56.7; motion latest 14.0.0 en npm — repo aun en 13.4.x). Patrones alineados con codebase real: GamePlugin discriminated union (vrf | skill), GAME_META single source of truth, registry con `Object.freeze` + `getGame()`. Sin dependencias externas versionadas — guia interna CryptoDuels.
> **Q3 2026 stack**: Next.js 16.3.8 + React 19.3.0 + Wagmi v2 + viem 2.56.7 (repo; latest 2.57.x, ver §9E) + Tailwind 4.2.4 (pinned) + `motion` (Framer Motion rebrand, imports from `motion/react` in React code) + ws 8.21.3 + jose 6 + Zod 4.6 + chess.js 1.4 + Solidity 0.8.28 (all contracts; hardhat.config.ts pins single compiler) + Hardhat 3.18 (latest) + OpenZeppelin v5.7.0 + rocketh 0.19 + xstate 5.33 + ioredis 6. VRF event correcto: `RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)` — ver §6. Cross-refs Q3: `state-machine-patterns`, `apple-experience`, `accessibility`, `solidity-ronin`.

# Add Game — End-to-End Guide

> Add a new P2P game to CryptoDuels across all 4 layers.
> COMPLEMENTS sister skills — read cross-references, don't re-implement.

## 1. Game Type Registry (Canonical)

**Single source of truth**: `packages/shared/src/types/duel.ts` (`GameType` enum) and `packages/shared/src/constants/games.ts` (`GAME_META`). Frontend, backend and contract MUST agree.

| gameType | Const | Slug | Resolution | Status |
|----------|-------|------|------------|--------|
| 0 | `COIN_FLIP` | coin-flip | VRF (with choice CARA/CRUZ) | Active |
| 1 | `DICE` | dice-roll | VRF | Active |
| 2 | `HIGHER_LOWER` | higher-lower | VRF | Active |
| 3 | `CHESS` | chess | Skill (worker authoritative) | Active |
| 4 | `PONG` | pong | Skill (worker authoritative) | Active |
| 5+ | Reserved for new games | — | — | — |

**Rules:**
- `gameType` is `uint8`, sequential, starting from 0. Max 255 types.
- Same ID MUST be used in `GameType` enum, `GAME_META`, contract, and registry. NEVER reuse IDs.
- VRF games: contract `resolve()` returns winner from seed. Skill games: backend worker is authoritative; contract resolver is bypassed and worker calls `vault.resolveSkillDuel(duelId, winner, replayHash)` (operator-only, `replayHash` mandatory for audit trail) or `vault.resolveSkillDuelDraw(duelId, replayHash)` for draws (full refund, no fee).
- The VRF/skill split is controlled by `mapping(uint8 => bool) public isSkillGameType` (CryptoDuelsVault.sol:75) + admin `setSkillGameType(uint8 gameType, bool isSkill)` (CryptoDuelsVault.sol:387). When `isSkillGameType[gameType] == true`, `createDuel` skips VRF request (`reqHash = bytes32(0)`, CryptoDuelsVault.sol:273-274).
- Instant VRF games are matchmade in a UNIFIED queue (worker picks random `gameType` from `INSTANT_GAME_TYPES`); skill games each get a DEDICATED queue.
- ONLY P2P (1v1). NEVER casino/house-vs-player.
- Fees per tier, NOT per game type.

---

## 2. Decision Tree: VRF vs Skill

```
¿El resultado depende solo de azar (sin input del jugador)?
  SI → VRF-instant       (CoinFlip choice-only, Dice, Higher/Lower)
  NO ↓

¿El jugador elige algo ANTES de resolver?
  NO — player-choice games were retired. The system assigns values from the VRF seed; the seed determines both values and the winner.

¿Es estrategia/reflejos en tiempo real?
  SI → SKILL             (Chess, Pong — backend autoritativo)
```

---

## 3. Checklist End-to-End (12 Steps)

Order matters. For code patterns, see [references/layer-implementation.md](references/layer-implementation.md).

- [ ] **Step 1** — Decide VRF vs Skill (§2). Design algorithm/rules
- [ ] **Step 2** — Add ID to `GameType` enum + entry to `GAME_META` in `packages/shared/`
- [ ] **Step 3** — Add to `INSTANT_GAME_TYPES` (VRF) or `SKILL_GAME_TYPES` (skill) array
- [ ] **Step 4** — VRF only: add `_resolveXxx()` helper + case in `GameResolver.sol`
- [ ] **Step 5** — VRF only: write Solidity tests (known seeds + fuzz). Skill: write engine + invariant tests
- [ ] **Step 6** — VRF only: deploy new `GameResolver` to Saigon, Sourcify verify (cross-ref `deploy-ronin`)
- [ ] **Step 7** — VRF only: call `vault.setGameResolver()` — ONLY when no `ACTIVE` duels
- [ ] **Step 8** — Backend: bump `gameType.max(N)` in `QueueJoinSchema` (Zod). Skill games add dedicated message types
- [ ] **Step 9** — Frontend: create plugin folder `apps/web/src/games/<slug>/` with PascalCase `<Name>Animation.tsx` (VRF) or `<Name>Game.tsx` (skill) + `resolver.ts` (VRF) + `config.ts`
- [ ] **Step 10** — Register in `apps/web/src/games/registry.ts` (and add icon to `GAME_ICONS`)
- [ ] **Step 11** — Parity test (VRF only): Solidity ↔ TypeScript identical winners over 100+ seeds
- [ ] **Step 12** — Update `docs/product/GAMES.md` with new game spec

---

## 4. Layers — Pointer

Code patterns y reglas detalladas viven en [references/layer-implementation.md](references/layer-implementation.md):

- **Layer 1A**: shared constants (`GameType`, `GAME_META`, `INSTANT_GAME_TYPES`/`SKILL_GAME_TYPES`)
- **Layer 1B**: VRF contract — `_resolveXxx()` helper pattern, bit allocation rules, modulo bias analysis
- **Layer 1C**: skill engine — server authoritative, fixed tick rate, anti-cheat, replay log
- **Layer 2**: deploy & swap — hardhat-deploy v2, Sourcify, `setGameResolver()` con cero ACTIVE duels
- **Layer 3**: backend — Zod schema bump, skill game message types, structured logging
- **Layer 4**: frontend — `GamePlugin` discriminated union, naming conventions, `interpretResult(seed, players)`, registry

Plus: test seed derivation helper y parity test template.

---

## 5. Animation Rules (VRF games — MANDATORY)

> Cross-ref: `framer-motion-game-animations` §9 y §11 (3D + CSS specificity). Cross-ref: `apple-experience` (motion physics, spring config Q2).
> **Q2 2026 — `motion/react` rebrand**: import desde `motion/react`, NO desde `framer-motion`. La API es idéntica; solo cambia el punto de entrada. `import { motion, AnimatePresence } from 'motion/react'`.

Reglas confirmadas en debugging real. Violar cualquiera = fallos visuales silenciosos que Playwright NO reproduce.

1. **`data-game-animation` en el container** — exime del kill rule global de `prefers-reduced-motion`. Sin esto, Windows users con "Animation effects" OFF no ven nada.
2. **NEVER `window.matchMedia('(prefers-reduced-motion: reduce)')` para skip de game animation** — fires en Windows con animation effects disabled. Usar SOLO `document.documentElement.dataset.reduceMotion === 'true'` (opt-out explícito de CryptoDuels).
3. **`data-game-animation` wrapper FUERA de AnimatePresence** — AnimatePresence pone `opacity: 0` en entering children → cualquier `opacity < 1` en ancestor fuerza `transform-style: flat` → mata `preserve-3d`. Game animation debe ser sibling o parent de AnimatePresence, NUNCA child.
4. **Single perspective container** — un solo `perspective: 800` en el parent. Inner visual NO setea su propio `perspective`. Doble perspective aplana el 3D en Chrome.
5. **No `motion.div` como ancestor directo de 3D CSS** — Framer Motion anima opacity en `motion.div` → cualquier valor < 1 aplana hijos `preserve-3d`.
6. **CSS keyframes para spin continuo de suspense, CSS transition para flip determinista del resultado** — Framer Motion solo para siblings 2D (text reveal, glow pulse, winner ring).

Aplica a cualquier juego con 3D (Coin, Dice). Higher/Lower y skill games no tienen 3D — siguen animation-a11y rules generales.

### Framer Motion 13 — Features verificadas (motion 13.0.0)

Source: [Motion changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md).

| Feature | Uso en CryptoDuels | Fuente |
|---------|-------------------|--------|
| `backgroundColor` hardware acceleration | Glow de winner / shake de loser ahora compositor-only (no layout) | [12.43.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430) |
| `AnimatePresence` de-interleave | Exiting children no interleave con entering — critico para VRF suspense→result | [12.43.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430) |
| `skipAnimations` en `MotionConfig` | `prefers-reduced-motion` sin logica custom — complementa `dataset.reduceMotion` | [12.30.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12300) |
| `animateView` (View Transitions API) | Transiciones suaves entre game states sin AnimatePresence | [12.41.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12410) |
| `arc()` motion along an arc | Trayectorias curvas para fichas/monedas animadas | [12.40.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12400) |
| SVG hardware-accelerated | Animaciones SVG en game UI aplican estilo final correctamente al completar | [13.0.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1300) |
| Reorder multidimensional | Tabla de casino con texto RTL — auto axis detection | [13.1.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1310) |
| AnimatePresence `propagate` safe remove | Limpieza de nodes en VRF suspense transitions sin motion children | [13.0.0](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1300) |

Nota: `staggerChildren` y `staggerDirection` deprecated en 12.22.0 → usar `delayChildren: stagger()`. [Fuente](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12220).

> **Latest (npm 14.0.0)**: The latest version on npm is 14.0.0 (verified on registry, 2026-10-06). Major version bump from 13.x — review the [Motion changelog](https://motion.dev/changelog) and its migration guide with primary sources before upgrading; no v14 change details are documented here. The repo lockfile stays on `motion@^13.4.0` until that review happens.

---

## 6. Security Checklists

### VRF games

- [ ] Algoritmo `pure`, sin storage
- [ ] Returns SOLO `1` o `2`, NEVER `0`
- [ ] Bit ranges no se solapan (P1 bits 0-7, P2 bits 8-15, tiebreaker bit 16+)
- [ ] Tiebreaker bits 16+ (NUNCA 0–15)
- [ ] `setGameResolver()` con cero duelos `ACTIVE`
- [ ] Parity test 100+ seeds passing
- [ ] `interpretResult` cubre `seed = 0n` y casos edge (seed 0, overflow, modulo bias) — el seed asigna ambos valores, no hay choice
- [ ] VRF callback: verificar `duel.status == ACTIVE` (late callbacks pueden llegar tras cancel)
- [ ] Escuchar evento `RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)` — **NO** `RandomSeedFulfilled` (nombre antiguo incorrecto, fix PR #401). El worker y el frontend listener DEBEN usar el nombre correcto o el callback nunca dispara.
- [ ] **Ronin VRF gas**: `gasPriceToFulfill = block.basefee + vrfGasPriceOffset`. Floor `maxPriorityFeePerGas` = 20 gwei (EIP-1559 post-L2). Callback gas limit recomendado = 500,000 gas (fuente: [Ronin VRF docs](https://docs.roninchain.com/developers/tools/vrf)). Fee = `service_charge` (0.01 USD en RON) + `fulfillment_gas_fee`. VRF sin subscription → `msg.value` directo. Base contract: `VRFConsumerBase` con `rawFulfillRandomSeed` + `_fulfillRandomSeed` hook. Ver [solidity-ronin](references/layer-implementation.md) para patrón de deploy.

### Skill games

- [ ] Server AUTORITATIVO — cliente solo envía inputs
- [ ] Validación per-input (move legality, bounds, speed cap)
- [ ] Fixed tick rate (60Hz Pong, per-move Chess)
- [ ] Lag compensation: aceptar inputs hasta 200ms tarde, rechazar más viejos (anti-lag-switching)
- [ ] Disconnect grace 5s → forfeit
- [ ] Replay log con timestamps; hash on-chain post-game
- [ ] Rate limit per player (anti-spam)
- [ ] Reconnect entrega state actual sin perder duelo

---

## 7. Gotchas

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Olvidar añadir a `GameType` enum + `GAME_META` antes de tocar contract/frontend | Drift entre layers | Step 2-3 PRIMERO siempre |
| 2 | Olvidar bump de `gameType.max(N)` en Zod del worker | `queue:join` rechaza el nuevo gameType | Step 8 antes de deploy frontend |
| 3 | `Number()` en lugar de `BigInt` sobre seed crudo | Pérdida de precisión >2^53 | Sufijo `n` en literales (`% 5n`, `>> 8n`) |
| 4 | Tiebreaker en bits 0-15 | Correlación con player values | Bits 16+ exclusivamente |
| 5 | `setGameResolver()` con duelos ACTIVE | Lógica nueva aplica a duelos viejos | Esperar drain o cancelar |
| 6 | Importar Phosphor desde root en RSC | Hydration mismatch / SSR breakage | `@phosphor-icons/react/dist/ssr` SIEMPRE |
| 7 | Plugin sin `satisfies GamePlugin` (skill games) | Type mismatch silencioso | `satisfies GamePlugin` o anotación explícita |
| 8 | `interpretResult` mapea winner/loser wrong por typo en `players[]` index | Winner asignado al address equivocado | Revisar índice `players[0]` vs `players[1]` antes de devolver — la lógica del seed debe ser consistente con el contrato |
| 9 | Skill game encolado en queue unificado | No machea (queue separada) | Añadir a `SKILL_GAME_TYPES`, NO a `INSTANT_GAME_TYPES` |
| 10 | Hardcodear `gas` en deploy para Ronin | Tx revertida (post-12-mayo L2 hardfork) | Confiar en EIP-1559, mínimo 21 gwei VRF (cross-ref deploy-ronin) |
| 11 | Renombrar `name`/`description` en plugin sin tocar `GAME_META` | Drift visible en UI | Plugin lee de `GAME_META[GameType.X]` — modificar shared, no plugin |
| 12 | **Game logic en frontend** (ej: calcular ganador en `interpretResult` de forma distinta al contrato) | Fairness rota — cliente y cadena divergen | `interpretResult` DEBE ser mirror exacto de `GameResolver.sol`. Verificar con parity test (Step 11). Nunca lógica de negocio exclusiva en frontend |
| 13 | **Animations sin `prefers-reduced-motion` respect** | Accesibilidad WCAG 2.2 rota, posibles síntomas físicos en usuarios | Nunca saltarse §11 checklist. Usar `document.documentElement.dataset.reduceMotion` (NO media query directa). Cross-ref `accessibility` skill |
| 14 | **`import { motion } from 'framer-motion'`** post-Q2 | Bundler warning / eventual break | Usar `import { motion, AnimatePresence } from 'motion/react'` — rebrand definitivo Q2 2026 (cross-ref `apple-experience`) |
| 15 | **`RandomSeedFulfilled`** en listener VRF | Event nunca dispara — duelo se queda bloqueado | Usar `RandomnessFulfilled` (PR #401). Verificar en ABI de VRF contract en Saigon antes de deploy |
| 16 | **Solidity 0.8.36+ default EVM** — `osaka` (2026-04) por defecto, `amsterdam` experimental | `evmVersion` implicito puede no coincidir con Ronin | Hardhat 3.x solc no soporta preset `amsterdam`; no es necesario explicitar `evmVersion` para Ronin L2 (compatible con OP Stack post-hardfork). Ver [rules.yaml](references/rules.yaml) §evm-version-explicit. |
| 17 | **`replayHash == bytes32(0)`** en `resolveSkillDuel` | Revert `InvalidReplayHash()` — operator-only guard de auditoría obligatorio | Siempre pasar hash no nulo del replay log; ver `CryptoDuelsVault.sol:325`. |
| 18 | **Olvidar `resolveSkillDuelDraw`** para empates skill games | Duelo se queda bloqueado; se debe usar `vault.resolveSkillDuelDraw(duelId, replayHash)` que refund completo sin fee | Si el juego tiene empate (ej. ajedrez), llamar draw con `replayHash` obligatorio (`CryptoDuelsVault.sol:345`). |
| 19 | **`resolveSkillDuel` en lugar de `setWinner`** | La función real es `resolveSkillDuel(uint256 duelId, uint8 winner, bytes32 replayHash)` — `setWinner` no existe | Usar los parámetros correctos: `winner` (1|2), `replayHash` (bytes32 no nulo). Ver `CryptoDuelsVault.sol:318`. |

---

## 8. Design Constraints

| Constraint | Rule |
|------------|------|
| Game type | ONLY P2P 1v1 — NEVER casino/house-vs-player |
| Resolution | VRF-instant o Skill (worker autoritativo) — commit-reveal post-MVP |
| Economy | Fees per tier, NOT per game type |
| ID space | `uint8` — max 255 types |
| Naming | NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool" |
| UI language | Español RAE, sin title case ("Cara o cruz", no "Cara o Cruz") |
| Parity (VRF) | `interpretResult` MUST match `GameResolver.resolve()` exactamente |

---

## 9. Reference Map

| Reference | Content | Read When |
|-----------|---------|-----------|
| [references/layer-implementation.md](references/layer-implementation.md) | Code patterns 4 layers + parity test | Implementing |
| [references/rps-example.md](references/rps-example.md) | VRF template with bit-decoded choices (RPS example — retired game type) | Referencing the bit-decoding pattern for a new VRF game |
| [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md) | ErrorBoundary, Page Visibility, screen reader, color-blind, focus | Implementing animation o a11y |
| `commit-reveal-games` skill | RETIRED — directory deleted. No player-choice games exist; the seed assigns both values. | — |
| `solidity-ronin` skill | UUPS, hardhat-deploy v2, VRF native | Writing/deploying contract |
| `solidity-testing` skill | loadFixture, fuzz, time helpers | Writing tests |
| `frontend-web3` skill §8 | GamePlugin interface, on-chain verify | Frontend plugin |
| `ws-protocol` skill | Server setup, SIWE, queue lifecycle | Backend handler |
| `data-validation-patterns` skill | Zod boundary validation, brand types DuelId | WS schema |
| `message-protocol-design` skill | Envelope (type/version/timestamp/correlationId), Zod safeParse boundary | Skill game messages |
| `state-machine-patterns` skill | Duel lifecycle 9 stages + game state machine | Modelar estados de duelo/game |
| `framer-motion-game-animations` | 3D rules, Page Visibility, error boundary | Animation |
| `apple-experience` skill | Motion physics, spring config, `motion/react` rebrand Q2 | Animation premium |
| `accessibility` skill | WCAG 2.2, reduced motion in games, focus management | Todos los juegos |
| `chess-anti-cheat` skill | Engine detection, timing analysis | Chess-like skill games |
| `blockchain-game-security` §6 | Hybrid resolution model | Skill game security |
| `deploy-ronin` skill | Pre-deploy, ≥21 gwei VRF, 12-mayo hardfork | Deploy step |
| `error-handling-patterns` | viem `BaseError.walk()` | Parity test errors |
| `zod-4` | `treeifyError`/`flattenError` | WS validation errors |
| `defi-security` §Threat Model | VRF security, admin safety | Security review |
| `docs/product/GAMES.md` | Specs, future games | Reference |

---

## 9B. OpenZeppelin v5.7.x — Stable Release (v5.7.0, 2026-07-29)

Source: [OZ v5.7.0 release](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0).

### Breaking: ERC1967Proxy mandate initialization during construction

When deploying a proxy via `ERC1967Proxy` constructor with initialization data, the proxy **MUST** call `initialize()` during construction. If no `initialize()` call is provided, deployment reverts with `ERC1967ProxyUninitialized`. [PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906)

**CryptoDuels impact**: CryptoDuels uses `ERC1967Proxy` with `hardhat-deploy` which handles initialization. **Verify** deploy scripts call `initialize()` during proxy construction. Pattern: `deployProxy(contract, [args], { call: { fn: 'initialize', args: [...] } })`.

### Other v5.7.0 changes

| Cambio | Relevancia CryptoDuels | Acción |
|--------|----------------------|--------|
| `RateLimiter` library (token bucket + sliding window) | Media — podria reemplazar rate limiting custom en Vault/Resolver (quota por jugador, cooldowns VRF, duel ratelimiting) | Monitoring; migrar cuando convenga |
| `Create3` library — deterministic cross-chain deploys | Media — util para deploy GameResolver con mismo address en Saigon y mainnet | Considerar para nuevos game resolvers; ver [OZ Create3 docs](https://docs.openzeppelin.com/contracts/5.x/api/utils#Create3) |
| EIP712: Drop storage fallback — `name`/`version` must fit `ShortString` ≤31 bytes | Bajo — CryptoDuels no usa EIP712 directamente | Sin acción |
| `SimulateCall` — call simulation utilities | Bajo — útil para pre-flight checks en frontend | Oportunista |
| `at()` deprecated en Checkpoints/EnumerableSet → usar `pos()` | Bajo — solo afecta si se usan estas utilidades; CryptoDuels no las usa actualmente | Sin acción; recordar si se añaden en futuro |
| `contracts-upgradeable` alias removido en OZ v6 | Media — CryptoDuels importa desde `contracts-upgradeable`. En OZ v6, import directo desde `contracts/` | Marcar para migración OZ v6 |
| Minimum pragma 0.8.24 en múltiples contracts | CryptoDuels ya en 0.8.36+ ✅ | Sin acción |

## 9C. Hardhat — Project 3.17, Latest 3.18

Source: [Hardhat releases](https://github.com/NomicFoundation/hardhat/releases).

| Version | Cambio | Impacto CryptoDuels | Acción |
|---------|--------|-------------------|--------|
| 3.12.0 | `--grep-exclude` flag for negative test filtering | Bajo — útil para tests que excluyen suites específicas | Oportunista: `npx hardhat test --grep-exclude "slow"` |
| 3.12.0 | `--grep` regex improvements | Bajo — mejor soporte regex en filter | Sin acción |
| 3.15.0 | Faster Solidity test compilation (Rust-based inline parsing) | Medio — acelera parity tests y fuzz runs | Sin acción; beneficio automático al actualizar |
| 3.15.0 | Templates suben a Solidity 0.8.34 + forge-std 1.16.2 | Bajo — CryptoDuels ya pin 0.8.28 para GameResolver | Sin acción; nuevos contracts pueden usar 0.8.37+ |
| 3.16.0 | Plugin `hardhat-slang-solx` (compilador alternativo experimental, opt-in) | Bajo — experimental, no afecta build por defecto | Monitorear; no usar en producción aún |
| 3.17.0 | `gasEstimationMode` (default `"noInternalOutOfGas"`) — evita estimaciones de gas engañosas en llamadas internas durante tests | Alto — previene tests que pasan con gas incorrecto en llamadas internas (EIP-1559 post-L2 Ronin) | Aplicar en hardhat.config.ts si aún no; ver [release notes](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0) y [PR #8501](https://github.com/NomicFoundation/hardhat/pull/8501) |
| 3.18.0 | Test profiles — ajustes distintos para local vs CI en tests Solidity | Medio — útil para parity tests rápidos en local vs exhaustivos en CI | Oportunista; ver [release notes](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0) y [PR #8590](https://github.com/NomicFoundation/hardhat/pull/8590) |
| 3.18.0 | Elimina hardforks pre-Byzantium (`chainstart`, `homestead`, `dao`...) del `hardfork`/`hardforkHistory` | Sin impacto — Ronin/OP Stack usa Byzantium+ | Sin acción; ver [PR #8574](https://github.com/NomicFoundation/hardhat/pull/8574) |

## 9D. Solidity Compiler — GameResolver vs New Contracts

- **Existing GameResolver.sol**: `pragma solidity 0.8.28` (keep as-is — existing contract, verificado en codebase)
- **New game contracts**: `pragma solidity 0.8.28` — must match `solidity.version` in `hardhat.config.ts`; upgrading to 0.8.37 first requires bumping that config (single compiler, no multi-compiler array) and validating the whole suite. 0.8.37 is the latest compiler with security fixes but is not yet configured.
- Ronin L2 post-hardfork (2026-05-12) usa EVM compatible OP Stack, compatible con ambas versiones.

Source: [Solidity 0.8.37 release](https://github.com/ethereum/solidity/releases/tag/v0.8.37).

| Cambio | Impacto CryptoDuels | Acción |
|--------|-------------------|--------|
| 0.8.31+ default EVM = `osaka` | Si hardhat.config NO explicita `evmVersion`, se compila con EVM por defecto | **NO es necesario** explicitar `evmVersion` para Ronin L2 (Hardhat 3.x solc no soporta `amsterdam`, Ronin usa EVM compatible OP Stack). Ver [rules.yaml](references/rules.yaml) §add-game/evm-version-explicit. |
| 0.8.35: `erc7201` builtin namespace hash | Namespaced storage — util para resolvers multi-juego evitar colisiones storage | Oportunista — usar si se refactoriza GameResolver storage layout |
| 0.8.36: experimental `amsterdam` EVM | Soporte Experimental — hardhat 3.16.x lo soporta via plugin opt-in | Sin accion; monitorear stable |
| 0.8.36: EOF backend eliminado | Sin impacto — CryptoDuels no usa EOF | Sin acción |

**OZ v5.7.x (stable):** Breaking: `ERC1967Proxy` mandate initialization during construction — verificar deploy scripts de CryptoDuels. No breaking changes para UUPS — `ERC1967Proxy` mandate init NO afecta a CryptoDuels (usamos hardhat-deploy que maneja init). CryptoDuels puede usar v5.7.x sin problemas tras verificar deploy scripts. Nuevas utilidades: `Create3` (deterministic deploys), `RateLimiter` (token bucket). Deprecation: `at()` → `pos()` en Checkpoints/EnumerableSet (no afecta CryptoDuels actualmente). Minimum pragma 0.8.24 ya cumple CryptoDuels (0.8.28/0.8.37+).

## 9E. viem 2.57.x — Breaking Changes (latest 2.57.3)

Source: [viem 2.57.0 release](https://github.com/wevm/viem/releases/tag/viem%402.57.0), [migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx).

### Breaking: modular entrypoints removed

Sub-path imports `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` REMOVED. Import from `viem` directly.

**CryptoDuels impact**: Any game plugin (`config.ts`, `resolver.ts`) importing from viem sub-paths will break. Use `import { ... } from 'viem'` instead. Cross-ref: `frontend-web3` skill.

### Type change: `logIndex`/`transactionIndex` bigint → number

In `Log` and `TransactionReceipt` types, `logIndex` and `transactionIndex` changed from `bigint` to `number`.

**CryptoDuels impact**: Parity tests and result verification hooks that read these from events/transactions must handle `number` instead of `bigint`.

### New: `createClientResolver` (#5138)

Lazy cache of typed clients for RPC resolution. Low impact for game-adding.

### Fix: `waitForTransactionReceipt` concurrent timeouts (#5142)

Fixed race condition with concurrent timeout calls. Relevant if parity tests or result verification use concurrent `waitForTransactionReceipt` calls.

**CryptoDuels action**: Update any viem sub-path imports in game code. Fix `logIndex`/`transactionIndex` references in parity tests and result verification.

---

## 10. Animation Robustness (MANDATORY for VRF games)

Cada animación VRF MUST satisfacer todos los items. Patrones de código: [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md).

- [ ] **Error boundary**: Wrap `Animation` en `ErrorBoundary` con `TextOnlyResult` fallback. NEVER bubble a route-level (pierde duel context).
- [ ] **`onError` prop opcional**: para fallos non-throwing (canvas, WebGL). Parent switch a `TextOnlyResult`.
- [ ] **Page Visibility API**: pausar en `document.hidden`. Si >80% completo al esconder → skip a final state. Si esconder durante VRF wait → skip suspense entero. NEVER `setTimeout`/`setInterval` para timing (throttle en background).
- [ ] **Mobile scroll prevention**: `overscrollBehavior: 'contain'` + `touchAction: 'none'` durante animación. Quitar `touchAction` post-completion.
- [ ] **Screen Wake Lock**: `navigator.wakeLock.request('screen')` cuando duelo activo. Feature-detect (`'wakeLock' in navigator`). Re-acquire en `visibilitychange` → visible. Release on duel end. Wrap en try/catch.

---

## 11. Accessibility (MANDATORY)

WCAG 2.1 AA. Patrones: [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md).

- [ ] **Screen reader**: `aria-live="assertive"` + `role="status"` + `className="sr-only"` SIEMPRE en DOM (no condicional). Texto en español RAE: `"{gameName}: {resultDisplay}. Ganaste {amount} USDC"` o `"Perdiste"`.
- [ ] **Color-blind safe**: triple redundancia — icon (`Check`/`X` Phosphor) + texto + color. Color SUPLEMENTARIO. Contraste mínimo 4.5:1.
- [ ] **`prefers-reduced-motion`**: check `document.documentElement.dataset.reduceMotion === 'true'` (NO media query directa). Skip animation, max 200ms opacity fade-in, `onComplete()` inmediato.
- [ ] **Focus management**: tras render del resultado, focus en "Jugar de nuevo" → "Volver al lobby" → result container (`tabIndex={-1}` fallback). Después de render, NO durante animation. Visible focus ring.
- [ ] **Game icon**: `aria-label={gameName}` + `role="img"`.
- [ ] **Keyboard nav**: game selector con `role="radiogroup"` + `role="radio"` + `aria-checked` + arrow keys + Enter/Space.

---

## 12. Fairness Disclosure UX (VRF games)

Tras mostrar resultado, sección "Verificar en cadena":

1. **VRF Tx Hash**: link a `https://app.roninchain.com/tx/{vrfTxHash}` (mainnet) o `https://saigon-app.roninchain.com/tx/{vrfTxHash}` (testnet)
2. **Raw Seed**: del evento `DuelResolved`
3. **Algoritmo**: fórmula usada ("seed % 2 → Cara/Cruz")
4. **Verificación independiente**: "Cualquiera puede verificar este resultado leyendo el evento DuelResolved on-chain y aplicando la fórmula del juego al seed"

Esto es el trust differentiator — provably fair tiene que ser visible.

---

## 13. Complete Example: Rock-Paper-Scissors

Ver [references/rps-example.md](references/rps-example.md) — VRF game con bit-decoded choices, gameType placeholder. Cubre algoritmo, contrato, resolver TS, animation, config, registry, parity test, docs update. Copy-paste starting point para juegos VRF nuevos.

> Nota: el ejemplo usa gameType placeholder. Si añades RPS real, su ID va al final de la secuencia (siguiente disponible), NO el `3` del ejemplo (ya ocupado por Chess).
