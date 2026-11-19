# Layer 4 — Frontend Plugin & Parity Tests

> Loaded from layer-implementation.md. VR-only concerns: the frontend plugin
> shape and the Solidity <-> TypeScript parity harness.

---

## Layer 4: Frontend Plugin

> Cross-ref: `frontend-web3` §8 (GamePlugin interface, parity contract),
>   `framer-motion-game-animations` (3D rules), `tanstack-query` (state).

### Structure

```
apps/web/src/games/<slug>/
├── config.ts           — exports `<name>Plugin` (satisfies GamePlugin)
├── <Name>Animation.tsx — Framer Motion (VRF)  | <Name>Game.tsx (skill)
└── resolver.ts         — interpretResult (VRF only — mirrors GamePlugin)
```

Naming convention:
- VRF: `CoinFlipAnimation.tsx`, `DiceAnimation.tsx`, `RpsAnimation.tsx`
- Skill: `ChessGame.tsx`, `PongGame.tsx`
- Exports: `coinFlipPlugin`, `dicePlugin`, `rockPaperScissorsPlugin` (sufijo `Plugin`)

### `GamePlugin` discriminated union (frontend)

```typescript
// apps/web/src/games/types.ts
export interface GameResult {
  winnerId: string;
  loserId: string;
  winnerDisplay: string;
  loserDisplay: string;
  isTie: boolean; // false for VRF instant games, true for Chess draws
}

export interface GameAnimationProps {
  result: GameResult;
  playerAddress: string; // maps winner/loser to "tú" / "rival"
  onComplete: () => void;
}

export interface SkillGameProps {
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

export type GamePlugin =
  | (GamePluginBase & { resolutionMode: 'vrf'; Animation; interpretResult; })
  | (GamePluginBase & { resolutionMode: 'skill'; GameComponent; });
```

### `config.ts` — VRF game

```typescript
import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { NewGameAnimation } from './NewGameAnimation';
import { interpretResult } from './resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.NEW_GAME];

export const newGamePlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'PhosphorIconName',
  resolutionMode: 'vrf',
  Animation: NewGameAnimation,
  interpretResult,
};
```

### `config.ts` — Skill game

```typescript
export const newGamePlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'GameController',
  resolutionMode: 'skill' as const,
  GameComponent: NewGame,
} satisfies GamePlugin;
```

### `resolver.ts` — Mirror GamePlugin (VRF only)

**MUST produce identical results to `GamePlugin` + `GameResolver.sol`**.

```typescript
export function interpretResult(
  seed: bigint,
  players: [string, string],
  choices?: Readonly<Record<`0x${string}`, string>>,
): GameResult {
  // Use BigInt — NEVER Number() on raw seed
  const p1 = Number(seed % 6n); // example: Dice
  const p2 = Number((seed >> 8n) % 6n);
  // ...derive winner from distinctPair
  return { winnerId, loserId, winnerDisplay, loserDisplay, isTie: false };
}
```

### Registry

```typescript
// apps/web/src/games/registry.ts
import { GameController } from '@phosphor-icons/react/dist/ssr';
import { newGamePlugin } from './new-game/config';

export const NEW_GAME_ID = 6 as const;

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin, 1: dicePlugin, 2: higherLowerPlugin,
  3: chessPlugin, 4: pongPlugin, 5: rockPaperScissorsPlugin,
  6: newGamePlugin,
});

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  0: CoinVerticalIcon, 1: DiceFiveIcon, 2: ArrowsDownUpIcon,
  3: CrownIcon, 4: GameControllerIcon, 5: HandPeaceIcon,
  6: GameController,
});
```

Use `getGame(gameType)` and `getGameIcon(gameType)` — NEVER access the registry directly.

---

## Parity Test (Solidity ↔ TypeScript) — VRF only

> Cross-ref: `solidity-testing` (loadFixture, fuzz patterns),
>   `foundry-fuzz-testing` (property-based invariants).

Cada juego VRF nuevo MUST tener parity test — three parts:

1. **resolve parity**: `GameResolver.resolve()` = `GamePlugin.resolve()`
2. **assignment parity**: `GameResolver.getAssignment()` = `GamePlugin.getAssignment()`
3. **distinct pair invariant**: `getAssignment` returns different values for all seeds

### Foundry property-based test (resolver.property.test.ts)

```solidity
// test/invariants/resolver.property.test.ts
contract ResolverPropertyTest is Test {
    GameResolver public resolver;

    function setUp() public {
        resolver = new GameResolver();
    }

    /// @dev INV-01: getAssignment returns distinct values for all seeds
    /// @dev INV-02: resolve returns the winner derived from getAssignment
    /// @dev INV-03: resolve only returns 1 or 2 (never 0)
    function test_invariants(uint256 seed, uint8 gameType) public {
        vm.assume(gameType < 6); // valid game types
        vm.assume(seed < 2**255); // avoid edge

        (uint8 p1, uint8 p2) = resolver.getAssignment(gameType, seed);
        uint8 winner = resolver.resolve(gameType, seed);

        // INV-01: distinct values
        assert(p1 != p2, "VALUES_NOT_DISTINCT");

        // INV-02: winner must be 1 or 2
        assert(winner == 1 || winner == 2, "INVALID_WINNER");

        // INV-03: winner matches getAssignment
        uint8 expected = p1 > p2 ? 1 : 2;
        assert(winner == expected, "WINNER_MISMATCH");
    }
}
```

### TypeScript parity test (for new games)

```typescript
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { createDefaultRegistry, GameType } from '@cryptoduels/shared/src/types/game-plugin';

describe('NewGame: GameResolver ↔ GamePluginRegistry parity', () => {
  let resolver: any;
  const registry = createDefaultRegistry();
  const GAME_TYPE = GameType.NEW_GAME;
  const PLAYERS: [string, string] = [
    '0x0000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000002',
  ];

  before(async () => {
    resolver = await (await ethers.getContractFactory('GameResolver')).deploy();
  });

  // Known seeds covering the full pair space
  const KNOWN_SEEDS = Array.from({ length: /* pairSpace */ }, (_, i) => BigInt(i));

  KNOWN_SEEDS.forEach(seed => {
    it(`seed ${seed} matches`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, seed));
      const tsResult = registry.resolve(seed, PLAYERS[0], PLAYERS[1]);
      expect(tsResult).to.equal(onChain === 1 ? PLAYERS[0] : PLAYERS[1]);
    });
  });

  // Fuzz: 100 random seeds
  for (let i = 0; i < 100; i++) {
    const s = BigInt(ethers.hexlify(ethers.randomBytes(32)));
    it(`fuzz ${i}`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, s));
      const tsResult = registry.resolve(s, PLAYERS[0], PLAYERS[1]);
      expect(tsResult).to.equal(onChain === 1 ? PLAYERS[0] : PLAYERS[1]);
    });
  }

  // Distinct pair invariant
  it('getAssignment returns distinct values', async () => {
    for (let i = 0; i < 100; i++) {
      const seed = BigInt(ethers.hexlify(ethers.randomBytes(32)));
      const [p1, p2] = registry.getAssignment(GAME_TYPE, seed);
      expect(p1).to.not.equal(p2);
    }
  });
});
```

Para errores en parity: usa viem `BaseError.walk()` (cross-ref `error-handling-patterns`) si la falla viene del contract call.
