export const enum DuelStatus {
  PENDING = 0,
  ACTIVE = 1,
  RESOLVED = 2,
  CANCELLED = 3,
}

export const enum GameType {
  COIN_FLIP = 0,
  DICE = 1,
  HIGHER_LOWER = 2,
}

export interface Duel {
  readonly id: bigint;
  readonly gameType: GameType;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly entryAmount: bigint;
  readonly status: DuelStatus;
  readonly seed: bigint | null;
  readonly winner: `0x${string}` | null;
  readonly createdAt: number;
  readonly resolvedAt: number | null;
}
