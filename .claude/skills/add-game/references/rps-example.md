# Rock-Paper-Scissors (gameType 3) — Complete Template

> Use this as a copy-paste starting point when adding any new game.
> RPS is NOT implemented yet — this is a reference example.

---

## 1. Algorithm Design

**Approach:** VRF-instant (single seed resolves both choices). No commit-reveal for MVP.

**Choices:** 0 = Rock, 1 = Paper, 2 = Scissors

**Seed decomposition:**
- `p1Choice = seed % 3` (bits 0–7)
- `p2Choice = (seed >> 8) % 3` (bits 8–15)
- `tiebreaker = (seed >> 16) % 2` (bits 16+)

**Outcomes matrix:**

| P1 \ P2 | Rock (0) | Paper (1) | Scissors (2) |
|----------|----------|-----------|--------------|
| Rock (0) | TIE | P2 wins | P1 wins |
| Paper (1) | P1 wins | TIE | P2 wins |
| Scissors (2) | P2 wins | P1 wins | TIE |

**Win condition:** P1 wins when `(p1 + 1) % 3 == p2`:
- Rock (0) beats Scissors (2): `(0+1)%3 = 1 != 2` — wait, let's verify:
  - Rock > Scissors: `(0+2)%3 = 2` — nope
  - Use direct check: `(p1 == 0 && p2 == 2) || (p1 == 1 && p2 == 0) || (p1 == 2 && p2 == 1)`
  - Simplified: P1 wins when `(p1 + 1) % 3 == p2`? Let's verify:
    - p1=0 (Rock), p2=2 (Scissors): `(0+1)%3 = 1 != 2` — NO
  - Correct formula: **P1 wins when `(p2 + 1) % 3 == p1`**:
    - p1=0 (Rock), p2=2 (Scissors): `(2+1)%3 = 0 == 0` — YES
    - p1=1 (Paper), p2=0 (Rock): `(0+1)%3 = 1 == 1` — YES
    - p1=2 (Scissors), p2=1 (Paper): `(1+1)%3 = 2 == 2` — YES

**Final formula:** P1 wins when `(p2 + 1) % 3 == p1`, else P2 wins.

---

## 2. Solidity (`GameResolver.sol` case)

```solidity
else if (gameType == 3) {
    // Rock-Paper-Scissors: 0=Rock, 1=Paper, 2=Scissors
    uint256 p1 = seed % 3;
    uint256 p2 = (seed >> 8) % 3;
    if (p1 == p2) {
        // Tie → tiebreaker
        return (seed >> 16) % 2 == 0 ? 1 : 2;
    }
    // P1 wins when (p2 + 1) % 3 == p1
    // Rock(0) > Scissors(2), Paper(1) > Rock(0), Scissors(2) > Paper(1)
    if ((p2 + 1) % 3 == p1) return 1;
    return 2;
}
```

**Verification:**
- p1=0 (Rock) vs p2=2 (Scissors): `(2+1)%3=0==0` → returns 1 (P1 wins) ✓
- p1=1 (Paper) vs p2=0 (Rock): `(0+1)%3=1==1` → returns 1 (P1 wins) ✓
- p1=2 (Scissors) vs p2=1 (Paper): `(1+1)%3=2==2` → returns 1 (P1 wins) ✓
- p1=0 (Rock) vs p2=1 (Paper): `(1+1)%3=2!=0` → returns 2 (P2 wins) ✓
- p1=1 (Paper) vs p2=2 (Scissors): `(2+1)%3=0!=1` → returns 2 (P2 wins) ✓
- p1=2 (Scissors) vs p2=0 (Rock): `(0+1)%3=1!=2` → returns 2 (P2 wins) ✓

---

## 3. TypeScript (`resolver.ts`)

```typescript
import type { GameResult } from "../types";

const CHOICES = ["Rock", "Paper", "Scissors"] as const;

export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const p1 = Number(seed % 3n);
  const p2 = Number((seed >> 8n) % 3n);

  let p1Wins: boolean;
  if (p1 === p2) {
    // Tie → tiebreaker
    p1Wins = Number((seed >> 16n) % 2n) === 0;
  } else {
    // P1 wins when (p2 + 1) % 3 === p1
    p1Wins = (p2 + 1) % 3 === p1;
  }

  return {
    winnerId: p1Wins ? players[0] : players[1],
    loserId: p1Wins ? players[1] : players[0],
    winnerDisplay: CHOICES[p1Wins ? p1 : p2],
    loserDisplay: CHOICES[p1Wins ? p2 : p1],
    isTie: false,
  };
}
```

---

## 4. Animation (`animation.tsx`)

```tsx
"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { GameAnimationProps } from "../types";

const CHOICE_EMOJI: Record<string, string> = {
  Rock: "✊",
  Paper: "✋",
  Scissors: "✌️",
};

export function RPSAnimation({ result, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<"shake" | "reveal">("shake");

  return (
    <div className="flex items-center justify-center gap-12">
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

## 5. Config (`config.ts`)

```typescript
import type { GamePlugin } from "../types";
import { RPSAnimation } from "./animation";
import { interpretResult } from "./resolver";

export const rockPaperScissorsPlugin: GamePlugin = {
  id: 5, // gameType 5 — siguiente disponible (0-4 ocupados)
  name: "Piedra, papel o tijera",
  description: "Elige tu opción. Gana el mejor de los tres.",
  icon: "Scissors", // Phosphor icon name (Light variant)
  resolutionMode: 'vrf',
  Animation: RPSAnimation,
  interpretResult,
};
```

---

## 6. Registry Update

```typescript
// apps/web/src/games/registry.ts
import { Scissors } from '@phosphor-icons/react/dist/ssr'; // /dist/ssr OBLIGATORIO en RSC
import { rockPaperScissorsPlugin } from '@/games/rock-paper-scissors/config';

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin, 1: dicePlugin, 2: higherLowerPlugin,
  3: chessPlugin, 4: pongPlugin,
  5: rockPaperScissorsPlugin, // ← gameType 5
});

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  // ...existing...
  5: Scissors,
});
```

---

## 7. Known Test Seeds

Using `deriveTestSeed(p1Raw, p2Raw, tiebreaker)`:

```typescript
function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker: 0 | 1 = 0): bigint {
  return BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n);
}
```

| Seed | P1 (seed%3) | P2 ((seed>>8)%3) | Scenario | Winner |
|------|-------------|------------------|----------|--------|
| `deriveTestSeed(0, 2)` = `0x0200` | Rock (0) | Scissors (2) | P1 wins | 1 |
| `deriveTestSeed(1, 0)` = `0x0001` | Paper (1) | Rock (0) | P1 wins | 1 |
| `deriveTestSeed(2, 1)` = `0x0102` | Scissors (2) | Paper (1) | P1 wins | 1 |
| `deriveTestSeed(1, 2)` = `0x0201` | Paper (1) | Scissors (2) | P2 wins | 2 |
| `deriveTestSeed(0, 1)` = `0x0100` | Rock (0) | Paper (1) | P2 wins | 2 |
| `deriveTestSeed(2, 0)` = `0x0002` | Scissors (2) | Rock (0) | P2 wins | 2 |
| `deriveTestSeed(1, 1, 0)` = `0x00101` | Paper (1) | Paper (1) | Tie → P1 | 1 |
| `deriveTestSeed(1, 1, 1)` = `0x10101` | Paper (1) | Paper (1) | Tie → P2 | 2 |

---

## 8. Parity Test

```typescript
import { expect } from "chai";
import { ethers } from "hardhat";
import { interpretResult } from "../../apps/web/src/games/rock-paper-scissors/resolver";

function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker: 0 | 1 = 0): bigint {
  return BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n);
}

describe("RPS: GameResolver ↔ interpretResult parity", () => {
  let gameResolver: any;
  const GAME_TYPE = 3;

  before(async () => {
    const factory = await ethers.getContractFactory("GameResolver");
    gameResolver = await factory.deploy();
  });

  const KNOWN_SEEDS: bigint[] = [
    deriveTestSeed(0, 2),    // Rock vs Scissors → P1
    deriveTestSeed(1, 0),    // Paper vs Rock → P1
    deriveTestSeed(2, 1),    // Scissors vs Paper → P1
    deriveTestSeed(1, 2),    // Paper vs Scissors → P2
    deriveTestSeed(0, 1),    // Rock vs Paper → P2
    deriveTestSeed(2, 0),    // Scissors vs Rock → P2
    deriveTestSeed(0, 0, 0), // Rock vs Rock → Tie → P1
    deriveTestSeed(0, 0, 1), // Rock vs Rock → Tie → P2
  ];

  const PLAYERS: [string, string] = [
    "0x0000000000000000000000000000000000000001",
    "0x0000000000000000000000000000000000000002",
  ];

  KNOWN_SEEDS.forEach((seed) => {
    it(`seed ${seed} matches on-chain`, async () => {
      const onChainWinner = await gameResolver.resolve(GAME_TYPE, seed);
      const frontendResult = interpretResult(seed, PLAYERS);
      const expectedWinner = Number(onChainWinner) === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(frontendResult.winnerId).to.equal(expectedWinner);
    });
  });

  // Fuzz: 100 random seeds
  for (let i = 0; i < 100; i++) {
    const randomSeed = BigInt(ethers.hexlify(ethers.randomBytes(32)));
    it(`fuzz ${i}`, async () => {
      const onChainWinner = await gameResolver.resolve(GAME_TYPE, randomSeed);
      const frontendResult = interpretResult(randomSeed, PLAYERS);
      const expectedWinner = Number(onChainWinner) === 1 ? PLAYERS[0] : PLAYERS[1];
      expect(frontendResult.winnerId).to.equal(expectedWinner);
    });
  }
});
```

---

## 9. WS Schema Update

```typescript
// apps/worker/src/ws/schemas.ts — bump max a gameType nuevo
// Valor actual: .max(4) (gameTypes 0-4 activos)
gameType: z.number().int().min(0).max(5).optional() // ← bump de .max(4) a .max(5) al añadir RPS
```

---

## 10. Docs Update

Add to `docs/GAMES.md` under the games list:

```markdown
### Rock-Paper-Scissors (gameType 3)

- **Choices:** Rock (0), Paper (1), Scissors (2)
- **Win condition:** Rock > Scissors, Scissors > Paper, Paper > Rock
- **Tiebreaker:** `(seed >> 16) % 2` → 0=P1, 1=P2
- **Seed bits:** P1 choice = bits 0-7, P2 choice = bits 8-15, tiebreaker = bits 16+
```
