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
  NEW_GAME: 5, // ← add here, sequential
} as const;
export type GameType = (typeof GameType)[keyof typeof GameType];

export const INSTANT_GAME_TYPES = Object.freeze([
  GameType.COIN_FLIP, GameType.DICE, GameType.HIGHER_LOWER,
  // GameType.NEW_GAME, ← add if VRF-instant
] as const);

export const SKILL_GAME_TYPES = Object.freeze([
  GameType.CHESS, GameType.PONG,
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

> `GAME_LABELS` y `GAME_DURATIONS` son derivados automáticos de `GAME_META` (computed in `games.ts` via `Object.fromEntries`). No editarlos directamente — al añadir una entrada a `GAME_META` ya quedan actualizados. No añadir estos campos al resolver ni al plugin: son solo para conveniencia en UI.

---

## Layer 1B: VRF Contract (`GameResolver.sol`)

> Cross-ref: `solidity-ronin` (UUPS, hardhat-deploy v2, Solidity 0.8.28); `solidity-testing` (loadFixture, fuzz); `defi-security` §Threat Model.

### Pattern: helper interno + case en `resolve()`

Cada juego va en su propio `_resolveXxx()` para mantener `resolve()` legible:

```solidity
contract GameResolver is IGameResolver {
    error InvalidGameType(uint8 gameType);

    function resolve(uint8 gameType, uint256 seed) external pure override returns (uint8 winner) {
        if (gameType == 0) return _resolveCoinFlip(seed);
        if (gameType == 1) return _resolveDice(seed);
        if (gameType == 2) return _resolveHigherLower(seed);
        if (gameType == 5) return _resolveNewGame(seed); // ← skip 3,4 (skill games not handled here)
        revert InvalidGameType(gameType);
    }

    function _resolveNewGame(uint256 seed) internal pure returns (uint8) {
        // Bit allocation: P1 bits 0-7, P2 bits 8-15, tiebreaker bit 16
        // ...
    }
}
```

### Algorithm Design Rules

1. **MUST be `pure`** — sin storage, fully deterministic
2. **MUST return `1` (P1 wins) or `2` (P2 wins)** — NEVER `0`
3. **Bit ranges no se solapan**:
   - P1: bits 0–7 (`seed % N`)
   - P2: bits 8–15 (`(seed >> 8) % N`)
   - Tiebreaker: bit 16 (`(seed >> 16) % 2`)
4. **Tiebreaker obligatorio** si hay empate posible
5. **Bias check**: `seed % N` sobre `uint256` → bias `~ N / 2^256` → para `N < 2^128` es ~10^-77, despreciable
6. **Custom error** `InvalidGameType(uint8)` — NEVER `require` strings (convención CryptoDuels)
7. **Skill games NO van aquí**: Chess/Pong se omiten en `resolve()`. Worker llama un setter dedicado tras determinar el ganador

---

## Layer 1C: Skill Game Engine (Worker autoritativo)

> Cross-ref: `chess-anti-cheat`, `blockchain-game-security` §6 Hybrid Resolution Model.

Skill games NO usan VRF. Patrón:

1. Backend worker es **autoritativo**: cliente envía inputs (move, paddle pos), worker valida + simula
2. Worker tiene state machine por duelo. **Dos layouts coexisten en el repo** (ambos válidos):
   - `apps/worker/src/<slug>/` — Chess usa este patrón (flat por dominio). Contiene `game-manager.ts`, `resolver.ts`, `clock-ticker.ts`, `types.ts`, `bot.ts`.
   - `apps/worker/src/games/<slug>/` — Pong usa este patrón. Contiene `game-manager.ts`, `resolver.ts`, `loop.ts`, `bot.ts`, `types.ts`, `bootstrap.ts`.
   Al añadir un juego nuevo, elige el patrón que mejor encaje y sé consistente dentro de ese módulo.
3. Resolución llama `vault.resolveSkillDuel(duelId, winner, replayHash)` o `vault.resolveSkillDuelDraw(duelId, replayHash)` (función separada del VRF flow; `replayHash = keccak256(replayLog)`)
4. Replay log persistido (Redis) — hash on-chain como audit trail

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

> Cross-ref: `ws-protocol` (server setup, SIWE), `data-validation-patterns` (Zod boundary), `message-protocol-design` (envelope: type/version/timestamp/correlationId), `zod-4` (treeifyError/flattenError para errores).

### Update WS Zod schema

```typescript
// apps/worker/src/ws/schemas.ts
export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: z.number().int().min(0).max(5).optional(), // ← bump max a max(GameType.NEW_GAME)
  }),
});
```

> Mensaje real es `queue:join` (NO `join_queue` legacy). `gameType` es `optional` porque instant games entran en queue unificado — el worker elige random vía `crypto.randomInt(INSTANT_GAME_TYPES.length)`.

### Si es skill game

Añadir mensajes dedicados (paralelo a `chess:move`, `chess:resign`, `chess:draw_offer`):

```typescript
export const NewSkillMoveSchema = z.object({
  type: z.literal('newgame:action'),
  payload: z.object({
    duelId: z.string().min(1).max(78),
    // ...campos específicos validados por contenido (NO por extensión/origen)
  }),
});
```

Y registrar el state engine en `apps/worker/src/games/<slug>/` con su propia queue dedicada.

### Logging crítico

Para TODA operación que mueva fondos o cambie estado del duelo, structured log JSON con `action`, `playerId`, `duelId`, `gameType`, `txHash`, `timestamp`. Eventos = audit trail.

---

## Layer 4: Frontend Plugin

> Cross-ref: `frontend-web3` §8 (GamePlugin interface, parity contract), `framer-motion-game-animations` (3D rules), `tanstack-query` (state).

### Estructura por dominio (Screaming Architecture)

```
apps/web/src/games/<slug>/
├── config.ts           — exporta `<name>Plugin` (satisfies GamePlugin)
├── <Name>Animation.tsx — Framer Motion (VRF games)  | <Name>Game.tsx (skill)
└── resolver.ts         — VRF: exporta `interpretResult`. Skill: exporta `map<Name>Result()`
```

Naming convention real (NO `animation.tsx` genérico):
- `CoinFlipAnimation.tsx`, `DiceAnimation.tsx`, `HigherLowerAnimation.tsx`
- `ChessGame.tsx`, `PongGame.tsx`
- Plugin export: `coinFlipPlugin`, `chessPlugin`, `pongPlugin` (sufijo `Plugin`)
- Resolver export (skill): `mapChessResult(winner, loser, reason)`, `mapPongResult(winner, loser, winnerScore, loserScore)` — NO `interpretResult` (esa firma es VRF-only)

### `GamePlugin` discriminated union

```typescript
// apps/web/src/games/types.ts (referencia — NO modificar sin coordinación)
export interface GameResult {
  winnerId: string;
  loserId: string;
  winnerDisplay: string;
  loserDisplay: string;
  isTie: boolean; // true si hubo empate y desempató tiebreaker
}

export interface GameAnimationProps {
  result: GameResult;
  playerAddress: string; // mapea winner/loser a "tú" / "rival"
  onComplete: () => void;
}

export interface SkillGameProps {
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  playerSide: 'first' | 'second'; // chess: white/black, pong: left/right
  onGameOver: (result: GameResult) => void;
}

export type GamePlugin =
  | (Base & { resolutionMode: 'vrf';   Animation; interpretResult; })
  | (Base & { resolutionMode: 'skill'; GameComponent; });
```

### `config.ts` — VRF game

```typescript
import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { NewGameAnimation } from '@/games/new-game/NewGameAnimation';
import { interpretResult } from '@/games/new-game/resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.NEW_GAME];

export const newGamePlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'PhosphorIconName', // string — el registry hace el mapeo a Icon
  resolutionMode: 'vrf',
  Animation: NewGameAnimation,
  interpretResult,
};
```

### `config.ts` — Skill game

```typescript
export const newSkillPlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'GameController',
  resolutionMode: 'skill' as const,
  GameComponent: NewSkillGame,
} satisfies GamePlugin;
```

### `resolver.ts` — Mirror Solidity (VRF only)

**MUST produce identical results to `GameResolver.sol` para los mismos seeds.**

```typescript
export function interpretResult(
  seed: bigint,
  players: [string, string],
  choices?: Readonly<Record<`0x${string}`, string>>, // ← tercer param para VRF + choice (CoinFlip CARA/CRUZ)
): GameResult {
  // BigInt throughout — NEVER Number() en operaciones sobre seed crudo
  // Match Solidity: % Nn (BigInt literal), >> 8n, etc.
  // Si choices viene definido y no vacío → mapea ganador a la dirección que eligió el lado ganador
  // Si choices indefinido o vacío → fallback legacy (players[0] = lado A, players[1] = lado B)
  return { winnerId, loserId, winnerDisplay, loserDisplay, isTie: false };
}
```

**Patrón con choices** (ver `apps/web/src/games/coin-flip/resolver.ts`): si tu juego permite elegir un lado/opción **antes** del VRF y la elección viaja en `duel:choose`, recibes `choices` mapping `address → choiceString`. Lanzas si el mapping no contiene exactamente las opciones esperadas (defensa contra worker corrupto).

### Registrar en `registry.ts`

```typescript
// apps/web/src/games/registry.ts
import { GameController } from '@phosphor-icons/react/dist/ssr'; // ← /dist/ssr OBLIGATORIO en RSC
import { newGamePlugin } from '@/games/new-game/config';

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin, 1: dicePlugin, 2: higherLowerPlugin,
  3: chessPlugin, 4: pongPlugin,
  5: newGamePlugin, // ← add
});

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  // ...
  5: GameController,
});
```

Use `getGame(gameType)` y `getGameIcon(gameType)` — NEVER acceder al registry directo desde call sites.

---

## Test Seed Derivation (VRF)

```typescript
// Helper común para derivar seeds que producen escenarios concretos
function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker: 0 | 1 = 0): bigint {
  return BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n);
}
```

| Game | Seed | Outcome |
|------|------|---------|
| CoinFlip | `0x0` | P1 (par) |
| CoinFlip | `0x1` | P2 (impar) |
| Dice | `deriveTestSeed(5, 2)` | P1 (6 vs 3) |
| Dice | `deriveTestSeed(3, 3, 0)` | P1 vía tiebreaker |
| Dice | `deriveTestSeed(3, 3, 1)` | P2 vía tiebreaker |

Edge case OBLIGATORIO: `seed = 0n` (VRF technically podría retornar 0, extremadamente raro pero válido).

---

## Parity Test (Solidity ↔ TypeScript) — VRF only

> Cross-ref: `solidity-testing` (loadFixture, fuzz patterns).

Cada juego VRF nuevo MUST tener parity test:

```typescript
import { expect } from 'chai';
import { ethers } from 'hardhat';
import { interpretResult } from '../../apps/web/src/games/new-game/resolver';

describe('NewGame: GameResolver ↔ interpretResult parity', () => {
  let resolver: any;
  const GAME_TYPE = 5;
  const PLAYERS: [string, string] = [
    '0x0000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000002',
  ];

  before(async () => {
    resolver = await (await ethers.getContractFactory('GameResolver')).deploy();
  });

  const KNOWN_SEEDS = [0n, 1n, 255n, 256n, 65535n,
    deriveTestSeed(0, 0, 0), deriveTestSeed(0, 0, 1)];

  KNOWN_SEEDS.forEach(seed => {
    it(`seed ${seed} matches`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, seed));
      const fe = interpretResult(seed, PLAYERS);
      expect(fe.winnerId).to.equal(onChain === 1 ? PLAYERS[0] : PLAYERS[1]);
    });
  });

  // Fuzz 100 random seeds
  for (let i = 0; i < 100; i++) {
    const s = BigInt(ethers.hexlify(ethers.randomBytes(32)));
    it(`fuzz ${i}`, async () => {
      const onChain = Number(await resolver.resolve(GAME_TYPE, s));
      const fe = interpretResult(s, PLAYERS);
      expect(fe.winnerId).to.equal(onChain === 1 ? PLAYERS[0] : PLAYERS[1]);
    });
  }
});
```

Para errores en parity: usa viem `BaseError.walk()` (cross-ref `error-handling-patterns`) si la falla viene del contract call.
