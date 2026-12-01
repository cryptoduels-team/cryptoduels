---
name: add-game
description: >-
  End-to-end guide for adding a new game to CryptoDuels.
  Covers all layers: shared registry (GameType, GAME_META, GamePluginRegistry),
  VRF contract (GameResolver.sol) or skill engine (worker), commit-reveal,
  deploy/swap, backend WS schema, frontend plugin.
  Triggers: add game, new game, game type, GameResolver, resolve, seed, game plugin,
  animation, interpretResult, registry, Rock Paper Scissors, instant game, skill game,
  extend games, game ID, gameType, P2P game, duel type, GamePlugin, GamePluginRegistry.
trigger: "cuando agregues un juego nuevo, modifiques GameResolver, GamePluginRegistry, o extiendas tipos de duelo"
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
    - "**/game-plugin.ts"
    - "**/constants/games.ts"
    - "**/types/duel.ts"
    - "**/types.ts"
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
> - `references/layer-implementation.md` — code patterns for layers 1-3 (shared, contract, worker). Read once you start implementing
> - `references/frontend-and-parity.md` — layer 4 (frontend plugin) and the Solidity <-> TypeScript parity harness
> - `references/rps-example.md` — when implementing a VRF game with bit-decoded choices (RPS-style template)
> - `references/animation-a11y-patterns.md` — when implementing animation error boundary, Page Visibility, screen reader, color-blind feedback
>
> VRF-instant games (CoinFlip, Dice, HigherLower, RPS): the VRF seed assigns both player values and determines the winner via `GamePlugin.winnerFromAssignment()` — the player never chooses (except CoinFlip with pre-choice). Skill games (Chess, Pong): worker is authoritative.

> Verificado: 2026-12-01.
> **Current stack**: Next.js 16.4.5 + React 19.3.1 + Wagmi v2 + viem 2.57.16 + Tailwind 4.2.4 + `motion@^14.8.0` (Framer Motion rebrand) + ws ^8.23.0 (worker) + Zod 4.6.7 + chess.js 1.4 + Solidity 0.8.38 + Hardhat ^3.21.2 + Foundry 1.8.3 (pin de CI) + OpenZeppelin 5.7.0 + rocketh 0.26.2 + xstate 5.33 + ioredis ^6.0.0 + Effect 4.1.4.
> **Upstream pendiente (pins del repo NO cambian)** — 2026-12-01: Solidity 0.8.39 (2026-11-19) es stable upstream con fix de storage corruption al sobrescribir structs recursivos (seguridad, no breaking API); el repo queda pinned 0.8.38. [fuente](https://github.com/ethereum/solidity/releases/tag/v0.8.39). Foundry 1.10.1 (2026-11-26) soporta solc 0.8.39; subir del 1.8.3 de CI implica action-required (vm.bound cubre todo el rango → fuzz seed/replay cambia; gas snapshots vuelven a comportamiento previo; CREATE2 deployer hereda cheatcode access; configs de dependencias cargan sin overrides FOUNDRY_*). [fuente](https://github.com/foundry-rs/foundry/releases/tag/v1.10.1). Hardhat 3.22.0 solo mejora experimental Amsterdam (EIP-8038), sin breaking declarado. [fuente](https://hardhat.org/). OpenZeppelin 5.7.0 = última stable; repo al día.
> **VRF callback**: No blockchain event — coordinator calls `rawFulfillRandomSeed()` → `_fulfillRandomSeed()` → resolve → emit `DuelResolved`. Worker/filters listen on `DuelResolved`, not on a VRF callback event. — ver §8.
> **Critical architecture**: VRF games use `GamePlugin` interface + `GamePluginRegistry` in shared for resolution logic. `GameResolver.sol` mirrors on-chain. Skill games use `resolutionMode: 'skill'` in `GamePlugin` discriminated union + worker state machines.

# Add Game — End-to-End Guide

> Add a new P2P game to CryptoDuels across all layers.
> COMPLEMENTS sister skills — read cross-references, don't re-implement.

## 1. Game Type Registry (Canonical)

**Single source of truth**: `packages/shared/src/types/duel.ts` (`GameType` enum, `INSTANT_GAME_TYPES`, `SKILL_GAME_TYPES`) and `packages/shared/src/constants/games.ts` (`GAME_META`).

| gameType | Const | Slug | Resolution | Status |
|----------|-------|------|------------|--------|
| 0 | `COIN_FLIP` | coin-flip | VRF (with pre-choice CARA/CRUZ) | Active |
| 1 | `DICE` | dice-roll | VRF | Active |
| 2 | `HIGHER_LOWER` | higher-lower | VRF | Active |
| 3 | `CHESS` | chess | Skill (worker authoritative) | Active |
| 4 | `PONG` | pong | Skill (worker authoritative) | Active |
| 5 | `ROCK_PAPER_SCISSORS` | rock-paper-scissors | VRF (system-assigned, no ties) | Active |
| 6+ | Reserved for new games | — | — | — |
| 7+ | Reserved (skillAtMatch snapshot: 0=legacy, 1=chance, 2=skill in Duel struct) | — | — | — |

**Rules:**
- `gameType` is `uint8`, sequential, starting from 0. Max 255 types.
- Same ID MUST be used in `GameType` enum, `GAME_META`, `GamePluginRegistry`, contract, and frontend registry. NEVER reuse IDs.
- VRF games: on-chain `GameResolver.sol` + shared `GamePlugin` resolve via seed. Frontend `interpretResult` is a mirror (parity test mandatory).
- Skill games: backend worker is authoritative; contract has `resolveSkillDuel(duelId, winner, replayHash)` (operator-only) and `settleSkillDuel(...)` (EIP-712 attestation). For draws: `resolveSkillDraw(duelId, replayHash)` — resolves with winner via `keccak256(seed, replayHash) % 2 + 1`, NOT full refund.
- The VRF/skill split uses a 3-valued classification frozen at match time: `skillAtMatch` field in `Duel` struct (CryptoDuelsVaultAdmin.sol) — `SKILL_UNSET=0` (legacy), `SKILL_CHANCE=1` (VRF), `SKILL_TRUE=2` (skill). When `skillAtMatch != SKILL_UNSET`, it reflects `isSkillGameType[gameType]` at match time; once set, it NEVER changes even if admin flips `setSkillGameType`. This snapshot prevents mid-duel classification changes from altering terms of play.
- Instant VRF games are matchmade in a UNIFIED queue (worker picks random `gameType` from `INSTANT_GAME_TYPES`); skill games each get a DEDICATED queue. Player may preselect a skill game via `QueueJoinSchema.gameType = SKILL_GAME_TYPE` (Zod literal union `3 | 4`).
- **Commit-reveal**: VRF games with player pre-choice (CoinFlip CARA/CRUZ) use `duel:choose` + on-chain `commitChoice`/`revealChoice` via `createDuelIntent`/`cancelIntent`/`resolveIntent`. Worker sends `DuelCommittedSchema` → `OpponentCommittedSchema` → `DuelRevealedSchema` → `TimeoutClaimedSchema` or `DuelCommittedResolveSchema` (when both committed, resolve immediately).
- **Skill draw resolution**: Skill games that reach a draw state call `vault.requestDuelSeed(duelId)` (operator-only, payable) → VRF callback stores `drawSeed` + `drawSeedStored=true` → `vault.resolveSkillDraw(duelId, replayHash)` (operator-only) resolves winner via `keccak256(seed, replayHash) % 2 + 1` and distributes prize+fee. `replayHash` must be non-zero (`InvalidReplayHash()` revert).
- ONLY P2P (1v1). NEVER casino/house-vs-player.
- Fees per tier, NOT per game type.

---

## 2. Architecture: Plugin Model

The game resolution model uses a unified `GamePlugin` interface in shared:

```
GamePlugin interface (packages/shared/src/types/game-plugin.ts):
  ├── gameType: GameType
  ├── winnerFromAssignment(seed, p1Value, p2Value): 'p1' | 'p2'
  ├── resolve(seed, p1, p2): `0x...`  (convenience: calls resolveViaPlugin)
  └── getAssignment(seed): [p1Value, p2Value]

GamePluginRegistry: single registry, registers all VRF plugins.
  ├── CoinFlipPlugin
  ├── DicePlugin
  ├── HigherLowerPlugin
  └── RockPaperScissorsPlugin

GamePlugin discriminated union (frontend):
  ├── resolutionMode: 'vrf' → { Animation, interpretResult }
  └── resolutionMode: 'skill' → { GameComponent }
```

**Key principle**: The `GamePlugin` defines the win rule ONCE. Both on-chain (`GameResolver.sol`) and off-chain (`GamePluginRegistry`) derive from the same rule. The frontend `interpretResult` must mirror both.

### Distinct Pair Pattern

All VRF instant games use `_distinctPair` (Solidity) / `distinctPair` (TypeScript) to guarantee each player gets a DIFFERENT value — **ties are structurally impossible**:

```solidity
// Solidity
function _distinctPair(uint256 seed, uint256 options)
    internal pure returns (uint8 a, uint8 b) {
    uint256 pairs = options * (options - 1);
    uint256 n = seed % pairs;
    uint256 first = n / (options - 1);
    uint256 second = n % (options - 1);
    if (second >= first) second++;
    return (uint8(first), uint8(second));
}
```

```typescript
// TypeScript (game-plugin.ts)
function distinctPair(seed: bigint, options: bigint): [bigint, bigint] {
  const pairs = options * (options - 1n);
  const n = seed % pairs;
  const first = n / (options - 1n);
  let second = n % (options - 1n);
  if (second >= first) second += 1n;
  return [first, second];
}
```

New VRF games that need ties (rare) must add a tiebreaker path instead.

---

## 3. Decision Tree: VRF vs Skill

```
¿El resultado depende solo de azar (sin input del jugador)?
  SI → VRF-instant       (Dice, HigherLower, RPS)
  ↓ ¿El jugador elige antes del VRF?
    SI → VRF-con-choice  (CoinFlip: CARA/CRUZ via duel:choose + commit:submit/reveal:submit)
    NO → VRF-instant (seeds asigned por sistema)
  ↓
¿Es estrategia/reflejos en tiempo real?
  SI → SKILL             (Chess, Pong — backend autoritativo, worker state machine)
```

---

## 4. Checklist End-to-End (10 Steps)

Order matters. For code patterns, see [references/layer-implementation.md](references/layer-implementation.md).

- [ ] **Step 1** — Decide VRF vs Skill (§3). Design win rule algorithm
- [ ] **Step 2** — Add ID to `GameType` enum + `GameMeta` entry in `packages/shared/src/types/duel.ts` and `packages/shared/src/constants/games.ts`
- [ ] **Step 3** — Add to `INSTANT_GAME_TYPES` (VRF) or `SKILL_GAME_TYPES` (skill) in `duel.ts`
- [ ] **Step 4** — VRF: add `GamePlugin` class + register in `GamePluginRegistry` in `packages/shared/src/types/game-plugin.ts`
- [ ] **Step 5** — VRF: add `_resolveXxx()` + `getAssignment` case in `GameResolver.sol` (Solidity). Use `_distinctPair` for no-tie guarantee.
- [ ] **Step 6** — VRF: write Solidity tests (distinct pair values + known seeds). Skill: write engine + invariant tests
- [ ] **Step 7** — VRF: deploy new `GameResolver` to Saigon with hardhat-deploy v2 (rocketh 0.26.x), Sourcify verify (cross-ref `deploy-ronin`)
- [ ] **Step 8** — VRF: call `vault.setGameResolver()` — ONLY when no `ACTIVE` duels exist (check `DuelCreated` events without matching resolved/cancelled). For skill games: use `vault.setSkillGameType(gameType, true)` instead.
- [ ] **Step 9** — Frontend: create `apps/web/src/games/<slug>/` with `config.ts`, `<Name>Animation.tsx` (VRF) or `<Name>Game.tsx` (skill), registry entry
- [ ] **Step 10** — Update `docs/product/GAMES.md` with new game spec

---

## 5. Layers — Pointer

Code patterns y reglas detalladas viven en [references/layer-implementation.md](references/layer-implementation.md):

- **Layer 1A**: shared constants (`GameType`, `GAME_META`, `INSTANT_GAME_TYPES`/`SKILL_GAME_TYPES`)
- **Layer 1B**: `GamePlugin` interface — `winnerFromAssignment`, `resolve`, `getAssignment` — single source of win rule
- **Layer 1C**: `GameResolver.sol` — mirrors `GamePlugin` for on-chain resolution. `resolve()` is on `IGameResolver` interface (called by vault). `getAssignment()` is implementation-only (not on interface) — used for parity tests and frontend value display.
- **Layer 1D**: `GamePluginRegistry` — singleton that holds all VRF plugins, `resolve()` method, `UnregisteredGameTypeError`
- **Layer 2**: deploy & swap — hardhat-deploy v2, Sourcify, `setGameResolver()` con cero ACTIVE duels
- **Layer 3**: backend — `SKILL_GAME_TYPE` Zod literal in `QueueJoinSchema`, skill game messages, commit-reveal schemas, structured logging
- **Layer 4**: frontend — `GamePlugin` discriminated union, naming conventions, `interpretResult` mirror, registry

Plus: parity test template (Solidity ↔ TypeScript).

---

## 6. Animation Rules (VRF games — MANDATORY)

> Cross-ref: `framer-motion-game-animations` §9 y §11 (3D + CSS specificity). Cross-ref: `apple-experience` (motion physics, spring config Q2).
> **Q2 2026 — `motion/react` rebrand**: import desde `motion/react`, NO desde `framer-motion`. La API es idéntica; solo cambia el punto de entrada. `import { motion, AnimatePresence } from 'motion/react'`.

Reglas confirmadas en debugging real. Violar cualquiera = fallos visuales silenciosos que Playwright NO reproduce.

1. **`data-game-animation` en el container** — exime del kill rule global de `prefers-reduced-motion`. Sin esto, Windows users con "Animation effects" OFF no ven nada.
2. **NEVER `window.matchMedia('(prefers-reduced-motion: reduce)')` para skip de game animation** — fires en Windows con animation effects disabled. Usar SOLO `document.documentElement.dataset.reduceMotion === 'true'` (opt-out explícito de CryptoDuels).
3. **`data-game-animation` wrapper FUERA de AnimatePresence** — AnimatePresence pone `opacity: 0` en entering children → cualquier `opacity < 1` en ancestor fuerza `transform-style: flat` → mata `preserve-3d`. Game animation debe ser sibling o parent de AnimatePresence, NUNCA child.
4. **Single perspective container** — un solo `perspective: 800` en el parent. Inner visual NO setea su propio `perspective`. Doble perspective aplana el 3D en Chrome.
5. **No `motion.div` como ancestor directo de 3D CSS** — Framer Motion anima opacity en `motion.div` → cualquier valor < 1 aplana hijos `preserve-3d`.
6. **CSS keyframes para spin continuo de suspense, CSS transition para flip determinista del resultado** — Framer Motion solo para siblings 2D (text reveal, glow pulse, winner ring).

Aplica a cualquier juego con 3D (Coin, Dice). Higher/Lower, RPS y skill games no tienen 3D — siguen animation-a11y rules generales.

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

> **Current (npm `^14.8.0`)**: The app workspace uses `motion@^14.8.0`. The [Motion changelog](https://motion.dev/changelog) is the primary source for migration notes. The rebrand to `motion/react` is confirmed for all versions ≥14.x.

---

## 7. Security Checklists

### VRF games

- [ ] Win rule in `GamePlugin.winnerFromAssignment()` is `pure`, no storage
- [ ] Returns SOLO `'p1'` or `'p2'`, NEVER `'tie'` for instant games
- [ ] Uses `_distinctPair` / `distinctPair` to guarantee different values per player
- [ ] `setGameResolver()` con cero duelos `ACTIVE`
- [ ] Parity test Solidity ↔ TypeScript passing for all seeds
- [ ] VRF callback: verificar `duel.status == ACTIVE` (late callbacks pueden llegar tras cancel)
- [ ] VRF callback NO es un evento blockchain — el coordinador llama directamente `rawFulfillRandomSeed()` → `_fulfillRandomSeed()` → resolve → `emit DuelResolved`. El worker y el frontend DEBEN escuchar `DuelResolved` (no `RandomSeedFulfilled` ni `RandomnessFulfilled`, ninguno existe como evento). — ver §8.1 flow clarification
- [ ] **Ronin VRF gas**: `gasPriceToFulfill = block.basefee + vrfGasPriceOffset`. Floor `maxPriorityFeePerGas` = 20 gwei (EIP-1559 post-L2). Callback gas limit recomendado = 500,000 gas (fuente: [Ronin VRF docs](https://docs.roninchain.com/developers/tools/vrf)). Fee = `service_charge` (0.01 USD en RON) + `fulfillment_gas_fee`. VRF sin subscription → `msg.value` directo. Base contract: `VRFConsumerBase` con `rawFulfillRandomSeed` + `_fulfillRandomSeed` hook. Ver [solidity-ronin](references/layer-implementation.md) para patrón de deploy.
- [ ] CoinFlip con-choice: `duel:choose` + `commit:submit` / `reveal:submit` flow (ver §8)

### Skill games

- [ ] Server AUTORITATIVO — cliente solo envía inputs
- [ ] Validación per-input (move legality, bounds, speed cap)
- [ ] Fixed tick rate (60Hz Pong, per-move Chess)
- [ ] Lag compensation: aceptar inputs hasta 200ms tarde, rechazar más viejos (anti-lag-switching)
- [ ] Disconnect grace 5s → forfeit
- [ ] Replay log con timestamps; hash on-chain post-game
- [ ] Rate limit per player (anti-spam)
- [ ] Reconnect entrega state actual sin perder duelo
- [ ] `resolveSkillDuel(duelId, winner, replayHash)` — `replayHash` NUNCA `bytes32(0)` (revert `InvalidReplayHash()`)

### Skill draw resolution

- [ ] `resolveSkillDraw(duelId, replayHash)` — does NOT refund full: resolves with winner via VRF seed (`keccak256(seed, replayHash) % 2 + 1`)
- [ ] `drawSeedStored` must be true (set during `createDuelIntent` / `requestDuelSeed`)
- [ ] Prize and fee distributed on draw resolution (not returned to both players)

---

## 8. Gotchas

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Olvidar añadir a `GameType` enum + `GAME_META` antes de tocar contract/frontend | Drift entre layers | Step 2 PRIMERO siempre |
| 2 | `number()` en lugar de `BigInt` sobre seed crudo | Pérdida de precisión >2^53 | Sufijo `n` en literales (`% 6n`, `>> 8n`) |
| 3 | `setGameResolver()` con duelos ACTIVE | Lógica nueva aplica a duelos viejos | Esperar drain o cancelar |
| 4 | Importar Phosphor desde root en RSC | Hydration mismatch / SSR breakage | `@phosphor-icons/react/dist/ssr` en Server Components; `@phosphor-icons/react` (raíz) en `'use client'` componentes. Solo Phosphor — nunca lucide-react, react-icons, heroicons. `import type { Icon }` siempre es válido. |
| 5 | Plugin sin `satisfies GamePlugin` (skill games) | Type mismatch silencioso | `satisfies GamePlugin` o anotación explícita |
| 6 | **Olvidar `INSTANT_GAME_TYPES` / `SKILL_GAME_TYPES`** | Juego no encola (unified queue o dedicada) | Añadir al array correcto en `duel.ts` |
| 7 | **Olvidar `GamePluginRegistry.register()`** | `UnregisteredGameTypeError` en runtime | Registrar inmediatamente tras crear la clase |
| 8 | **`interpretResult` mapea winner/loser wrong** | Winner asignado al address equivocado | Revisar índice `players[0]` vs `players[1]` — la lógica del seed debe ser consistente con `GamePlugin.winnerFromAssignment` |
| 9 | **Olvidar `getAssignment()` case en `GameResolver.sol`** | Frontend no puede mostrar valores asignados | Añadir case paralelo a `_resolveXxx` |
| 10 | **Solidity 0.8.36+ default EVM** — `osaka` por defecto | `evmVersion` implicito puede no coincidir con Ronin | NO es necesario explicitar `evmVersion` para Ronin L2 (compatible OP Stack). Ver [rules.yaml](references/rules.yaml) §evm-version-explicit. |
| 11 | **`replayHash == bytes32(0)` en `resolveSkillDuel`** | Revert `InvalidReplayHash()` — operator-only guard de auditoría obligatorio | Siempre pasar hash no nulo del replay log (`CryptoDuelsVaultSkill.sol:207`) |
| 12 | **Usar `resolveSkillDuelDraw` para refund** | La función `resolveSkillDraw` NO refund — resuelve con ganador via VRF seed (`CryptoDuelsVaultSkill.sol:270`) | Si el juego tiene empate, el draw se resuelve on-chain, no se refund |
| 13 | **Animations sin `prefers-reduced-motion` respect** | Accesibilidad WCAG 2.2 rota | Nunca saltar §11 checklist. Usar `dataset.reduceMotion`. |
| 14 | **`import { motion } from 'framer-motion'`** post-Q2 | Bundler warning / eventual break | Usar `motion/react` rebrand (Q2 2026) |
| 15 | **VRF callback como evento en blockchain** | Listener VRF nunca dispara — duelo se queda bloqueado | El callback es una llamada directa `rawFulfillRandomSeed` del coordinador, NO un evento blockchain. El worker escucha `DuelResolved` emitido tras la resolución. Ver §8.1. |
| 16 | **Skill game encolado en queue unificado** | No machea (queue separada) | Añadir a `SKILL_GAME_TYPES`, usar `SKILL_GAME_TYPE` Zod literal en `QueueJoinSchema` |
| 17 | **Olvidar `settleSkillDuel` alternative** | Solo operator puede resolver skill duels | `settleSkillDuel` permite resolvers con EIP-712 attestation por cualquier attester con `ATTESTOR_ROLE` |
| 18 | **Commit-reveal olvidado** | Si el juego necesita player pre-choice, no hay canal de submit/reveal | Registrar `CommitRevealSubmitSchema` / `CommitRevealRevealSchema` + handlers en worker |
| 19 | **`skillAtMatch` no se captura al match** | Admin cambia `setSkillGameType` y un duelo activo cambia de VRF a skill (o viceversa) sin aviso | La clasificación se snapshot en `Duel.skillAtMatch` en el momento del match — `SKILL_UNSET/CHANCE/TRUE`. Nunca cambia después. |
| 20 | **`setGameResolver()` para skill games** | Se intenta deploy un nuevo GameResolver para un skill game | Skill games NO tienen GameResolver — su lógica vive en el worker. Para marcar un gameType como skill: `vault.setSkillGameType(gameType, true)` (admin only). |

---

## 8.1 VRF Flow Clarification (no blockchain event)

> Critical: the VRF callback is a direct contract call, NOT a blockchain event.

**VRF instant games**:
```
Player A + Player B matched
  → vault.createDuelIntent(player, gameType, tier, amount)  // intent-based flow
  → coordinator.rawFulfillRandomSeed(reqHash, seed)         // direct call, no event!
  → _fulfillRandomSeed(reqHash, seed)                        // VaultSkill override
  → resolveDuel(duelId, seed)                               // calls GameResolver
  → emit DuelResolved(duelId, winner, seed, ...)            // THIS is the event
  → worker/filters hear DuelResolved
```

**Skill game draw resolution**:
```
Skill game reaches draw state
  → operator.requestDuelSeed(duelId)                         // payable VRF call
  → coordinator.rawFulfillRandomSeed(reqHash, seed)         // direct call
  → _fulfillRandomSeed(reqHash, seed)
  → duel.drawSeed = seed; duel.drawSeedStored = true        // stored in Duel struct
  → operator.resolveSkillDraw(duelId, replayHash)            // resolves with on-chain VRF
  → winner = keccak256(seed, replayHash) % 2 + 1
  → emit SkillDuelDrawDecided(...)
```

Worker side: listen on `DuelResolved` + `SkillDuelResolved` + `SkillDuelDrawDecided` events.
No VRF callback event exists — it's an internal function call from the coordinator.

---

## 9. Design Constraints

| Constraint | Rule |
|------------|------|
| Game type | ONLY P2P 1v1 — NEVER casino/house-vs-player |
| Resolution | VRF-instant (seed assigns values, distinct pair) o Skill (worker autoritativo) — commit-reveal para VRF con choice post-MVP |
| Economy | Fees per tier, NOT per game type |
| ID space | `uint8` — max 255 types |
| Naming | NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool" |
| UI language | Español RAE, sin title case ("Cara o cruz", no "Cara o Cruz") |
| Parity (VRF) | `GamePlugin` + `GameResolver.sol` + `interpretResult` MUST all produce identical results |
| No ties (VRF) | Use `_distinctPair` / `distinctPair` — ties are structurally impossible |

---

## 10. Reference Map

| Reference | Content | Read When |
|-----------|---------|-----------|
| [references/layer-implementation.md](references/layer-implementation.md) | Code patterns layers 1-3 (shared, contract, worker) | Implementing |
| [references/frontend-and-parity.md](references/frontend-and-parity.md) | Layer 4 frontend plugin + parity test harness | Building the UI or the parity tests |
| [references/rps-example.md](references/rps-example.md) | VRF template with distinct-pair (RPS example) | Referencing the distinct-pair pattern for a new VRF game |
| [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md) | ErrorBoundary, Page Visibility, screen reader, color-blind, focus | Implementing animation o a11y |
| `solidity-ronin` skill | UUPS, hardhat-deploy v2, VRF native | Writing/deploying contract |
| `solidity-testing` skill | loadFixture, fuzz, time helpers, Forge | Writing tests |
| `frontend-web3` skill §8 | GamePlugin interface, on-chain verify | Frontend plugin |
| `ws-protocol` skill | Server setup, SIWE, queue lifecycle | Backend handler |
| `data-validation-patterns` skill | Zod boundary validation, brand types DuelId | WS schema |
| `message-protocol-design` skill | Envelope (type/version/timestamp/correlationId), Zod safeParse boundary | Skill game messages |
| `state-machine-patterns` skill | Duel lifecycle 9 stages + game state machine | Modelar estados de duelo/game |
| `framer-motion-game-animations` | 3D rules, Page Visibility, error boundary | Animation |
| `apple-experience` skill | Motion physics, spring config, `motion/react` rebrand Q2 | Animation premium |
| `accessibility` skill | WCAG 2.2, reduced motion in games, focus management | Todos los juegos |
| `chess-anti-cheat` skill | Engine detection, timing analysis | Chess-like skill games |
| `blockchain-game-security` §6 | Hybrid resolution model, attestation | Skill game security |
| `deploy-ronin` skill | Pre-deploy, ≥21 gwei VRF, 12-mayo hardfork | Deploy step |
| `error-handling-patterns` | viem `BaseError.walk()` | Test errors |
| `zod-4` | `treeifyError`/`flattenError` | WS validation errors |
| `defi-security` §Threat Model | VRF security, admin safety | Security review |
| `docs/product/GAMES.md` | Specs, future games | Reference |
| `concurrency-patterns` | Per-player mutex, matchmaking race conditions | Skill game state management |
| `saga-orchestration` | Multi-step flows (deposit, withdraw, duel) | Complex game flows |
| `idempotency-patterns` | Dedup by eventKey (txHash:logIndex) | Commit-reveal, VRF callback |