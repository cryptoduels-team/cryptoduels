/** Event argument types decoded from on-chain Vault contract logs. */

export interface DuelCreatedArgs {
  readonly duelId: bigint;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: number;
  readonly tierId: number;
  readonly entryAmount: bigint;
}

export interface DuelResolvedArgs {
  readonly duelId: bigint;
  readonly winner: `0x${string}`;
  readonly seed: bigint;
  readonly gameType: number;
  readonly prize: bigint;
  readonly fee: bigint;
}

export interface DuelCancelledArgs {
  readonly duelId: bigint;
}

export interface DuelExpiredArgs {
  readonly duelId: bigint;
}

export interface DepositedArgs {
  readonly player: `0x${string}`;
  readonly amount: bigint;
}

export interface WithdrawnArgs {
  readonly player: `0x${string}`;
  readonly amount: bigint;
}

export interface SkillDuelResolvedArgs {
  readonly duelId: bigint;
  readonly winner: `0x${string}`;
  readonly replayHash: `0x${string}`;
  readonly gameType: number;
  readonly prize: bigint;
  readonly fee: bigint;
}

export interface SkillDuelDrawDecidedArgs {
  readonly duelId: bigint;
  readonly winner: number;
  readonly replayHash: `0x${string}`;
  readonly gameType: number;
  readonly prize: bigint;
  readonly fee: bigint;
  readonly seed: bigint;
}

/** `DuelIntentCreated` — a player opened an intent and locked their escrow. */
export interface DuelIntentCreatedArgs {
  readonly intentId: bigint;
  readonly player: `0x${string}`;
  readonly gameType: number;
  readonly tier: number;
  readonly amount: bigint;
  readonly expiresAt: bigint;
}

/** `DuelIntentConsumed` — a join satisfied the intent and a duel exists. */
export interface DuelIntentConsumedArgs {
  readonly intentId: bigint;
  readonly duelId: bigint;
  readonly joiner: `0x${string}`;
}

/** `DuelIntentCancelled` / `DuelIntentExpired` — escrow returned to the creator. */
export interface DuelIntentTerminatedArgs {
  readonly intentId: bigint;
}
