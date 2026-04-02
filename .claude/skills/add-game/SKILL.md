---
name: add-game
description: >-
  End-to-end guide for adding a new instant game to CryptoDuels.
  Covers all 4 layers: GameResolver.sol contract, deploy/swap, backend WS schema, frontend plugin.
  Triggers: add game, new game, game type, GameResolver, resolve, seed, game plugin,
  animation, interpretResult, registry, Rock Paper Scissors, commit-reveal, instant game,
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
    - "docs/GAMES.md"
  bashPattern:
    - "gameType"
    - "GameResolver"
    - "game"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/rps-example.md` — load only when implementing a Rock-Paper-Scissors style game or need a concrete new-game implementation reference
> - `references/animation-a11y-patterns.md` — load only when implementing game animation error handling, Page Visibility API, screen reader announcements, or color-blind safe feedback
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-02. Patrones de adicion de juegos vigentes. Sin dependencias externas versionadas — guia interna CryptoDuels.

# Add Game — End-to-End Guide

> Add a new instant P2P game to CryptoDuels across all 4 layers.
> This skill COMPLEMENTS existing skills — read cross-references, don't re-implement.

## 1. Game Type Registry (Canonical)

| gameType | Name | Seed Logic | Status |
|----------|------|------------|--------|
| 0 | CoinFlip | `seed % 2` → 0=P1, 1=P2 | Active |
| 1 | Dice | `(seed%6)+1` vs `((seed>>8)%6)+1`, tie: `(seed>>16)%2` | Active |
| 2 | HigherLower | `(seed%100)+1` vs `((seed>>8)%100)+1`, tie: `(seed>>16)%2` | Active |
| 3+ | Reserved for new games | — | — |

**Rules:**
- `gameType` is `uint8`, sequential, starting from 0. Max 255 types.
- Same ID MUST be used in contract, WS schema, and frontend. NEVER reuse IDs.
- ONLY P2P (1v1) instant games. NEVER casino/house-vs-player.
- Fees are per tier, NOT per game type — adding a game doesn't change economy.

---

## 2. Checklist End-to-End (10 Steps)

Follow this order. Each step references the detailed section below.

- [ ] **Step 1** — Design algorithm: seed → result, verify uniformity, define tiebreaker
- [ ] **Step 2** — Add case in `GameResolver.sol` → `resolve()` function
- [ ] **Step 3** — Add custom error if missing (`InvalidGameType()`)
- [ ] **Step 4** — Write Solidity tests: known seeds (P1/P2/tie), fuzz test range
- [ ] **Step 5** — Deploy new `GameResolver` to Saigon, Sourcify verify
- [ ] **Step 6** — Call `setGameResolver()` — ONLY when no ACTIVE duels
- [ ] **Step 7** — Update WS schema: increment `.max(N)` in `join_queue` validation
- [ ] **Step 8** — Create frontend plugin: 3 files (`config.ts`, `animation.tsx`, `resolver.ts`)
- [ ] **Step 9** — Register in `games/registry.ts`
- [ ] **Step 10** — Update `docs/GAMES.md` with new game spec

---

## 3. Layer 1: Contract (`GameResolver.sol`)

> Cross-ref: `solidity-ronin` skill for GameResolver architecture, VRF callback pattern.

### Pattern: Adding a New Case

```solidity
function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner) {
    if (gameType == 0) {
        // CoinFlip: seed % 2 → 0=P1, 1=P2
        return seed % 2 == 0 ? 1 : 2;
    } else if (gameType == 1) {
        // Dice
        uint256 p1 = (seed % 6) + 1;
        uint256 p2 = ((seed >> 8) % 6) + 1;
        if (p1 > p2) return 1;
        if (p2 > p1) return 2;
        return (seed >> 16) % 2 == 0 ? 1 : 2;
    } else if (gameType == 2) {
        // HigherLower
        uint256 p1 = (seed % 100) + 1;
        uint256 p2 = ((seed >> 8) % 100) + 1;
        if (p1 > p2) return 1;
        if (p2 > p1) return 2;
        return (seed >> 16) % 2 == 0 ? 1 : 2;
    } else if (gameType == 3) {
        // === NEW GAME GOES HERE ===
        // ...
    } else {
        revert InvalidGameType();
    }
}
```

### Algorithm Design Rules

1. **MUST be `pure`** — no storage reads/writes, fully deterministic
2. **MUST return `1` (P1 wins) or `2` (P2 wins)** — NEVER return 0
3. **MUST use non-overlapping bit ranges** for each player's value:
   - Player 1: bits 0–7 (`seed % N` or `seed & 0xFF`)
   - Player 2: bits 8–15 (`(seed >> 8) % N`)
   - Tiebreaker: bits 16+ (`(seed >> 16) % 2`)
4. **MUST include tiebreaker** if ties are possible
5. **Bias check**: `seed % N` over `uint256` has bias ~10^-77 for N < 2^128 — negligible

---

## 4. Layer 2: Deploy & Swap

> Cross-ref: `deploy-ronin` skill for full deploy + Sourcify procedure.

### Procedure

1. Deploy new `GameResolver` with `hardhat-deploy`:
   ```bash
   cd contracts && npx hardhat deploy --network saigon --tags GameResolver
   ```

2. Verify on Sourcify:
   ```bash
   npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
   ```

3. Call `vault.setGameResolver(newResolverAddress)` from owner wallet.

### Critical Rule

**NEVER call `setGameResolver()` while duels with `status == ACTIVE` exist.**

Check first:
```solidity
// Verify no active duels before swapping resolver
// Query DuelCreated events without matching DuelResolved/DuelCancelled
```

Wait for all active duels to resolve or cancel before swapping. The Vault reads `GameResolver` at resolution time — swapping mid-duel would apply new logic to old duels.

---

## 5. Layer 3: Backend Worker

> Cross-ref: `ws-protocol` skill for Zod schema and message parsing.

### Update Zod Schema

In the `join_queue` message validation, increment the `gameType` max:

```typescript
// Before (3 games: 0, 1, 2)
gameType: z.number().int().min(0).max(2)

// After (4 games: 0, 1, 2, 3)
gameType: z.number().int().min(0).max(3)
```

### What Does NOT Change

- Matchmaking queue is generic by `(gameType, tierId)` — no changes needed
- Backend does NOT know game logic — only the contract resolves
- WebSocket message flow is unchanged
- Duel lifecycle is unchanged

---

## 6. Layer 4: Frontend Plugin

> Cross-ref: `frontend-web3` skill §8 for `GamePlugin` interface and `interpretResult`.

### File Structure

```
apps/web/src/games/<game-name>/
├── config.ts          — GamePlugin export
├── animation.tsx      — Framer Motion component
└── resolver.ts        — interpretResult (mirrors Solidity logic)
```

### `resolver.ts` — Mirror Solidity Logic

**MUST produce identical results to `GameResolver.sol` for the same seeds.**

```typescript
import type { GameResult } from "../types";

export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  // Mirror the EXACT Solidity logic using BigInt arithmetic
  // Use same bit shifts: seed % Nn, (seed >> 8n) % Nn, (seed >> 16n) % 2n
  // Return { winnerId, loserId, winnerDisplay, loserDisplay } — all strings (addresses / display values)
}
```

Key rules:
- Use `BigInt` throughout — NEVER convert to `Number` before math on raw seed
- Use `% Nn` (BigInt literal) not `% N` (Number)
- Match Solidity's unsigned integer behavior (no negatives possible with uint256 seed)

### `animation.tsx` — Game Animation

```tsx
"use client";

import { motion } from "framer-motion";
import type { GameAnimationProps } from "../types";

export function NewGameAnimation({ result, onComplete }: GameAnimationProps) {
  // ~2-3 seconds animation
  // Call onComplete() when animation finishes
  // Use Framer Motion for smooth transitions

  return (
    <motion.div
      onAnimationComplete={onComplete}
      // ...
    >
      {/* Game-specific animation */}
    </motion.div>
  );
}
```

### Animation Requirements (MANDATORY)

These rules are confirmed from coin flip debugging. Violating any of them causes silent visual failures that Playwright tests do NOT reproduce.

1. **Add `data-game-animation` to the container div** — exempts the animation from the global `prefers-reduced-motion` CSS kill rule. Without it, Windows users with "Animation effects" OFF see no animation.

2. **NEVER check `window.matchMedia('(prefers-reduced-motion: reduce)')` to skip game animations** — this fires for Windows users with system animation effects disabled. Check `document.documentElement.dataset.reduceMotion === 'true'` only (explicit user opt-out).

3. **Render `data-game-animation` wrapper OUTSIDE AnimatePresence** — `AnimatePresence` sets `opacity: 0` on entering children. CSS spec: `opacity < 1` on any ancestor forces `transform-style: flat`, which kills `preserve-3d` and `backfaceVisibility`. Game animation must be in a sibling or parent of AnimatePresence, never a child.

4. **Single perspective container** — if the game visual has 3D transforms, one parent sets `perspective: 800`. The inner visual component (coin body, dice face) must NOT set its own `perspective`. Double perspective flattens the 3D context in Chrome.

5. **No `motion.div` as direct ancestor of 3D CSS** — Framer Motion animates `opacity` on `motion.div`. If a `motion.div` is an ancestor of an element with `transform-style: preserve-3d`, the opacity animation at any value < 1 will flatten the 3D.

6. **CSS keyframes for continuous suspense spin, CSS transition for deterministic flip result** — Framer Motion for non-3D siblings (text reveal, glow pulse, winner ring).

Cross-ref: `framer-motion-game-animations` skill §9 and §11 for full patterns and CSS specificity override.

### `config.ts` — Plugin Export

```typescript
import type { GamePlugin } from "../types";
import { NewGameAnimation } from "./animation";
import { interpretResult } from "./resolver";

export const newGame: GamePlugin = {
  id: 3, // MUST match contract gameType
  name: "New Game",
  description: "Short description for lobby UI",
  icon: "PhosphorIconName", // Phosphor icon name string (Light variant), e.g. "DiceFive"
  Animation: NewGameAnimation,
  interpretResult,
};
```

### Register in Registry

```typescript
// apps/web/src/games/registry.ts
import { newGame } from "./new-game/config";

export const games: Record<number, GamePlugin> = {
  0: coinFlip,
  1: dice,
  2: higherLower,
  3: newGame, // Add new entry
};
```

---

## 7. Test Seed Derivation

### Method for Any Game

Given an algorithm: `p1 = (seed % M) + offset`, `p2 = ((seed >> 8) % M) + offset`:

```typescript
// Construct seeds for test cases:
// P1 wins:       find seed where p1Value > p2Value
// P2 wins:       find seed where p2Value > p1Value
// Tie + P1 wins: find seed where p1Value == p2Value AND (seed >> 16) % 2 == 0
// Tie + P2 wins: find seed where p1Value == p2Value AND (seed >> 16) % 2 == 1

function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker: 0 | 1 = 0): bigint {
  // p1Raw goes in bits 0-7, p2Raw in bits 8-15, tiebreaker in bit 16
  return BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n);
}
```

### Known Seeds for Existing Games

| Game | Seed (hex) | P1 Value | P2 Value | Tiebreaker | Winner |
|------|-----------|----------|----------|------------|--------|
| CoinFlip | `0x0` | — | — | — | P1 (even) |
| CoinFlip | `0x1` | — | — | — | P2 (odd) |
| Dice | `0x0300` (p2=3, p1=0→1? depends on mod) | Calculate | Calculate | — | Calculate |
| Dice | `deriveTestSeed(5, 2)` | 6 | 3 | — | P1 |
| Dice | `deriveTestSeed(1, 4)` | 2 | 5 | — | P2 |
| Dice | `deriveTestSeed(3, 3, 0)` | 4 | 4 | P1 | P1 |
| Dice | `deriveTestSeed(3, 3, 1)` | 4 | 4 | P2 | P2 |

Use `deriveTestSeed()` to construct seeds for new games with the same bit-range pattern.

---

## 8. Parity Test (Solidity ↔ TypeScript)

> Cross-ref: `solidity-testing` skill for fuzz test patterns.

Every new game MUST have a parity test verifying contract and frontend produce identical results:

```typescript
// test/parity/game-parity.test.ts
import { expect } from "chai";
import { ethers } from "hardhat";

describe("GameResolver ↔ interpretResult parity", () => {
  let gameResolver: GameResolver;
  const GAME_TYPE = 3; // New game's ID

  before(async () => {
    const factory = await ethers.getContractFactory("GameResolver");
    gameResolver = await factory.deploy();
  });

  const KNOWN_SEEDS = [
    0n, 1n, 255n, 256n, 65535n,
    // Add derived seeds from §7
    deriveTestSeed(0, 0, 0),
    deriveTestSeed(0, 0, 1),
    deriveTestSeed(0, 1, 0),
    deriveTestSeed(1, 0, 0),
  ];

  // Two fixed addresses that mirror DuelCreated player1/player2
  const PLAYERS: [string, string] = [
    "0x0000000000000000000000000000000000000001",
    "0x0000000000000000000000000000000000000002",
  ];

  KNOWN_SEEDS.forEach((seed) => {
    it(`game ${GAME_TYPE} seed ${seed} matches`, async () => {
      const onChainWinner = await gameResolver.resolve(GAME_TYPE, seed);
      const frontendResult = interpretResult(seed, PLAYERS);
      // onChainWinner is 1 (P1) or 2 (P2); map to address for comparison
      const expectedWinner = Number(onChainWinner) === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(frontendResult.winnerId).to.equal(expectedWinner);
    });
  });

  // Fuzz: random seeds
  for (let i = 0; i < 100; i++) {
    const randomSeed = BigInt(ethers.hexlify(ethers.randomBytes(32)));
    it(`fuzz seed ${i}: ${randomSeed}`, async () => {
      const onChainWinner = await gameResolver.resolve(GAME_TYPE, randomSeed);
      const frontendResult = interpretResult(randomSeed, PLAYERS);
      const expectedWinner = Number(onChainWinner) === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(frontendResult.winnerId).to.equal(expectedWinner);
    });
  }
});
```

---

## 9. Security Checklist

Before shipping a new game, verify ALL items:

- [ ] Algorithm is `pure` — no storage reads/writes
- [ ] Returns only `1` or `2`, NEVER `0`
- [ ] Bit ranges don't overlap between player values
- [ ] Tiebreaker exists if ties are possible
- [ ] `seed % N` bias is negligible for the range used (N < 2^128)
- [ ] `setGameResolver()` executed with no ACTIVE duels
- [ ] `interpretResult` produces identical results to contract (parity test passes)
- [ ] Fuzz test covers 100+ random seeds without failure
- [ ] Game is P2P only — no house edge, no casino mechanics

> Cross-ref: `defi-security` skill §Threat Model for VRF security and admin safety patterns.

## Gotchas — Errores Comunes al Agregar Juegos

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Usar `Number()` en lugar de `BigInt` en `resolver.ts` | Pérdida de precisión con seeds grandes | ALWAYS `BigInt` con sufijo `n` |
| 2 | Olvidar incrementar `.max(N)` en Zod schema del backend | Join queue rechaza el nuevo gameType | Checklist paso 7 — actualizar ANTES de deploy frontend |
| 3 | Tiebreaker usa mismos bits que player values | Correlación entre resultado y desempate | Usar bits 16+ para tiebreaker, nunca bits 0-15 |
| 4 | `setGameResolver()` con duelos ACTIVE | Nuevo resolver aplica lógica diferente a duelos viejos | ALWAYS esperar que no haya duelos activos |
| 5 | `interpretResult` no cubre `seed = 0` | Edge case: VRF podría retornar 0 (extremadamente raro) | Test explícito con `seed = 0n` |

---

## 10. Skill Game Security Checklist

When adding a skill game (Pong, Chess, etc. — NOT VRF games), verify ALL items:

- [ ] **Server is AUTHORITATIVE**: client sends inputs (paddle position, chess move), server validates + simulates
- [ ] **Never trust client state**: position, score, time are all server-reconstructed from input log
- [ ] **Input validation per game**:
  - Pong: paddle Y within bounds, movement speed capped at `MAX_SPEED` per tick
  - Chess: validate move with chess.js (or equivalent), reject illegal moves immediately
  - Generic: every input has timestamp, sequence number, within physically possible range
- [ ] **Fixed tick rate**: server simulates at fixed rate (60Hz for Pong, per-move for Chess)
- [ ] **Lag compensation**: accept inputs up to 200ms late, reject older (no lag switching exploit)
- [ ] **Disconnect handling**:
  - Pong: opponent auto-wins after 5s disconnect (ball keeps moving, AI does nothing)
  - Chess: clock keeps running, timeout = loss
  - Generic: grace period (5s), then forfeit
- [ ] **Replay log**: server stores ALL inputs with timestamps. Hash published on-chain with result
- [ ] **Anti-cheat rate limit**: max 60 inputs/sec for Pong, 1 move/sec for Chess

### Recommended Libraries for Skill Games

| Library | License | Use Case |
|---------|---------|----------|
| **Colyseus** | MIT | Authoritative multiplayer game server. Room-based, state sync, reconnection. Consider for Pong |
| **chess.js** | MIT | Move validation, FEN/PGN support. Use for Chess move legality |
| Custom physics | — | Pong: simple fixed-step AABB collision. Server-side Box2D is overkill |

> Cross-ref: `blockchain-game-security` skill §6 Hybrid Resolution Model for contract-level skill game resolution.

---

## 11. Design Constraints

| Constraint | Rule |
|------------|------|
| Game type | ONLY P2P 1v1 — NEVER casino/house-vs-player |
| Resolution | ONLY VRF-instant in MVP — multi-turn is post-MVP |
| Economy | Fees per tier, NOT per game type |
| ID space | `uint8` — max 255 types |
| Naming | NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool" |
| Parity | Frontend `interpretResult` MUST match `GameResolver.resolve()` exactly |

---

## 12. Complete Example: Rock-Paper-Scissors

See [references/rps-example.md](references/rps-example.md) for a full implementation template of RPS (gameType 3), including:
- Algorithm design (VRF-instant, outcomes matrix)
- Solidity `resolve()` case
- TypeScript `interpretResult`
- Animation component
- Config and registry
- Known test seeds
- Parity test

Use this as a copy-paste starting point when adding any new game.

---

## 13. Reference Map

| Reference | Content | Read When |
|-----------|---------|-----------|
| [references/rps-example.md](references/rps-example.md) | RPS complete template | Adding any new game |
| [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md) | Error boundary, Page Visibility, screen reader, color-blind patterns | Implementing animation or accessibility |
| `solidity-ronin` skill | GameResolver arch, VRF callback | Writing the contract |
| `solidity-testing` skill §Fuzz Tests | Fuzz test patterns | Writing tests |
| `frontend-web3` skill §8 | GamePlugin interface, interpretResult | Creating frontend plugin |
| `ws-protocol` skill §Message Parsing | Zod schema, join_queue validation | Updating backend |
| `deploy-ronin` skill | Deploy + Sourcify procedure | Deploying resolver |
| `defi-security` skill §Threat Model | VRF security, admin safety | Security review |
| `docs/GAMES.md` | Game specs, future games | General reference |

---

## Animation Robustness Checklist

Every game animation MUST satisfy all items. Violations cause frozen UIs, broken mobile experiences, or invisible results in background tabs. Code patterns: [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md).

- [ ] **Error boundary**: Wrap `Animation` in `ErrorBoundary` with `TextOnlyResult` fallback (game icon + "Resultado: [Ganador] gano [amount] USDC"). NEVER let animation crash bubble to route-level error boundary — it loses duel context
- [ ] **`onError` prop**: Every `Animation` accepts `onError?: (error: Error) => void` for non-throwing failures (canvas, WebGL). Parent switches to `TextOnlyResult` on call
- [ ] **Page Visibility API**: Listen to `visibilitychange`. Pause animation when `document.hidden`. If >80% complete when hidden, skip to final state on resume. If hidden during VRF wait, skip suspense entirely. NEVER use `setTimeout`/`setInterval` for game animation timing (throttled in background tabs)
- [ ] **Mobile scroll prevention**: `overscroll-behavior: contain` + `touchAction: none` on `data-game-animation` container during animation. Remove `touchAction: none` after completion
- [ ] **Screen Wake Lock**: Acquire `navigator.wakeLock.request('screen')` when duel becomes active (before VRF wait + animation). Prevents mobile screens from sleeping during the critical result sequence. Feature detect with `if ('wakeLock' in navigator)` — no-op on unsupported browsers. Auto-releases when tab goes to background; re-acquire on `document.addEventListener('visibilitychange', ...)` when `document.visibilityState === 'visible'` and duel is still active. Release explicitly on duel end (result displayed + `onComplete` fired) or page navigation. Wrap in try/catch — `request()` rejects if page is not visible at call time

---

## Accessibility Checklist

Every game plugin MUST implement ALL items (WCAG 2.1 AA). Code patterns: [references/animation-a11y-patterns.md](references/animation-a11y-patterns.md).

- [ ] **Screen reader announcement**: `aria-live="assertive"` region (with `role="status"`, `className="sr-only"`) present in DOM BEFORE result arrives. Announces: `"{gameName}: {resultDisplay}. Ganaste {amount} USDC"` or `"Perdiste"`. Use `assertive` not `polite` — results are time-critical. Text in Spanish matching registry names
- [ ] **Color-blind safe feedback**: Triple redundancy — icon + text + color. Winners: `Check` icon (Phosphor) + "Ganaste" + green. Losers: `X` icon + "Perdiste" + red. Color is SUPPLEMENTARY, never sole indicator. Min contrast 4.5:1
- [ ] **`prefers-reduced-motion`**: Check `document.documentElement.dataset.reduceMotion === 'true'` (CryptoDuels explicit opt-out, NOT `prefers-reduced-motion` media query — Windows false positives, see §6 rule 2). Skip all animation, show result with max 200ms opacity fade-in, fire `onComplete()` immediately
- [ ] **Focus management**: After result renders, focus "Jugar de nuevo" button (or "Volver al lobby", or result container with `tabIndex={-1}` as fallback). Focus MUST move after render, not during animation. Visible focus ring required
- [ ] **Game icon**: `aria-label={gameName}` + `role="img"` on game icons
- [ ] **Keyboard navigation**: Game selector tiles use `role="radiogroup"` + `role="radio"` + `aria-checked` + arrow keys. Enter/Space selects

---

### Fairness Disclosure UX

After result display, show a "Verificar en cadena" section:

1. **VRF Transaction Hash**: link to `https://app.roninchain.com/tx/{vrfTxHash}`
2. **Raw Seed**: display the `randomSeed` from the `DuelResolved` event
3. **Algorithm**: show the formula used (e.g., "seed % 2 → Cara/Cruz")
4. **Independent Verification**: text explaining "Cualquiera puede verificar este resultado leyendo el evento DuelResolved on-chain y aplicando la fórmula del juego al seed"

This is a trust differentiator — CryptoDuels is provably fair, and the UI should make that visible.
