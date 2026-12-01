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

> Cross-ref: `solidity-ronin` (UUPS, hardhat-deploy v2, Solidity 0.8.38);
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

### Skill Draw Resolution Flow (VRF-assisted)

Skill games that reach a draw state use a lazy VRF flow:

```
Skill game reaches draw → operator calls vault.requestDuelSeed(duelId) (payable)
  → coordinator.rawFulfillRandomSeed(reqHash, seed)  // direct call
  → _fulfillRandomSeed(reqHash, seed)                // stores in Duel struct:
    → duel.drawSeed = seed                           // stored in Duel struct
    → duel.drawSeedStored = true
  → operator.resolveSkillDraw(duelId, replayHash)
    → winner = keccak256(seed, replayHash) % 2 + 1
    → _settleDuel(duel, winnerAddr)
    → emit SkillDuelDrawDecided(...)
```

Classifications are frozen at match time via `Duel.skillAtMatch` (CryptoDuelsVaultAdmin.sol):
- `SKILL_UNSET=0` → legacy duels (fallback to `isSkillGameType[gameType]`)
- `SKILL_CHANCE=1` → VRF-based instant game
- `SKILL_TRUE=2` → skill-based operator game

Once set, `skillAtMatch` NEVER changes for a duel — this prevents admin config flips from altering mid-duel terms. See `CryptoDuelsVaultAdmin.sol:142` for the `isSkillGameType` mapping and `CryptoDuelsVaultAdmin.sol:39-56` for the `Duel` struct fields (`drawSeed`, `drawSeedStored`, `skillAtMatch`, `feeBpsAtMatch`).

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
> rocketh 0.26.x uses hardhat-deploy v2 — deployment flow is identical to prior versions.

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

### VRF Callback — No blockchain event

The VRF callback is a direct call from the Ronin VRF coordinator to `rawFulfillRandomSeed()`, NOT a blockchain event. The flow is:
1. `vault.createDuelIntent()` → stores `vrfRequestHash` on-chain
2. Coordinator calls `rawFulfillRandomSeed(reqHash, seed)` directly on the vault
3. Vault's `_fulfillRandomSeed()` resolves the duel and emits `DuelResolved`
4. Worker/filters listen on `DuelResolved` event

Skill games follow the same callback pattern but for draw resolution only (see Layer 1C).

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
`QueuePositionUpdateSchema`, `QueueHeartbeatSchema`,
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


## Layer 4 onwards

Layer 4 (frontend plugin) and the parity test harness live in
[frontend-and-parity.md](frontend-and-parity.md).
