# Layer Implementation Details

> Loaded from SKILL.md when implementing a new game.
> Contains code patterns for the 4 layers. Read top-to-bottom in order.

---

## Layer 1A: Shared Constants (FIRST — single source of truth)

> Cross-ref: `data-validation-patterns` for Zod inference from these constants.

```typescript
// packages/shared/src/types/duel.ts
export const GameType = {
  COIN_FLIP: 0,
  DICE: 1,
  HIGHER_LOWER: 2,
  CHESS: 3,
  PONG: 4,
  ROCK_PAPER_SCISSORS: 5,
  NEW_GAME: 6, // ← add here, sequential
} as const;
export type GameType = (typeof GameType)[keyof typeof GameType];

export const INSTANT_GAME_TYPES = Object.freeze([
  GameType.COIN_FLIP,
  GameType.DICE,
  GameType.HIGHER_LOWER,
  GameType.ROCK_PAPER_SCISSORS,
  // GameType.NEW_GAME, ← add if VRF-instant
] as const);

export const SKILL_GAME_TYPES = Object.freeze([
  GameType.CHESS,
  GameType.PONG,
  // GameType.NEW_GAME, ← add if skill
] as const);
```

```typescript
// packages/shared/src/constants/games.ts
[GameType.NEW_GAME]: {
  id: GameType.NEW_GAME,
  name: 'Nombre en español (RAE, sin title case)', // "Cara o cruz", no "Cara o Cruz"
  slug: 'new-game',
  description: 'Una frase corta. Termina en punto.',
  durationSeconds: 8, // VRF: ~8-10. Skill: real duration (chess=120, pong=120)
},
```

Reglas: shared SOLO contiene tipos/constantes/validación transversal. Cero dependencias de runtime, cero lógica de negocio.

---

## Layer 1B: GamePlugin Interface (VRF — SHARED, single source of truth)

> Cross-ref: `solidity-ronin` (UUPS, hardhat-deploy v2, Solidity 0.8.28);
>   `solidity-testing` (loadFixture, fuzz); `defi-security` §Threat Model.

The canonical game resolution logic lives in `packages/shared/src/types/game-plugin.ts`.
Every VRF game MUST implement the `GamePlugin` interface:

```typescript
export interface GamePlugin {
  readonly gameType: GameType;
  winnerFromAssignment(seed: bigint, p1Value: bigint, p2Value: bigint): 'p1' | 'p2';
  resolve(seed: bigint, player1: `0x${string}`, player2: `0x${string}`): `0x${string}`;
  getAssignment(seed: bigint): [bigint, bigint];
}
```

### Pattern: new VRF plugin

```typescript
export class NewGamePlugin implements GamePlugin {
  readonly gameType = GameType.NEW_GAME;

  winnerFromAssignment(_seed: bigint, p1Value: bigint, p2Value: bigint): 'p1' | 'p2' {
    // Win rule: derive from the assigned values
    // Use distinctPair result for no-tie guarantee
    return p1Value > p2Value ? 'p1' : 'p2';
  }

  resolve(seed: bigint, p1: `0x${string}`, p2: `0x${string}`): `0x${string}` {
    return resolveViaPlugin(this, seed, p1, p2);
  }

  getAssignment(seed: bigint): [bigint, bigint] {
    return distinctPair(seed, /* options */ 6n);
  }
}

// Register in GamePluginRegistry (usually in the same file):
export function createDefaultRegistry(): GamePluginRegistry {
  const registry = new GamePluginRegistry();
  // existing...
  registry.register(new NewGamePlugin());
  return registry;
}
```

**Algorithm Design Rules**:
1. `winnerFromAssignment` MUST be deterministic, pure function
2. Use `distinctPair(seed, options)` for no-tie guarantee
3. `resolve()` wraps `resolveViaPlugin(this, seed, p1, p2)` — NEVER reimplement
4. New game types go in `INSTANT_GAME_TYPES` (unified queue)
5. `getAssignment` must match what `GameResolver.sol` returns for the same seed

### Distinct Pair (no-tie guarantee)

All VRF instant games use `_distinctPair` to ensure both players get DIFFERENT values:

```solidity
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

| Game | options | pair space |
|------|---------|------------|
| CoinFlip | 2 | 2 |
| Dice | 6 | 30 |
| HigherLower | 100 | 9,900 |
| RPS | 3 | 6 |
| New VRF | N | N×(N-1) |

Bias for `seed % pairs`: `pairs / 2^256` → negligible for all practical options.

---

## Layer 1C: Skill Game Engine (Worker autoritativo)

> Cross-ref: `chess-anti-cheat`, `blockchain-game-security` §6 Hybrid Resolution Model.

Skill games NO usan VRF. Patrón:

1. Backend worker es **autoritativo**: cliente envía inputs (move, paddle pos), worker valida + simula
2. Worker tiene state machine por duelo (`apps/worker/src/games/<slug>/`)
3. Resolución llama `vault.resolveSkillDuel(duelId, winner, replayHash)` (función operator-only, `replayHash` obligatorio para audit trail, ver `CryptoDuelsVaultSkill.sol:197-215`)
4. Alternative: `vault.settleSkillDuel(duelId, winner, replayHash, attestation)` — EIP-712 attestation, cualquier attester con `ATTESTOR_ROLE`
5. Draws: `vault.resolveSkillDraw(duelId, replayHash)` — resuelve con ganador via VRF seed (`keccak256(seed, replayHash) % 2 + 1`), distribuye prize+fee. **NO refund completo**.
6. Replay log persistido (Redis) — hash on-chain como audit trail

### Checklist mínimo para skill games

- [ ] Server validates EVERY input (chess.js move legality, paddle bounds, speed cap)
- [ ] Fixed tick rate (60Hz Pong, per-move Chess)
- [ ] Disconnect handling: grace period (5s) → forfeit
- [ ] Anti-cheat: rate limit (60 inputs/s Pong, 1 mov/s Chess), engine detection (chess), input log con timestamps
- [ ] Reconnection: cliente puede reconectar y recibir state actual sin perder duelo

### Recommended libs

| Library | License | Use |
|---------|---------|-----|
| `chess.js` | MIT | Move validation, FEN/PGN |
| Custom physics | — | Pong: AABB collision en server |
| `colyseus` | MIT | Considerar para nuevos skill games con muchas rooms |

---

## Layer 1D: GameResolver.sol (on-chain mirror)

> The on-chain contract mirrors the `GamePlugin` win rule.
> `resolve()` is on `IGameResolver` interface (called by vault).
> `getAssignment()` is implementation-only (parity test helper, NOT on interface).

```solidity
contract GameResolver is IGameResolver {
    error InvalidGameType(uint8 gameType);

    function resolve(uint8 gameType, uint256 seed)
        external pure override returns (uint8 winner) {
        if (gameType == 0) return _resolveCoinFlip(seed);
        if (gameType == 1) return _resolveDice(seed);
        if (gameType == 2) return _resolveHigherLower(seed);
        if (gameType == 5) return _resolveRockPaperScissors(seed);
        if (gameType == 6) return _resolveNewGame(seed); // ← add
        revert InvalidGameType(gameType);
    }

    function getAssignment(uint8 gameType, uint256 seed)
        external pure returns (uint8 p1Value, uint8 p2Value) {
        if (gameType == 0) return _coinFlipAssignment(seed);
        if (gameType == 1) return _distinctPair(seed, 6);
        if (gameType == 2) return _distinctPair(seed, 100);
        if (gameType == 5) return _rpsAssignment(seed);
        if (gameType == 6) return _newGameAssignment(seed); // ← add
        revert InvalidGameType(gameType);
    }

    function _resolveNewGame(uint256 seed) internal pure returns (uint8) {
        (uint8 p1, uint8 p2) = _distinctPair(seed, /* options */);
        return p1 > p2 ? 1 : 2;
    }

    function _newGameAssignment(uint256 seed)
        internal pure returns (uint8 p1Value, uint8 p2Value) {
        return _distinctPair(seed, /* options */);
    }
}
```

**Rules for new games**:
1. Add case in `resolve()` → call `_resolveNewGame`
2. Add case in `getAssignment()` → call `_newGameAssignment`
3. Use `_distinctPair` for no-tie guarantee
4. Both functions MUST be `pure`
5. Return `1` (P1) or `2` (P2), NEVER `0`

---

## Layer 2: Deploy & Swap (VRF only)

> Cross-ref: `deploy-ronin` skill — pre-deploy checklist, gas ≥ 21 gwei (VRF native pricing), 12-mayo-2026 L2 hardfork notes.

```bash
cd contracts && npx hardhat deploy --network saigon --tags GameResolver
npx hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network saigon
# Verifica el address en deployments/saigon/GameResolver.json
# Llama vault.setGameResolver(newAddress) desde owner wallet (multisig en mainnet)
```

### Critical Rule

**NEVER call `setGameResolver()` while `status == ACTIVE` duels exist.**

El Vault lee `GameResolver` en el momento de resolución → swap mid-duel aplica lógica nueva a duelos viejos. Verificar:

```solidity
// pseudo: query DuelCreated events sin matching DuelResolved/DuelCancelled
// Si > 0 ACTIVE duels → ABORT swap, esperar drain natural o cancelar
```

Skill games NO requieren swap del resolver — su lógica vive en el worker.

---

## Layer 3: Backend Worker (WS schema + handlers)

> Cross-ref: `ws-protocol` (server setup, SIWE), `data-validation-patterns` (Zod boundary),
>   `message-protocol-design` (envelope: type/version/timestamp/correlationId),
>   `zod-4` (treeifyError/flattenError para errores).

### QueueJoinSchema — SKILL_GAME_TYPE literal

The schema lives in `packages/shared/src/schemas/ws-messages.ts`. Instant games have NO
`gameType` field (unified queue). Skill games use `SKILL_GAME_TYPE` Zod literal:

```typescript
// packages/shared/src/schemas/ws-messages.ts
export const SKILL_GAME_TYPE = z.literal(SKILL_GAME_TYPES);

export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: SKILL_GAME_TYPE.optional(), // 3|4 optional — instant games omit
  }),
});
```

For a new skill game, add the gameType to `SKILL_GAME_TYPES` in `duel.ts`. The Zod literal
`SKILL_GAME_TYPE` auto-updates since it derives from `z.literal(SKILL_GAME_TYPES)`.

### Commit-reveal (VRF games with player choice)

VRF games where the player chooses before resolution (CoinFlip CARA/CRUZ) use commit-reveal:

```typescript
// packages/shared/src/schemas/ws-messages.ts
export const CommitRevealSubmitSchema = z.object({
  type: z.literal('commit:submit'),
  payload: z.object({
    duelId: BigIntDecimal,
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  }),
});

export const CommitRevealRevealSchema = z.object({
  type: z.literal('reveal:submit'),
  payload: z.object({
    duelId: BigIntDecimal,
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  }),
});
```

Register in `InboundMessageSchema`. Outbound messages:
`DuelCommittedSchema`, `OpponentCommittedSchema`, `DuelRevealedSchema`,
`TimeoutClaimedSchema`, `DuelCommittedResolveSchema`.

### Skill game dedicated messages

For new skill games, add message types in `apps/worker/src/ws/schemas.ts`:

```typescript
export const NewSkillMoveSchema = z.object({
  type: z.literal('newgame:action'),
  payload: z.object({
    duelId: BigIntDecimal,
    // campos específicos validados por contenido
  }),
});

// Add to ClientMessageSchema discriminated union:
export const ClientMessageSchema = z.discriminatedUnion('type', [
  // ...
  NewSkillMoveSchema,
]);
```

### Logging

Structured log JSON with `action`, `playerId`, `duelId`, `gameType`, `txHash`, `timestamp`.
Events = audit trail.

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
