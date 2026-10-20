# Rock-Paper-Scissors (gameType 5) — Complete Template

> RPS is FULLY IMPLEMENTED in the codebase as the reference for adding new VRF games.
> Use this as a copy-paste starting point when adding any new VRF game.
>
> **Reference**: `GameType.ROCK_PAPER_SCISSORS = 5`, `RockPaperScissorsPlugin`
> class in `packages/shared/src/types/game-plugin.ts`, `_resolveRockPaperScissors`
> and `_rpsAssignment` in `contracts/GameResolver.sol`.
>
> **Architecture**: VRF games use the `GamePlugin` interface (shared) + `GamePluginRegistry`
> + `GameResolver.sol` on-chain. The key pattern is `_distinctPair` to guarantee
> different values per player — ties are structurally impossible.

---

## 1. Algorithm Design

**Approach**: VRF-instant (single seed resolves both choices). Uses `_distinctPair`
to guarantee p1 and p2 always get different values — ties are structurally impossible.

**Choices**: 0 = Rock, 1 = Paper, 2 = Scissors

**Seed decomposition** (via `_distinctPair(seed, 3)`):
- Returns two DISTINCT values from {0, 1, 2}
- No tie possible

**Win condition** (Cyclic mod-3 relation):
- P1 wins when `(p1 - p2 + 3) % 3 === 1`:
  - Rock(0) beats Scissors(2): `(0-2+3)%3 = 1` ✅
  - Scissors(2) beats Paper(1): `(2-1+3)%3 = 1` ✅
  - Paper(1) beats Rock(0): `(1-0+3)%3 = 1` ✅

---

## 2. Solidity (`GameResolver.sol`)

```solidity
// _distinctPair generates two distinct values from [0, options-1]
// For RPS: options=3, pair space = 3*2 = 6 unique pairs

function _resolveRockPaperScissors(uint256 seed) internal pure returns (uint8) {
    (uint8 p1, uint8 p2) = _distinctPair(seed, 3);
    // Cyclic mod-3 relation: p1 wins when (p1 - p2 + 3) % 3 == 1
    return ((p1 + 3) - p2) % 3 == 1 ? 1 : 2;
}

function _rpsAssignment(uint256 seed)
    internal pure returns (uint8 p1Value, uint8 p2Value) {
    return _distinctPair(seed, 3);
}
```

**Verification** (all 6 possible pairs):

| p1 | p2 | (p1-p2+3)%3 | Winner |
|----|----|-------------|--------|
| 0  | 1  | 2           | P2     |
| 0  | 2  | 1           | P1     |
| 1  | 0  | 1           | P1     |
| 1  | 2  | 2           | P2     |
| 2  | 0  | 2           | P2     |
| 2  | 1  | 1           | P1     |

---

## 3. TypeScript (`RockPaperScissorsPlugin` in game-plugin.ts)

```typescript
export class RockPaperScissorsPlugin implements GamePlugin {
  readonly gameType = GameType.ROCK_PAPER_SCISSORS;

  winnerFromAssignment(_seed: bigint, p1Value: bigint, p2Value: bigint): WinnerSide {
    // Cyclic mod-3 relation: p1 wins when (p1Val - p2Val + 3) % 3 === 1
    return (p1Value - p2Value + 3n) % 3n === 1n ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, 3n);
  }
}
```

---

## 4. Animation (`<slug>/RpsAnimation.tsx`)

```tsx
"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { GameAnimationProps } from "@/games/types";

const CHOICE_EMOJI: Record<string, string> = {
  Rock: "✊",
  Paper: "✋",
  Scissors: "✌️",
};

export function RpsAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<"shake" | "reveal">("shake");

  return (
    <div className="flex items-center justify-center gap-12" data-game-animation>
      {/* Player 1 hand */}
      <motion.div
        className="text-6xl"
        animate={
          phase === "shake"
            ? { rotate: [0, -20, 20, -20, 0], y: [0, -10, 0, -10, 0] }
            : { rotate: 0, scale: 1.2 }
        }
        transition={{ duration: phase === "shake" ? 1.5 : 0.3 }}
        onAnimationComplete={() => {
          if (phase === "shake") setPhase("reveal");
          else onComplete();
        }}
      >
        {phase === "shake" ? "✊" : CHOICE_EMOJI[result.winnerDisplay]}
      </motion.div>

      <span className="text-2xl font-bold text-muted-foreground">VS</span>

      {/* Player 2 hand */}
      <motion.div
        className="text-6xl"
        animate={
          phase === "shake"
            ? { rotate: [0, 20, -20, 20, 0], y: [0, -10, 0, -10, 0] }
            : { rotate: 0, scale: 1.2 }
        }
        transition={{ duration: phase === "shake" ? 1.5 : 0.3 }}
      >
        {phase === "shake" ? "✊" : CHOICE_EMOJI[result.loserDisplay]}
      </motion.div>
    </div>
  );
}
```

---

## 5. Config (`<slug>/config.ts`)

```typescript
import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { RpsAnimation } from './RpsAnimation';
import { interpretResult } from './resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.ROCK_PAPER_SCISSORS];

export const rockPaperScissorsPlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'HandPeace', // Phosphor icon name
  resolutionMode: 'vrf',
  Animation: RpsAnimation,
  interpretResult,
};
```

---

## 6. Registry Update

```typescript
// apps/web/src/games/registry.ts
import { rockPaperScissorsPlugin } from './rock-paper-scissors/config';
import { HandPeaceIcon } from '@phosphor-icons/react/dist/ssr';

export const ROCK_PAPER_SCISSORS_GAME_ID = 5 as const;

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin, 1: dicePlugin, 2: higherLowerPlugin,
  3: chessPlugin, 4: pongPlugin,
  5: rockPaperScissorsPlugin,
});

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  // ...
  5: HandPeaceIcon,
});
```

---

## 7. Known Test Seeds (distinctPair)

Using `distinctPair(seed, 3)` — 6 unique pairs:

```typescript
import { distinctPair } from '@cryptoduels/shared/src/types/game-plugin';

const PLAYERS: [string, string] = [
  '0x0000000000000000000000000000000000000001',
  '0x0000000000000000000000000000000000000002',
];

// distinctPair maps seed % 6 onto 6 unique pairs:
[0n, 1n, 2n, 3n, 4n, 5n].forEach(seed => {
  const [p1, p2] = distinctPair(seed, 3n);
  // p1 != p2 always, winner by (p1-p2+3)%3 === 1
});
```

| Seed | p1 | p2 | (p1-p2+3)%3 | Winner |
|------|----|----|-------------|--------|
| 0    | 0  | 1  | 2           | P2     |
| 1    | 0  | 2  | 1           | P1     |
| 2    | 1  | 0  | 1           | P1     |
| 3    | 1  | 2  | 2           | P2     |
| 4    | 2  | 0  | 2           | P2     |
| 5    | 2  | 1  | 1           | P1     |

---

## 8. Parity Test Template

```typescript
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { createDefaultRegistry, GameType } from '@cryptoduels/shared/src/types/game-plugin';

describe('RockPaperScissors: GameResolver ↔ GamePluginRegistry parity', () => {
  let resolver: any;
  const registry = createDefaultRegistry();
  const GAME_TYPE = GameType.ROCK_PAPER_SCISSORS;
  const PLAYERS: [string, string] = [
    '0x0000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000002',
  ];

  before(async () => {
    resolver = await (await ethers.getContractFactory('GameResolver')).deploy();
  });

  // Known seeds covering all 6 pairs
  const KNOWN_SEEDS = [0n, 1n, 2n, 3n, 4n, 5n];

  KNOWN_SEEDS.forEach(seed => {
    it(`seed ${seed} matches`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, seed));
      const tsResult = registry.resolve(seed, PLAYERS[0], PLAYERS[1]);
      const expected = onChain === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(tsResult).to.equal(expected);
    });
  });

  // Fuzz: 100 random seeds
  for (let i = 0; i < 100; i++) {
    const s = BigInt(ethers.hexlify(ethers.randomBytes(32)));
    it(`fuzz ${i}`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, s));
      const tsResult = registry.resolve(s, PLAYERS[0], PLAYERS[1]);
      const expected = onChain === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(tsResult).to.equal(expected);
    });
  }

  // Distinct pair invariants
  it('getAssignment returns distinct values', async () => {
    for (let i = 0; i < 100; i++) {
      const seed = BigInt(ethers.hexlify(ethers.randomBytes(32)));
      const [p1, p2] = registry.getAssignment(GAME_TYPE, seed);
      expect(p1).to.not.equal(p2);
    }
  });
});
```

---

## 9. WS Schema

RPS is an instant game — players do NOT preselect it. The worker picks RPS randomly from
`INSTANT_GAME_TYPES` at pair time. No schema changes needed.

---

## 10. Docs Update

Add to `docs/product/GAMES.md` under the games list:

```markdown
### Piedra, papel o tijera (gameType 5)

- **Asignación**: El sistema asigna piedra, papel o tijera (distinto para cada jugador)
- **Regla**: La piedra gana a la tijera, la tijera al papel, el papel a la piedra
- **Sin empates**: `_distinctPair` garantiza valores distintos por jugador
- **Seed bits**: Asignación via distinct pair bijection
```