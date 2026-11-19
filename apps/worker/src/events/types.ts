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
